<?php
/**
 * Redis matchmaking helper.
 *
 * Players wait in two sorted sets per game mode: one scored by skill and one
 * scored by join time. A hash per mode holds each waiting player's details. A
 * Lua script claims a whole group in one atomic step: it takes the
 * longest-waiting player (the anchor), finds teamSize - 1 other waiting
 * players whose skill is within the anchor's acceptable range, removes them
 * from the queue, and creates the session hash before any other client can see
 * the queue again. Every key the scripts touch is passed in KEYS, so they are
 * safe on Redis Cluster when the keys share a hash slot.
 */

declare(strict_types=1);

use Predis\ClientInterface;
use Predis\Response\ServerException;

class Matchmaker
{
    // KEYS[1] skill sorted set, KEYS[2] join-time sorted set, KEYS[3] players hash,
    // KEYS[4] session hash
    // ARGV: now, team_size, base_range, widen_per_second, max_range, session_ttl,
    //       player_ttl, mode, session id
    //
    // The script never reads the server clock. The caller passes `now`, so the
    // result is deterministic and the effects replicate safely.
    private const MATCH_SCRIPT = <<<'LUA'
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
LUA;

    // KEYS[1] skill sorted set, KEYS[2] join-time sorted set, KEYS[3] players hash
    // ARGV[1] player id
    private const LEAVE_SCRIPT = <<<'LUA'
local removed = redis.call('ZREM', KEYS[1], ARGV[1])
redis.call('ZREM', KEYS[2], ARGV[1])
if removed == 1 then redis.call('HDEL', KEYS[3], ARGV[1]) end
return removed
LUA;

    public readonly int $teamSize;
    public readonly float $baseRange;
    public readonly float $widenPerSecond;
    public readonly float $maxRange;
    public readonly int $sessionTtl;
    public readonly int $playerTtl;

    private readonly string $matchSha;
    private readonly string $leaveSha;

    /**
     * The numeric options are untyped on purpose. PHP can coerce a float, a
     * string or a boolean to an int parameter, and a fractional TTL would make
     * EXPIRE fail after the claim script has already removed the players.
     */
    public function __construct(
        public readonly ClientInterface $redis,
        public readonly string $prefix = 'mm',
        mixed $teamSize = 2,
        mixed $baseRange = 100.0,
        mixed $widenPerSecond = 10.0,
        mixed $maxRange = 1000.0,
        mixed $sessionTtl = 600,
        mixed $playerTtl = 300,
    ) {
        if (!is_int($teamSize) || $teamSize < 1) {
            throw new InvalidArgumentException('teamSize must be at least 1');
        }
        foreach ([$baseRange, $widenPerSecond, $maxRange] as $range) {
            if (!self::isNumber($range) || !is_finite((float) $range) || $range < 0) {
                throw new InvalidArgumentException('ranges must be finite and not negative');
            }
        }
        foreach ([$sessionTtl, $playerTtl] as $ttl) {
            if (!is_int($ttl) || $ttl < 1) {
                throw new InvalidArgumentException('TTLs must be whole numbers of at least 1 second');
            }
        }
        $this->teamSize = $teamSize;
        $this->baseRange = (float) $baseRange;
        $this->widenPerSecond = (float) $widenPerSecond;
        $this->maxRange = (float) $maxRange;
        $this->sessionTtl = $sessionTtl;
        $this->playerTtl = $playerTtl;
        $this->matchSha = sha1(self::MATCH_SCRIPT);
        $this->leaveSha = sha1(self::LEAVE_SCRIPT);
    }

    /**
     * Reject text that isn't valid UTF-8. The session record stores IDs as
     * JSON, and json_decode() would fail on them when the session is read.
     */
    private static function requireUtf8(string ...$texts): void
    {
        foreach ($texts as $text) {
            if (preg_match('//u', $text) !== 1) {
                throw new InvalidArgumentException('player ID and mode must be valid UTF-8');
            }
        }
    }

    private static function isNumber(mixed $value): bool
    {
        return is_int($value) || is_float($value);
    }

    /**
     * Return the given time, or the current time, as a float. Rejects NaN,
     * infinity, booleans and strings before anything is written to Redis.
     */
    private static function resolveNow(mixed $now): float
    {
        if ($now === null) {
            return microtime(true);
        }
        if (!self::isNumber($now) || !is_finite((float) $now)) {
            throw new InvalidArgumentException('now must be a finite number');
        }
        return (float) $now;
    }

    // Key names. Every key starts with the prefix. To use Redis Cluster, give
    // the prefix a hash tag, such as "{mm}", so all keys share one slot.
    public function skillKey(string $mode): string
    {
        return "{$this->prefix}:queue:{$mode}:skill";
    }

    public function timeKey(string $mode): string
    {
        return "{$this->prefix}:queue:{$mode}:time";
    }

    public function playersKey(string $mode): string
    {
        return "{$this->prefix}:players:{$mode}";
    }

    public function sessionKey(string $sessionId): string
    {
        return "{$this->prefix}:session:{$sessionId}";
    }

    /**
     * Format a float so that it round-trips: the shortest text that parses
     * back to the same value, like Python's repr(). PHP's own string cast
     * rounds to 14 digits, which would corrupt a Unix timestamp.
     */
    public static function num(float $value): string
    {
        return var_export($value, true);
    }

    /**
     * Add a player to the queue. Joining again resets the wait.
     */
    public function join(string $playerId, string $mode, float $skill, ?string $name = null, mixed $now = null): void
    {
        self::requireUtf8($playerId, $mode);
        if (!is_finite($skill)) {
            throw new InvalidArgumentException('skill must be a finite number');
        }
        $now = self::resolveNow($now);
        $record = json_encode([
            'name' => $name ?? $playerId,
            'skill' => $skill,
            'joined_at' => $now,
        ], JSON_PRESERVE_ZERO_FRACTION | JSON_THROW_ON_ERROR);

        $skillKey = $this->skillKey($mode);
        $timeKey = $this->timeKey($mode);
        $playersKey = $this->playersKey($mode);
        $skillText = self::num($skill);
        $nowText = self::num($now);
        $this->redis->transaction(function ($tx) use ($playersKey, $skillKey, $timeKey, $playerId, $record, $skillText, $nowText) {
            $tx->hset($playersKey, $playerId, $record);
            $tx->zadd($skillKey, [$playerId => $skillText]);
            $tx->zadd($timeKey, [$playerId => $nowText]);
        });
    }

    /**
     * Remove a waiting player. Returns true if the player was waiting.
     */
    public function leave(string $playerId, string $mode): bool
    {
        self::requireUtf8($playerId, $mode);
        $removed = $this->runScript(
            self::LEAVE_SCRIPT,
            $this->leaveSha,
            [$this->skillKey($mode), $this->timeKey($mode), $this->playersKey($mode)],
            [$playerId]
        );
        return (int) $removed === 1;
    }

    /**
     * Form one session if the longest-waiting player can be matched.
     *
     * @return array{session_id: string, mode: string, players: string[], created_at: float}|null
     */
    public function tryMatch(string $mode, mixed $now = null): ?array
    {
        self::requireUtf8($mode);
        $now = self::resolveNow($now);
        $sessionId = bin2hex(random_bytes(16));
        $members = $this->runScript(
            self::MATCH_SCRIPT,
            $this->matchSha,
            [
                $this->skillKey($mode), $this->timeKey($mode),
                $this->playersKey($mode), $this->sessionKey($sessionId),
            ],
            [
                self::num($now), (string) $this->teamSize, self::num($this->baseRange),
                self::num($this->widenPerSecond), self::num($this->maxRange),
                (string) $this->sessionTtl, (string) $this->playerTtl, $mode, $sessionId,
            ]
        );
        if (!$members) {
            return null;
        }
        return [
            'session_id' => $sessionId,
            'mode' => $mode,
            'players' => array_map('strval', $members),
            'created_at' => $now,
        ];
    }

    /**
     * @return array{session_id: string, mode: string, players: string[], names: string[], created_at: float}|null
     */
    public function getSession(string $sessionId): ?array
    {
        $fields = $this->redis->hgetall($this->sessionKey($sessionId));
        if (!$fields) {
            return null;
        }
        return [
            'session_id' => (string) $fields['session_id'],
            'mode' => (string) $fields['mode'],
            'players' => array_map('strval', json_decode($fields['players'], true, 512, JSON_THROW_ON_ERROR)),
            'names' => array_map('strval', json_decode($fields['names'], true, 512, JSON_THROW_ON_ERROR)),
            'created_at' => (float) $fields['created_at'],
        ];
    }

    public function queueSize(string $mode): int
    {
        return (int) $this->redis->zcard($this->skillKey($mode));
    }

    public function endSession(string $sessionId): bool
    {
        return (int) $this->redis->del([$this->sessionKey($sessionId)]) > 0;
    }

    /**
     * Run a script by SHA, and load it with EVAL if the server doesn't have it yet.
     *
     * @param string[] $keys
     * @param string[] $args
     */
    private function runScript(string $script, string $sha, array $keys, array $args): mixed
    {
        $numKeys = count($keys);
        try {
            return $this->redis->evalsha($sha, $numKeys, ...$keys, ...$args);
        } catch (ServerException $e) {
            if (!str_starts_with($e->getMessage(), 'NOSCRIPT')) {
                throw $e;
            }
            return $this->redis->eval($script, $numKeys, ...$keys, ...$args);
        }
    }
}
