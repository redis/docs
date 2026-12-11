"""
Redis matchmaking helper.

Players wait in two sorted sets per game mode: one scored by skill and one
scored by join time. A hash per mode holds each waiting player's details. A Lua
script claims a whole group in one atomic step: it takes the longest-waiting
player (the anchor), finds team_size - 1 other waiting players whose skill is
within the anchor's acceptable range, removes them from the queue, and creates
the session hash before any other client can see the queue again. Every key
the scripts touch is passed in KEYS, so they are safe on Redis Cluster when the
keys share a hash slot.
"""

from __future__ import annotations

import json
import math
import time
import uuid
from typing import Optional

import redis

# KEYS[1] skill sorted set, KEYS[2] join-time sorted set, KEYS[3] players hash,
# KEYS[4] session hash
# ARGV: now, team_size, base_range, widen_per_second, max_range, session_ttl,
#       player_ttl, mode, session id
#
# The script never reads the server clock. The caller passes `now`, so the
# result is deterministic and the effects replicate safely.
MATCH_SCRIPT = """
local skill_key, time_key, players_key, session_key = KEYS[1], KEYS[2], KEYS[3], KEYS[4]
local now_str = ARGV[1]
local now = tonumber(now_str)
local team_size = tonumber(ARGV[2])
local base_range = tonumber(ARGV[3])
local widen = tonumber(ARGV[4])
local max_range = tonumber(ARGV[5])
local session_ttl = tonumber(ARGV[6])
local player_ttl = tonumber(ARGV[7])
local mode = ARGV[8]
local session_id = ARGV[9]

local function drop(id)
  redis.call('ZREM', skill_key, id)
  redis.call('ZREM', time_key, id)
  redis.call('HDEL', players_key, id)
end

-- A player who has waited longer than player_ttl has expired: remove them.
local cutoff = string.format('%.17g', now - player_ttl)
for _, id in ipairs(redis.call('ZRANGEBYSCORE', time_key, '-inf', cutoff)) do
  drop(id)
end

-- A queue entry is live only if its player record exists and it is in both
-- sorted sets. Anything else is a stale entry: remove it.
local anchor, joined, anchor_skill
while true do
  local head = redis.call('ZRANGE', time_key, 0, 0, 'WITHSCORES')
  if #head == 0 then return false end
  local id = head[1]
  local skill = redis.call('ZSCORE', skill_key, id)
  if skill and redis.call('HEXISTS', players_key, id) == 1 then
    anchor, joined, anchor_skill = id, tonumber(head[2]), tonumber(skill)
    break
  end
  drop(id)
end

local waited = now - joined
if waited < 0 then waited = 0 end
local range = base_range + widen * waited
if range > max_range then range = max_range end

local members = { anchor }
if team_size > 1 then
  local lo = string.format('%.17g', anchor_skill - range)
  local hi = string.format('%.17g', anchor_skill + range)
  local pool = {}
  for _, id in ipairs(redis.call('ZRANGEBYSCORE', skill_key, lo, hi)) do
    if id ~= anchor then
      local t = redis.call('ZSCORE', time_key, id)
      if t == false or redis.call('HEXISTS', players_key, id) == 0 then
        drop(id)
      else
        pool[#pool + 1] = { id = id, t = tonumber(t) }
      end
    end
  end
  -- If the anchor cannot be matched, nothing matches in this call.
  if #pool < team_size - 1 then return false end
  table.sort(pool, function(a, b)
    if a.t ~= b.t then return a.t < b.t end
    return a.id < b.id
  end)
  for i = 1, team_size - 1 do members[#members + 1] = pool[i].id end
end

local names = {}
for _, id in ipairs(members) do
  local record = cjson.decode(redis.call('HGET', players_key, id))
  names[#names + 1] = record.name or id
  drop(id)
end
redis.call('HSET', session_key,
  'session_id', session_id,
  'mode', mode,
  'created_at', now_str,
  'players', cjson.encode(members),
  'names', cjson.encode(names))
redis.call('EXPIRE', session_key, session_ttl)
return members
"""

# KEYS[1] skill sorted set, KEYS[2] join-time sorted set, KEYS[3] players hash
# ARGV[1] player id
LEAVE_SCRIPT = """
local removed = redis.call('ZREM', KEYS[1], ARGV[1])
redis.call('ZREM', KEYS[2], ARGV[1])
if removed == 1 then redis.call('HDEL', KEYS[3], ARGV[1]) end
return removed
"""


def _text(value) -> str:
    return value.decode() if isinstance(value, bytes) else str(value)


class Matchmaker:
    """Queue players by mode and skill, and allocate them to sessions."""

    def __init__(
        self,
        r: redis.Redis,
        *,
        prefix: str = "mm",
        team_size: int = 2,
        base_range: float = 100.0,
        widen_per_second: float = 10.0,
        max_range: float = 1000.0,
        session_ttl: int = 600,
        player_ttl: int = 300,
    ) -> None:
        if team_size < 1:
            raise ValueError("team_size must be at least 1")
        if not all(math.isfinite(v) and v >= 0 for v in (base_range, widen_per_second, max_range)):
            raise ValueError("ranges must be finite and not negative")
        # EXPIRE rejects a fractional TTL after the script has already removed the players, so check here.
        if not all(isinstance(v, int) and not isinstance(v, bool) and v >= 1 for v in (session_ttl, player_ttl)):
            raise ValueError("TTLs must be whole numbers of at least 1 second")
        self.redis = r
        self.prefix = prefix
        self.team_size = team_size
        self.base_range = float(base_range)
        self.widen_per_second = float(widen_per_second)
        self.max_range = float(max_range)
        self.session_ttl = session_ttl
        self.player_ttl = player_ttl
        self._match = r.register_script(MATCH_SCRIPT)
        self._leave = r.register_script(LEAVE_SCRIPT)

    @staticmethod
    def _now(now: Optional[float]) -> float:
        now = time.time() if now is None else float(now)
        if not math.isfinite(now):
            raise ValueError("now must be a finite number")
        return now

    # Key names. Every key starts with the prefix. To use Redis Cluster, give
    # the prefix a hash tag, such as "{mm}", so all keys share one slot.
    def _skill_key(self, mode: str) -> str:
        return f"{self.prefix}:queue:{mode}:skill"

    def _time_key(self, mode: str) -> str:
        return f"{self.prefix}:queue:{mode}:time"

    def _players_key(self, mode: str) -> str:
        return f"{self.prefix}:players:{mode}"

    def _session_key(self, session_id: str) -> str:
        return f"{self.prefix}:session:{session_id}"

    def join(
        self,
        player_id: str,
        mode: str,
        skill: float,
        *,
        name: Optional[str] = None,
        now: Optional[float] = None,
    ) -> None:
        """Add a player to the queue. Joining again resets the wait."""
        player_id = str(player_id)
        skill = float(skill)
        if not math.isfinite(skill):
            raise ValueError("skill must be a finite number")
        now = self._now(now)
        record = json.dumps({
            "name": name if name is not None else player_id,
            "skill": skill,
            "joined_at": now,
        })
        pipe = self.redis.pipeline(transaction=True)
        pipe.hset(self._players_key(mode), player_id, record)
        pipe.zadd(self._skill_key(mode), {player_id: skill})
        pipe.zadd(self._time_key(mode), {player_id: now})
        pipe.execute()

    def leave(self, player_id: str, mode: str) -> bool:
        """Remove a waiting player. Returns True if the player was waiting."""
        player_id = str(player_id)
        removed = self._leave(
            keys=[self._skill_key(mode), self._time_key(mode), self._players_key(mode)],
            args=[player_id],
        )
        return bool(removed)

    def try_match(self, mode: str, *, now: Optional[float] = None) -> Optional[dict]:
        """Form one session if the longest-waiting player can be matched."""
        now = self._now(now)
        session_id = uuid.uuid4().hex
        members = self._match(
            keys=[
                self._skill_key(mode), self._time_key(mode),
                self._players_key(mode), self._session_key(session_id),
            ],
            args=[
                repr(now), self.team_size, self.base_range, self.widen_per_second,
                self.max_range, self.session_ttl, self.player_ttl, mode, session_id,
            ],
        )
        if not members:
            return None
        return {
            "session_id": session_id,
            "mode": mode,
            "players": [_text(m) for m in members],
            "created_at": now,
        }

    def get_session(self, session_id: str) -> Optional[dict]:
        fields = self.redis.hgetall(self._session_key(session_id))
        if not fields:
            return None
        data = {_text(k): _text(v) for k, v in fields.items()}
        return {
            "session_id": data["session_id"],
            "mode": data["mode"],
            "players": [str(p) for p in json.loads(data["players"])],
            "names": [str(n) for n in json.loads(data["names"])],
            "created_at": float(data["created_at"]),
        }

    def queue_size(self, mode: str) -> int:
        return int(self.redis.zcard(self._skill_key(mode)))

    def end_session(self, session_id: str) -> bool:
        return bool(self.redis.delete(self._session_key(session_id)))
