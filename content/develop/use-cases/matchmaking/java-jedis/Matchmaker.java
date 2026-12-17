import com.google.gson.Gson;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonParser;
import redis.clients.jedis.RedisClient;
import redis.clients.jedis.AbstractTransaction;
import redis.clients.jedis.exceptions.JedisDataException;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Redis matchmaking helper.
 *
 * <p>Players wait in two sorted sets per game mode: one scored by skill and one
 * scored by join time. A hash per mode holds each waiting player's details. A Lua
 * script claims a whole group in one atomic step: it takes the longest-waiting
 * player (the anchor), finds teamSize - 1 other waiting players whose skill is
 * within the anchor's acceptable range, removes them from the queue, and creates
 * the session hash before any other client can see the queue again. Every key
 * the scripts touch is passed in KEYS, so they are safe on Redis Cluster when the
 * keys share a hash slot.</p>
 */
public class Matchmaker {

    /** A session that tryMatch just formed. */
    public record Match(String sessionId, String mode, List<String> players, double createdAt) {
    }

    /** A session read back with getSession. */
    public record Session(String sessionId, String mode, List<String> players, List<String> names,
                          double createdAt) {
    }

    // KEYS[1] skill sorted set, KEYS[2] join-time sorted set, KEYS[3] players hash,
    // KEYS[4] session hash
    // ARGV: now, team_size, base_range, widen_per_second, max_range, session_ttl,
    //       player_ttl, mode, session id
    //
    // The script never reads the server clock. The caller passes `now`, so the
    // result is deterministic and the effects replicate safely.
    static final String MATCH_SCRIPT = """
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
""";

    // KEYS[1] skill sorted set, KEYS[2] join-time sorted set, KEYS[3] players hash
    // ARGV[1] player id
    static final String LEAVE_SCRIPT = """
local removed = redis.call('ZREM', KEYS[1], ARGV[1])
redis.call('ZREM', KEYS[2], ARGV[1])
if removed == 1 then redis.call('HDEL', KEYS[3], ARGV[1]) end
return removed
""";

    private static final Gson GSON = new Gson();

    private final RedisClient redis;
    private final String prefix;
    private final int teamSize;
    private final double baseRange;
    private final double widenPerSecond;
    private final double maxRange;
    private final int sessionTtl;
    private final int playerTtl;
    private final Script matchScript = new Script(MATCH_SCRIPT);
    private final Script leaveScript = new Script(LEAVE_SCRIPT);

    public Matchmaker(RedisClient redis) {
        this(redis, "mm", 2, 100.0, 10.0, 1000.0, 600, 300);
    }

    public Matchmaker(RedisClient redis, String prefix, int teamSize, double baseRange,
                      double widenPerSecond, double maxRange, int sessionTtl, int playerTtl) {
        if (teamSize < 1) {
            throw new IllegalArgumentException("teamSize must be at least 1");
        }
        for (double range : new double[] {baseRange, widenPerSecond, maxRange}) {
            if (!Double.isFinite(range) || range < 0) {
                throw new IllegalArgumentException("ranges must be finite and not negative");
            }
        }
        if (sessionTtl < 1 || playerTtl < 1) {
            throw new IllegalArgumentException("TTLs must be whole numbers of at least 1 second");
        }
        this.redis = redis;
        this.prefix = prefix;
        this.teamSize = teamSize;
        this.baseRange = baseRange;
        this.widenPerSecond = widenPerSecond;
        this.maxRange = maxRange;
        this.sessionTtl = sessionTtl;
        this.playerTtl = playerTtl;
    }

    public RedisClient redis() {
        return redis;
    }

    public int teamSize() {
        return teamSize;
    }

    public double baseRange() {
        return baseRange;
    }

    public double widenPerSecond() {
        return widenPerSecond;
    }

    public double maxRange() {
        return maxRange;
    }

    public int sessionTtl() {
        return sessionTtl;
    }

    public int playerTtl() {
        return playerTtl;
    }

    // Key names. Every key starts with the prefix. To use Redis Cluster, give
    // the prefix a hash tag, such as "{mm}", so all keys share one slot.
    public String skillKey(String mode) {
        return prefix + ":queue:" + mode + ":skill";
    }

    public String timeKey(String mode) {
        return prefix + ":queue:" + mode + ":time";
    }

    public String playersKey(String mode) {
        return prefix + ":players:" + mode;
    }

    public String sessionKey(String sessionId) {
        return prefix + ":session:" + sessionId;
    }

    /** Add a player to the queue, using the current time. Joining again resets the wait. */
    public void join(String playerId, String mode, double skill) {
        join(playerId, mode, skill, null, null);
    }

    /**
     * Add a player to the queue. Joining again resets the wait.
     *
     * @param name display name, or null to use the player ID
     * @param now  Unix seconds, or null to use the current time
     */
    public void join(String playerId, String mode, double skill, String name, Double now) {
        if (!Double.isFinite(skill)) {
            throw new IllegalArgumentException("skill must be a finite number");
        }
        double joinedAt = now == null ? currentTime() : now;
        if (!Double.isFinite(joinedAt)) {
            throw new IllegalArgumentException("now must be a finite number");
        }
        Map<String, Object> record = new LinkedHashMap<>();
        record.put("name", name != null ? name : playerId);
        record.put("skill", skill);
        record.put("joined_at", joinedAt);
        try (AbstractTransaction tx = redis.multi()) {
            tx.hset(playersKey(mode), playerId, GSON.toJson(record));
            tx.zadd(skillKey(mode), skill, playerId);
            tx.zadd(timeKey(mode), joinedAt, playerId);
            tx.exec();
        }
    }

    /** Remove a waiting player. Returns true if the player was waiting. */
    public boolean leave(String playerId, String mode) {
        Object removed = leaveScript.run(
                List.of(skillKey(mode), timeKey(mode), playersKey(mode)),
                List.of(playerId));
        return removed instanceof Long && (Long) removed != 0;
    }

    /** Form one session if the longest-waiting player can be matched. Returns null if not. */
    public Match tryMatch(String mode) {
        return tryMatch(mode, null);
    }

    /**
     * Form one session if the longest-waiting player can be matched.
     *
     * @param now Unix seconds, or null to use the current time
     * @return the new session, or null if no group formed
     */
    public Match tryMatch(String mode, Double now) {
        double at = now == null ? currentTime() : now;
        if (!Double.isFinite(at)) {
            throw new IllegalArgumentException("now must be a finite number");
        }
        String sessionId = UUID.randomUUID().toString().replace("-", "");
        Object members = matchScript.run(
                List.of(skillKey(mode), timeKey(mode), playersKey(mode), sessionKey(sessionId)),
                List.of(number(at), String.valueOf(teamSize), number(baseRange),
                        number(widenPerSecond), number(maxRange), String.valueOf(sessionTtl),
                        String.valueOf(playerTtl), mode, sessionId));
        if (!(members instanceof List<?> list) || list.isEmpty()) {
            return null;
        }
        List<String> players = new ArrayList<>();
        for (Object member : list) {
            players.add(text(member));
        }
        return new Match(sessionId, mode, players, at);
    }

    /** Read a session back, or return null if it has ended or expired. */
    public Session getSession(String sessionId) {
        Map<String, String> fields = redis.hgetAll(sessionKey(sessionId));
        if (fields.isEmpty()) {
            return null;
        }
        return new Session(
                fields.get("session_id"),
                fields.get("mode"),
                strings(fields.get("players")),
                strings(fields.get("names")),
                Double.parseDouble(fields.get("created_at")));
    }

    public long queueSize(String mode) {
        return redis.zcard(skillKey(mode));
    }

    /** Delete a session. Returns true if it existed. */
    public boolean endSession(String sessionId) {
        return redis.del(sessionKey(sessionId)) > 0;
    }

    private static double currentTime() {
        return System.currentTimeMillis() / 1000.0;
    }

    /** Format a double so Lua and Python read back the same value. */
    static String number(double value) {
        return new BigDecimal(Double.toString(value)).toPlainString();
    }

    private static String text(Object value) {
        return value instanceof byte[] bytes
                ? new String(bytes, java.nio.charset.StandardCharsets.UTF_8)
                : String.valueOf(value);
    }

    private static List<String> strings(String json) {
        JsonArray array = JsonParser.parseString(json).getAsJsonArray();
        List<String> out = new ArrayList<>();
        for (JsonElement element : array) {
            out.add(element.getAsString());
        }
        return out;
    }

    /** Runs a script with EVALSHA and loads it on the first NOSCRIPT error. */
    private final class Script {
        private final String source;
        private volatile String sha;

        Script(String source) {
            this.source = source;
        }

        Object run(List<String> keys, List<String> args) {
            if (sha == null) {
                sha = redis.scriptLoad(source);
            }
            try {
                return redis.evalsha(sha, keys, args);
            } catch (JedisDataException e) {
                if (e.getMessage() == null || !e.getMessage().startsWith("NOSCRIPT")) {
                    throw e;
                }
                sha = redis.scriptLoad(source);
                return redis.evalsha(sha, keys, args);
            }
        }
    }
}
