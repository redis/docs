import io.lettuce.core.RedisClient;
import io.lettuce.core.RedisNoScriptException;
import io.lettuce.core.ScriptOutputType;
import io.lettuce.core.TransactionResult;
import io.lettuce.core.api.StatefulRedisConnection;
import io.lettuce.core.api.sync.RedisCommands;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.locks.ReentrantLock;

/**
 * Redis matchmaking helper.
 *
 * Players wait in two sorted sets per game mode: one scored by skill and one
 * scored by join time. A hash per mode holds each waiting player's details. A Lua
 * script claims a whole group in one atomic step: it takes the longest-waiting
 * player (the anchor), finds teamSize - 1 other waiting players whose skill is
 * within the anchor's acceptable range, removes them from the queue, and creates
 * the session hash before any other client can see the queue again. Every key
 * the scripts touch is passed in KEYS, so they are safe on Redis Cluster when the
 * keys share a hash slot.
 */
public class Matchmaker {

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

    /** The result of a successful {@link #tryMatch}. */
    public record Match(String sessionId, String mode, List<String> players, double createdAt) {}

    /** A session as stored in Redis. */
    public record Session(String sessionId, String mode, List<String> players,
                          List<String> names, double createdAt) {}

    public final String prefix;
    public final int teamSize;
    public final double baseRange;
    public final double widenPerSecond;
    public final double maxRange;
    public final int sessionTtl;
    public final int playerTtl;

    private final RedisClient client;
    private final StatefulRedisConnection<String, String> connection;
    private final RedisCommands<String, String> redis;
    // MULTI/EXEC state belongs to a connection, so join() uses its own
    // connection and a lock. Every other command shares the main connection,
    // which is safe to use from many threads.
    private StatefulRedisConnection<String, String> txConnection;
    private final ReentrantLock txLock = new ReentrantLock();
    private final String matchSha;
    private final String leaveSha;

    public Matchmaker(RedisClient client) {
        this(client, "mm", 2, 100.0, 10.0, 1000.0, 600, 300);
    }

    public Matchmaker(RedisClient client, String prefix, int teamSize, double baseRange,
                      double widenPerSecond, double maxRange, int sessionTtl, int playerTtl) {
        if (teamSize < 1) {
            throw new IllegalArgumentException("team_size must be at least 1");
        }
        if (!validRange(baseRange) || !validRange(widenPerSecond) || !validRange(maxRange)) {
            throw new IllegalArgumentException("ranges must be finite and not negative");
        }
        // The int type already rules out a fractional TTL.
        if (sessionTtl < 1 || playerTtl < 1) {
            throw new IllegalArgumentException("TTLs must be whole numbers of at least 1 second");
        }
        this.client = client;
        this.prefix = prefix;
        this.teamSize = teamSize;
        this.baseRange = baseRange;
        this.widenPerSecond = widenPerSecond;
        this.maxRange = maxRange;
        this.sessionTtl = sessionTtl;
        this.playerTtl = playerTtl;
        this.connection = client.connect();
        this.redis = connection.sync();
        this.txConnection = client.connect();
        this.matchSha = redis.scriptLoad(MATCH_SCRIPT);
        this.leaveSha = redis.scriptLoad(LEAVE_SCRIPT);
    }

    /** The shared synchronous commands, for code that reads queue state directly. */
    public RedisCommands<String, String> redis() {
        return redis;
    }

    public void close() {
        txLock.lock();
        try {
            if (txConnection != null) {
                txConnection.close();
            }
        } finally {
            txLock.unlock();
        }
        connection.close();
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

    /** Formats a double with its shortest round-trip digits, never in scientific notation. */
    static String fmt(double value) {
        return new BigDecimal(Double.toString(value)).toPlainString();
    }

    private static boolean validRange(double value) {
        return !Double.isNaN(value) && !Double.isInfinite(value) && value >= 0;
    }

    private static double nowSeconds() {
        return System.currentTimeMillis() / 1000.0;
    }

    /** Resolves an optional time, rejecting NaN and infinity before any Redis call. */
    private static double resolveNow(Double now) {
        double value = now == null ? nowSeconds() : now;
        if (Double.isNaN(value) || Double.isInfinite(value)) {
            throw new IllegalArgumentException("now must be a finite number");
        }
        return value;
    }

    public void join(String playerId, String mode, double skill) {
        join(playerId, mode, skill, null, null);
    }

    public void join(String playerId, String mode, double skill, String name) {
        join(playerId, mode, skill, name, null);
    }

    /**
     * Adds a player to the queue. Joining again resets the wait. A null name
     * defaults to the player ID, and a null now means the current time.
     */
    public void join(String playerId, String mode, double skill, String name, Double now) {
        if (Double.isNaN(skill) || Double.isInfinite(skill)) {
            throw new IllegalArgumentException("skill must be a finite number");
        }
        double joinedAt = resolveNow(now);
        Map<String, Object> record = new LinkedHashMap<>();
        record.put("name", name != null ? name : playerId);
        record.put("skill", skill);
        record.put("joined_at", joinedAt);
        String json = Json.stringify(record);

        txLock.lock();
        try {
            if (txConnection == null) {
                txConnection = client.connect();
            }
            RedisCommands<String, String> tx = txConnection.sync();
            tx.multi();
            try {
                tx.hset(playersKey(mode), playerId, json);
                tx.zadd(skillKey(mode), skill, playerId);
                tx.zadd(timeKey(mode), joinedAt, playerId);
            } catch (RuntimeException e) {
                tx.discard();
                throw e;
            }
            TransactionResult result = tx.exec();
            if (result.wasDiscarded()) {
                throw new IllegalStateException("join transaction was discarded");
            }
        } catch (RuntimeException e) {
            // The connection may still hold transaction state or queued
            // commands. Drop it, and open a fresh one on the next join.
            resetTxConnection();
            throw e;
        } finally {
            txLock.unlock();
        }
    }

    /** Closes the transaction connection. The caller holds txLock. */
    private void resetTxConnection() {
        StatefulRedisConnection<String, String> broken = txConnection;
        txConnection = null;
        if (broken != null) {
            try {
                broken.close();
            } catch (RuntimeException ignored) {
                // The connection is already unusable.
            }
        }
    }

    /** Removes a waiting player. Returns true if the player was waiting. */
    public boolean leave(String playerId, String mode) {
        Long removed = runScript(LEAVE_SCRIPT, leaveSha, ScriptOutputType.INTEGER,
                new String[] {skillKey(mode), timeKey(mode), playersKey(mode)},
                playerId);
        return removed != null && removed != 0;
    }

    public Match tryMatch(String mode) {
        return tryMatch(mode, null);
    }

    /** Forms one session if the longest-waiting player can be matched, otherwise returns null. */
    public Match tryMatch(String mode, Double now) {
        double at = resolveNow(now);
        String sessionId = UUID.randomUUID().toString().replace("-", "");
        List<Object> members = runScript(MATCH_SCRIPT, matchSha, ScriptOutputType.MULTI,
                new String[] {skillKey(mode), timeKey(mode), playersKey(mode), sessionKey(sessionId)},
                fmt(at), String.valueOf(teamSize), fmt(baseRange), fmt(widenPerSecond),
                fmt(maxRange), String.valueOf(sessionTtl), String.valueOf(playerTtl),
                mode, sessionId);
        // The script returns false when nothing matches. Lettuce's MULTI output
        // turns that nil reply into a list holding a single null.
        if (members == null || members.isEmpty() || members.contains(null)) {
            return null;
        }
        List<String> players = new ArrayList<>();
        for (Object m : members) {
            players.add(String.valueOf(m));
        }
        return new Match(sessionId, mode, players, at);
    }

    public Session getSession(String sessionId) {
        Map<String, String> fields = redis.hgetall(sessionKey(sessionId));
        if (fields.isEmpty()) {
            return null;
        }
        return new Session(
                fields.get("session_id"),
                fields.get("mode"),
                strings(Json.parse(fields.get("players"))),
                strings(Json.parse(fields.get("names"))),
                Double.parseDouble(fields.get("created_at")));
    }

    public long queueSize(String mode) {
        return redis.zcard(skillKey(mode));
    }

    public boolean endSession(String sessionId) {
        return redis.del(sessionKey(sessionId)) > 0;
    }

    @SuppressWarnings("unchecked")
    private <T> T runScript(String script, String sha, ScriptOutputType type,
                            String[] keys, String... args) {
        try {
            return (T) redis.evalsha(sha, type, keys, args);
        } catch (RedisNoScriptException e) {
            // The script cache was flushed. EVAL runs the script and caches it again.
            return (T) redis.eval(script, type, keys, args);
        }
    }

    private static List<String> strings(Object json) {
        List<String> out = new ArrayList<>();
        for (Object item : (List<?>) json) {
            out.add(String.valueOf(item));
        }
        return out;
    }

    /** A small JSON reader and writer, so the example needs no JSON dependency. */
    public static final class Json {
        private final String text;
        private int pos;

        private Json(String text) {
            this.text = text;
        }

        public static Object parse(String text) {
            Json p = new Json(text);
            Object value = p.value();
            p.skipSpace();
            if (p.pos != text.length()) {
                throw new IllegalArgumentException("trailing characters in JSON");
            }
            return value;
        }

        private void skipSpace() {
            while (pos < text.length() && Character.isWhitespace(text.charAt(pos))) {
                pos++;
            }
        }

        private Object value() {
            skipSpace();
            char c = text.charAt(pos);
            if (c == '{') {
                pos++;
                Map<String, Object> map = new LinkedHashMap<>();
                skipSpace();
                if (text.charAt(pos) == '}') {
                    pos++;
                    return map;
                }
                while (true) {
                    skipSpace();
                    String key = string();
                    skipSpace();
                    expect(':');
                    map.put(key, value());
                    skipSpace();
                    if (text.charAt(pos) == ',') {
                        pos++;
                    } else {
                        expect('}');
                        return map;
                    }
                }
            }
            if (c == '[') {
                pos++;
                List<Object> list = new ArrayList<>();
                skipSpace();
                if (text.charAt(pos) == ']') {
                    pos++;
                    return list;
                }
                while (true) {
                    list.add(value());
                    skipSpace();
                    if (text.charAt(pos) == ',') {
                        pos++;
                    } else {
                        expect(']');
                        return list;
                    }
                }
            }
            if (c == '"') {
                return string();
            }
            if (text.startsWith("true", pos)) {
                pos += 4;
                return Boolean.TRUE;
            }
            if (text.startsWith("false", pos)) {
                pos += 5;
                return Boolean.FALSE;
            }
            if (text.startsWith("null", pos)) {
                pos += 4;
                return null;
            }
            int start = pos;
            while (pos < text.length() && "+-0123456789.eE".indexOf(text.charAt(pos)) >= 0) {
                pos++;
            }
            if (start == pos) {
                throw new IllegalArgumentException("unexpected character in JSON at " + pos);
            }
            String number = text.substring(start, pos);
            if (number.matches("-?\\d+")) {
                try {
                    return Long.parseLong(number);
                } catch (NumberFormatException e) {
                    // An integer literal too large for a long, such as 1e20 written out in full.
                    return Double.parseDouble(number);
                }
            }
            return Double.parseDouble(number);
        }

        private void expect(char c) {
            if (text.charAt(pos) != c) {
                throw new IllegalArgumentException("expected '" + c + "' in JSON at " + pos);
            }
            pos++;
        }

        private String string() {
            expect('"');
            StringBuilder sb = new StringBuilder();
            while (true) {
                char c = text.charAt(pos++);
                if (c == '"') {
                    return sb.toString();
                }
                if (c != '\\') {
                    sb.append(c);
                    continue;
                }
                char e = text.charAt(pos++);
                switch (e) {
                    case 'b': sb.append('\b'); break;
                    case 'f': sb.append('\f'); break;
                    case 'n': sb.append('\n'); break;
                    case 'r': sb.append('\r'); break;
                    case 't': sb.append('\t'); break;
                    case 'u':
                        sb.append((char) Integer.parseInt(text.substring(pos, pos + 4), 16));
                        pos += 4;
                        break;
                    default: sb.append(e); // covers \" \\ and \/
                }
            }
        }

        public static String stringify(Object value) {
            StringBuilder sb = new StringBuilder();
            write(sb, value);
            return sb.toString();
        }

        private static void write(StringBuilder sb, Object value) {
            if (value == null) {
                sb.append("null");
            } else if (value instanceof String s) {
                sb.append('"');
                for (int i = 0; i < s.length(); i++) {
                    char c = s.charAt(i);
                    switch (c) {
                        case '"': sb.append("\\\""); break;
                        case '\\': sb.append("\\\\"); break;
                        case '\n': sb.append("\\n"); break;
                        case '\r': sb.append("\\r"); break;
                        case '\t': sb.append("\\t"); break;
                        default:
                            if (c < 0x20) {
                                sb.append(String.format("\\u%04x", (int) c));
                            } else {
                                sb.append(c);
                            }
                    }
                }
                sb.append('"');
            } else if (value instanceof Double || value instanceof Float) {
                sb.append(fmt(((Number) value).doubleValue()));
            } else if (value instanceof Number || value instanceof Boolean) {
                sb.append(value);
            } else if (value instanceof Map<?, ?> map) {
                sb.append('{');
                boolean first = true;
                for (Map.Entry<?, ?> e : map.entrySet()) {
                    if (!first) {
                        sb.append(", ");
                    }
                    first = false;
                    write(sb, String.valueOf(e.getKey()));
                    sb.append(": ");
                    write(sb, e.getValue());
                }
                sb.append('}');
            } else if (value instanceof Iterable<?> items) {
                sb.append('[');
                boolean first = true;
                for (Object item : items) {
                    if (!first) {
                        sb.append(", ");
                    }
                    first = false;
                    write(sb, item);
                }
                sb.append(']');
            } else {
                throw new IllegalArgumentException("cannot write " + value.getClass());
            }
        }
    }
}
