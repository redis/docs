using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using StackExchange.Redis;

namespace MatchmakingDemo;

/// <summary>A session that <see cref="Matchmaker.TryMatch"/> has just formed.</summary>
public sealed record MatchResult(string SessionId, string Mode, IReadOnlyList<string> Players, double CreatedAt);

/// <summary>A session read back from Redis by <see cref="Matchmaker.GetSession"/>.</summary>
public sealed record SessionInfo(
    string SessionId, string Mode, IReadOnlyList<string> Players, IReadOnlyList<string> Names, double CreatedAt);

/// <summary>
/// Redis matchmaking helper.
///
/// Players wait in two sorted sets per game mode: one scored by skill and one
/// scored by join time. A hash per mode holds each waiting player's details. A Lua
/// script claims a whole group in one atomic step: it takes the longest-waiting
/// player (the anchor), finds team_size - 1 other waiting players whose skill is
/// within the anchor's acceptable range, removes them from the queue, and creates
/// the session hash before any other client can see the queue again. Every key
/// the scripts touch is passed in KEYS, so they are safe on Redis Cluster when the
/// keys share a hash slot.
/// </summary>
public sealed class Matchmaker
{
    // KEYS[1] skill sorted set, KEYS[2] join-time sorted set, KEYS[3] players hash,
    // KEYS[4] session hash
    // ARGV: now, team_size, base_range, widen_per_second, max_range, session_ttl,
    //       player_ttl, mode, session id
    //
    // The script never reads the server clock. The caller passes `now`, so the
    // result is deterministic and the effects replicate safely.
    private const string MatchScript = """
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
    private const string LeaveScript = """
local removed = redis.call('ZREM', KEYS[1], ARGV[1])
redis.call('ZREM', KEYS[2], ARGV[1])
if removed == 1 then redis.call('HDEL', KEYS[3], ARGV[1]) end
return removed
""";

    private static readonly byte[] MatchSha = Sha1(MatchScript);
    private static readonly byte[] LeaveSha = Sha1(LeaveScript);

    private readonly IDatabase _db;

    public string Prefix { get; }
    public int TeamSize { get; }
    public double BaseRange { get; }
    public double WidenPerSecond { get; }
    public double MaxRange { get; }
    public int SessionTtl { get; }
    public int PlayerTtl { get; }

    public Matchmaker(
        IDatabase db,
        string prefix = "mm",
        int teamSize = 2,
        double baseRange = 100.0,
        double widenPerSecond = 10.0,
        double maxRange = 1000.0,
        int sessionTtl = 600,
        int playerTtl = 300)
    {
        if (teamSize < 1) throw new ArgumentException("team_size must be at least 1");
        if (!IsValidRange(baseRange) || !IsValidRange(widenPerSecond) || !IsValidRange(maxRange))
            throw new ArgumentException("ranges must be finite and not negative");
        // The TTL parameters are ints, so they are always whole numbers.
        if (sessionTtl < 1 || playerTtl < 1)
            throw new ArgumentException("TTLs must be whole numbers of at least 1 second");
        _db = db;
        Prefix = prefix;
        TeamSize = teamSize;
        BaseRange = baseRange;
        WidenPerSecond = widenPerSecond;
        MaxRange = maxRange;
        SessionTtl = sessionTtl;
        PlayerTtl = playerTtl;
    }

    public IDatabase Database => _db;

    // Key names. Every key starts with the prefix. To use Redis Cluster, give
    // the prefix a hash tag, such as "{mm}", so all keys share one slot.
    public string SkillKey(string mode) => $"{Prefix}:queue:{mode}:skill";
    public string TimeKey(string mode) => $"{Prefix}:queue:{mode}:time";
    public string PlayersKey(string mode) => $"{Prefix}:players:{mode}";
    public string SessionKey(string sessionId) => $"{Prefix}:session:{sessionId}";

    /// <summary>Add a player to the queue. Joining again resets the wait.</summary>
    public void Join(string playerId, string mode, double skill, string? name = null, double? now = null)
    {
        if (!double.IsFinite(skill)) throw new ArgumentException("skill must be a finite number");
        var at = now ?? Now();
        if (!double.IsFinite(at)) throw new ArgumentException("now must be a finite number");
        var record = JsonSerializer.Serialize(new Dictionary<string, object>
        {
            ["name"] = name ?? playerId,
            ["skill"] = skill,
            ["joined_at"] = at,
        });
        var tran = _db.CreateTransaction();
        _ = tran.HashSetAsync(PlayersKey(mode), playerId, record);
        _ = tran.SortedSetAddAsync(SkillKey(mode), playerId, skill);
        _ = tran.SortedSetAddAsync(TimeKey(mode), playerId, at);
        if (!tran.Execute()) throw new InvalidOperationException("The join transaction was not committed");
    }

    /// <summary>Remove a waiting player. Returns true if the player was waiting.</summary>
    public bool Leave(string playerId, string mode)
    {
        RedisKey[] keys = { SkillKey(mode), TimeKey(mode), PlayersKey(mode) };
        RedisValue[] args = { playerId };
        var removed = Run(LeaveScript, LeaveSha, keys, args);
        return (long)removed != 0;
    }

    /// <summary>Form one session if the longest-waiting player can be matched.</summary>
    public MatchResult? TryMatch(string mode, double? now = null)
    {
        var at = now ?? Now();
        if (!double.IsFinite(at)) throw new ArgumentException("now must be a finite number");
        var sessionId = Guid.NewGuid().ToString("N");
        RedisKey[] keys = { SkillKey(mode), TimeKey(mode), PlayersKey(mode), SessionKey(sessionId) };
        RedisValue[] args =
        {
            Num(at), TeamSize, Num(BaseRange), Num(WidenPerSecond), Num(MaxRange),
            SessionTtl, PlayerTtl, mode, sessionId,
        };
        var result = Run(MatchScript, MatchSha, keys, args);
        if (result.IsNull) return null;
        var members = ((RedisResult[])result!).Select(m => (string)m!).ToList();
        if (members.Count == 0) return null;
        return new MatchResult(sessionId, mode, members, at);
    }

    public SessionInfo? GetSession(string sessionId)
    {
        var entries = _db.HashGetAll(SessionKey(sessionId));
        if (entries.Length == 0) return null;
        var data = entries.ToDictionary(e => (string)e.Name!, e => (string)e.Value!);
        return new SessionInfo(
            data["session_id"],
            data["mode"],
            JsonSerializer.Deserialize<List<string>>(data["players"])!,
            JsonSerializer.Deserialize<List<string>>(data["names"])!,
            double.Parse(data["created_at"], CultureInfo.InvariantCulture));
    }

    public long QueueSize(string mode) => _db.SortedSetLength(SkillKey(mode));

    public bool EndSession(string sessionId) => _db.KeyDelete(SessionKey(sessionId));

    // Run a script by SHA1, and fall back to EVAL (which also caches the script)
    // if the server has not seen it yet or has restarted.
    private RedisResult Run(string script, byte[] sha, RedisKey[] keys, RedisValue[] args)
    {
        try
        {
            return _db.ScriptEvaluate(sha, keys, args);
        }
        catch (RedisServerException ex) when (ex.Message.StartsWith("NOSCRIPT", StringComparison.Ordinal))
        {
            return _db.ScriptEvaluate(script, keys, args);
        }
    }

    // "R" gives the shortest text that parses back to the same double.
    private static string Num(double value) => value.ToString("R", CultureInfo.InvariantCulture);

    private static bool IsValidRange(double value) => double.IsFinite(value) && value >= 0;

    private static double Now() => (DateTime.UtcNow - DateTime.UnixEpoch).TotalSeconds;

    private static byte[] Sha1(string text) => SHA1.HashData(Encoding.UTF8.GetBytes(text));
}
