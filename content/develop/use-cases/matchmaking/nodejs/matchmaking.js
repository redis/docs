/**
 * Redis matchmaking helper.
 *
 * Players wait in two sorted sets per game mode: one scored by skill and one
 * scored by join time. A hash per mode holds each waiting player's details. A
 * Lua script claims a whole group in one atomic step: it takes the
 * longest-waiting player (the anchor), finds teamSize - 1 other waiting
 * players whose skill is within the anchor's acceptable range, removes them
 * from the queue, and creates the session hash before any other client can
 * see the queue again. Every key the scripts touch is passed in KEYS, so they
 * are safe on Redis Cluster when the keys share a hash slot.
 *
 * @module matchmaking
 */

"use strict";

const crypto = require("crypto");

// KEYS[1] skill sorted set, KEYS[2] join-time sorted set, KEYS[3] players hash,
// KEYS[4] session hash
// ARGV: now, team_size, base_range, widen_per_second, max_range, session_ttl,
//       player_ttl, mode, session id
//
// The script never reads the server clock. The caller passes `now`, so the
// result is deterministic and the effects replicate safely.
const MATCH_SCRIPT = `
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
`;

// KEYS[1] skill sorted set, KEYS[2] join-time sorted set, KEYS[3] players hash
// ARGV[1] player id
const LEAVE_SCRIPT = `
local removed = redis.call('ZREM', KEYS[1], ARGV[1])
redis.call('ZREM', KEYS[2], ARGV[1])
if removed == 1 then redis.call('HDEL', KEYS[3], ARGV[1]) end
return removed
`;

const text = (value) => (Buffer.isBuffer(value) ? value.toString() : String(value));

// Returns `now` as a finite number, or the current time if it is absent.
function checkedNow(now) {
  if (now == null) return Date.now() / 1000;
  if (typeof now !== "number" || !Number.isFinite(now)) {
    throw new RangeError("now must be a finite number");
  }
  return now;
}

/** Queue players by mode and skill, and allocate them to sessions. */
class Matchmaker {
  /**
   * @param {object} redis A connected node-redis client.
   * @param {object} [options]
   * @param {string} [options.prefix="mm"]
   * @param {number} [options.teamSize=2]
   * @param {number} [options.baseRange=100]
   * @param {number} [options.widenPerSecond=10]
   * @param {number} [options.maxRange=1000]
   * @param {number} [options.sessionTtl=600]
   * @param {number} [options.playerTtl=300]
   */
  constructor(redis, options = {}) {
    const {
      prefix = "mm",
      teamSize = 2,
      baseRange = 100,
      widenPerSecond = 10,
      maxRange = 1000,
      sessionTtl = 600,
      playerTtl = 300,
    } = options;
    if (teamSize < 1) throw new RangeError("teamSize must be at least 1");
    for (const value of [baseRange, widenPerSecond, maxRange]) {
      if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
        throw new RangeError("ranges must be finite and not negative");
      }
    }
    for (const ttl of [sessionTtl, playerTtl]) {
      if (typeof ttl !== "number" || !Number.isInteger(ttl) || ttl < 1) {
        throw new RangeError("TTLs must be whole numbers of at least 1 second");
      }
    }
    this.redis = redis;
    this.prefix = prefix;
    this.teamSize = teamSize;
    this.baseRange = Number(baseRange);
    this.widenPerSecond = Number(widenPerSecond);
    this.maxRange = Number(maxRange);
    this.sessionTtl = sessionTtl;
    this.playerTtl = playerTtl;
    this._shas = new Map();
  }

  // Key names. Every key starts with the prefix. To use Redis Cluster, give
  // the prefix a hash tag, such as "{mm}", so all keys share one slot.
  skillKey(mode) {
    return `${this.prefix}:queue:${mode}:skill`;
  }

  timeKey(mode) {
    return `${this.prefix}:queue:${mode}:time`;
  }

  playersKey(mode) {
    return `${this.prefix}:players:${mode}`;
  }

  sessionKey(sessionId) {
    return `${this.prefix}:session:${sessionId}`;
  }

  // Run a script with EVALSHA, loading it on first use or after a script
  // cache flush.
  async _run(script, keys, args) {
    const options = { keys, arguments: args };
    let sha = this._shas.get(script);
    if (!sha) {
      sha = await this.redis.scriptLoad(script);
      this._shas.set(script, sha);
    }
    try {
      return await this.redis.evalSha(sha, options);
    } catch (err) {
      if (!(err && err.message && err.message.includes("NOSCRIPT"))) throw err;
      sha = await this.redis.scriptLoad(script);
      this._shas.set(script, sha);
      return this.redis.evalSha(sha, options);
    }
  }

  /**
   * Add a player to the queue. Joining again resets the wait.
   * @param {string} playerId
   * @param {string} mode
   * @param {number} skill
   * @param {{name?: string, now?: number}} [options] `now` is Unix seconds.
   */
  async join(playerId, mode, skill, { name, now } = {}) {
    playerId = String(playerId);
    skill = Number(skill);
    if (!Number.isFinite(skill)) throw new RangeError("skill must be a finite number");
    now = checkedNow(now);
    const record = JSON.stringify({
      name: name != null ? name : playerId,
      skill,
      joined_at: now,
    });
    await this.redis
      .multi()
      .hSet(this.playersKey(mode), playerId, record)
      .zAdd(this.skillKey(mode), { score: skill, value: playerId })
      .zAdd(this.timeKey(mode), { score: now, value: playerId })
      .exec();
  }

  /** Remove a waiting player. Returns true if the player was waiting. */
  async leave(playerId, mode) {
    const removed = await this._run(
      LEAVE_SCRIPT,
      [this.skillKey(mode), this.timeKey(mode), this.playersKey(mode)],
      [String(playerId)]
    );
    return Boolean(removed);
  }

  /**
   * Form one session if the longest-waiting player can be matched.
   * Returns null when no session forms.
   */
  async tryMatch(mode, { now } = {}) {
    now = checkedNow(now);
    const sessionId = crypto.randomUUID().replace(/-/g, "");
    const members = await this._run(
      MATCH_SCRIPT,
      [
        this.skillKey(mode),
        this.timeKey(mode),
        this.playersKey(mode),
        this.sessionKey(sessionId),
      ],
      [
        String(now),
        String(this.teamSize),
        String(this.baseRange),
        String(this.widenPerSecond),
        String(this.maxRange),
        String(this.sessionTtl),
        String(this.playerTtl),
        mode,
        sessionId,
      ]
    );
    if (!members || members.length === 0) return null;
    return {
      session_id: sessionId,
      mode,
      players: members.map(text),
      created_at: now,
    };
  }

  /** Returns the session, or null if it has ended or expired. */
  async getSession(sessionId) {
    const fields = await this.redis.hGetAll(this.sessionKey(sessionId));
    if (!fields || Object.keys(fields).length === 0) return null;
    return {
      session_id: text(fields.session_id),
      mode: text(fields.mode),
      players: JSON.parse(text(fields.players)).map(String),
      names: JSON.parse(text(fields.names)).map(String),
      created_at: Number(text(fields.created_at)),
    };
  }

  async queueSize(mode) {
    return Number(await this.redis.zCard(this.skillKey(mode)));
  }

  /** Delete a session. Returns true if it existed. */
  async endSession(sessionId) {
    return Boolean(await this.redis.del(this.sessionKey(sessionId)));
  }
}

module.exports = { Matchmaker, MATCH_SCRIPT, LEAVE_SCRIPT };
