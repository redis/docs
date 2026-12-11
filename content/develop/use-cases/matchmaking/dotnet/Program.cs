using System.Diagnostics;
using System.Globalization;
using System.Reflection;
using System.Text.Json;
using MatchmakingDemo;
using StackExchange.Redis;

// Redis matchmaking demo server.
//
// Run this program and visit http://127.0.0.1:8095 to add players, watch sessions
// form, and let a player leave the queue. The server starts the matcher as a
// separate process, so the web server never forms a session itself.
//
//     dotnet run                      # web server + matcher process
//     dotnet run -- --no-matcher      # web server only
//     dotnet run -- --role matcher    # matcher only (run several if you like)

string[] Modes = { "ranked", "casual" };
const string Prefix = "mm-demo";
string[] BotNames =
{
    "Ash", "Birch", "Cedar", "Dune", "Ember", "Flint", "Gale", "Haze", "Iris", "Jade",
    "Kite", "Lark", "Moss", "Nova", "Onyx", "Pine", "Quill", "Reed", "Sage", "Thorn",
};
const string HeartbeatKey = Prefix + ":matcher-heartbeat";

var role = "web";
var noMatcher = false;
var host = "127.0.0.1";
var port = 8095;
var redisHost = "localhost";
var redisPort = 6379;
var teamSize = 2;
var baseRange = 100.0;
var widenPerSecond = 10.0;
var maxRange = 1000.0;
var sessionTtl = 600;
var playerTtl = 300;

try
{
    for (var i = 0; i < args.Length; i++)
    {
        string Next() => i + 1 < args.Length ? args[++i] : throw new ArgumentException($"{args[i]} needs a value");
        switch (args[i])
        {
            case "--role": role = Next(); break;
            case "--no-matcher": noMatcher = true; break;
            case "--host": host = Next(); break;
            case "--port": port = int.Parse(Next(), CultureInfo.InvariantCulture); break;
            case "--redis-host": redisHost = Next(); break;
            case "--redis-port": redisPort = int.Parse(Next(), CultureInfo.InvariantCulture); break;
            case "--team-size": teamSize = int.Parse(Next(), CultureInfo.InvariantCulture); break;
            case "--base-range": baseRange = double.Parse(Next(), CultureInfo.InvariantCulture); break;
            case "--widen-per-second": widenPerSecond = double.Parse(Next(), CultureInfo.InvariantCulture); break;
            case "--max-range": maxRange = double.Parse(Next(), CultureInfo.InvariantCulture); break;
            case "--session-ttl": sessionTtl = int.Parse(Next(), CultureInfo.InvariantCulture); break;
            case "--player-ttl": playerTtl = int.Parse(Next(), CultureInfo.InvariantCulture); break;
            default: throw new ArgumentException($"Unknown option {args[i]}");
        }
    }
    if (role != "web" && role != "matcher") throw new ArgumentException("--role must be 'web' or 'matcher'");
}
catch (Exception ex) when (ex is ArgumentException or FormatException or OverflowException)
{
    Console.Error.WriteLine($"Error: {ex.Message}");
    return 2;
}

ConnectionMultiplexer redis;
try
{
    redis = ConnectionMultiplexer.Connect($"{redisHost}:{redisPort}");
    redis.GetDatabase().Ping();
}
catch (Exception ex)
{
    Console.Error.WriteLine($"Cannot reach Redis at {redisHost}:{redisPort}: {ex.Message}");
    return 1;
}

var db = redis.GetDatabase();
var mm = new Matchmaker(
    db, prefix: Prefix, teamSize: teamSize, baseRange: baseRange, widenPerSecond: widenPerSecond,
    maxRange: maxRange, sessionTtl: sessionTtl, playerTtl: playerTtl);

// ---------------------------------------------------------------- matcher --

if (role == "matcher")
{
    // Poll every mode and form sessions until killed.
    //
    // Several matchers can run at once: the Lua script claims each group
    // atomically, so no player lands in two sessions.
    var stop = new CancellationTokenSource();
    Console.CancelKeyPress += (_, e) => { e.Cancel = true; stop.Cancel(); };
    var pid = Guid.NewGuid().ToString()[..8];
    var matched = 0;
    Console.WriteLine($"Matcher {pid} started for modes {string.Join(", ", Modes)}");
    while (!stop.IsCancellationRequested)
    {
        var formedAny = false;
        foreach (var mode in Modes)
        {
            while (mm.TryMatch(mode) is { } session)
            {
                formedAny = true;
                matched++;
                Console.WriteLine(
                    $"Matcher {pid}: session {session.SessionId[..8]} ({mode}) players=[{string.Join(", ", session.Players)}]");
            }
        }
        db.StringSet(
            HeartbeatKey,
            JsonSerializer.Serialize(new Dictionary<string, object> { ["id"] = pid, ["sessions_formed"] = matched }),
            TimeSpan.FromSeconds(5));
        if (!formedAny) stop.Token.WaitHandle.WaitOne(250);
    }
    return 0;
}

// -------------------------------------------------------------- web server --

Process? matcher = null;

var builder = WebApplication.CreateBuilder(Array.Empty<string>());
builder.Logging.ClearProviders();
builder.WebHost.UseUrls($"http://{host}:{port}");
var app = builder.Build();

app.Lifetime.ApplicationStopping.Register(() =>
{
    if (matcher is { HasExited: false })
    {
        matcher.Kill();
        matcher.WaitForExit(5000);
    }
});


app.MapGet("/", () => Results.Content(HtmlPage.Html, "text/html; charset=utf-8"));
app.MapGet("/index.html", () => Results.Content(HtmlPage.Html, "text/html; charset=utf-8"));
app.MapGet("/state", () => Json(BuildState()));

app.Map("/{action:regex(^(join|bots|leave|end)$)}", async (string action, HttpContext ctx) =>
{
    if (!HttpMethods.IsPost(ctx.Request.Method)) return Results.NotFound();
    try
    {
        if (!ctx.Request.HasFormContentType)
            throw new ArgumentException("the body must be form-encoded");
        var form = await ctx.Request.ReadFormAsync();
        // A blank value counts as missing, and the first value of a repeated field wins.
        string? Optional(string key) =>
            form.TryGetValue(key, out var v) && v.Count > 0 && !string.IsNullOrWhiteSpace(v[0]) ? v[0] : null;
        string Field(string key) => Optional(key) ?? throw new KeyNotFoundException($"'{key}'");
        double Dbl(string text) => double.Parse(text, NumberStyles.Float, CultureInfo.InvariantCulture);

        switch (action)
        {
            case "join":
            {
                var playerId = Guid.NewGuid().ToString("N")[..8];
                var name = (Optional("name") ?? "").Trim();
                // Cut by code points, so a surrogate pair is never split.
                name = string.Concat(name.EnumerateRunes().Take(30));
                if (name.Length == 0) name = $"Player-{playerId}";
                mm.Join(playerId, Field("mode"), Dbl(Field("skill")), name: name);
                return Json(new Dictionary<string, object?> { ["player_id"] = playerId });
            }
            case "bots":
            {
                var count = Math.Min(int.Parse(Optional("count") ?? "6", CultureInfo.InvariantCulture), 50);
                var low = Dbl(Optional("low") ?? "800");
                var high = Dbl(Optional("high") ?? "2400");
                var mode = Field("mode");
                for (var n = 0; n < count; n++)
                {
                    var pid = Guid.NewGuid().ToString("N")[..8];
                    var skill = Math.Round(low + Random.Shared.NextDouble() * (high - low));
                    mm.Join(pid, mode, skill, name: $"{BotNames[Random.Shared.Next(BotNames.Length)]}-{pid[..3]}");
                }
                return Json(new Dictionary<string, object?> { ["added"] = count });
            }
            case "leave":
                return Json(new Dictionary<string, object?> { ["left"] = mm.Leave(Field("player_id"), Field("mode")) });
            default:
                return Json(new Dictionary<string, object?> { ["ended"] = mm.EndSession(Field("session_id")) });
        }
    }
    catch (Exception ex) when (ex is KeyNotFoundException or FormatException or OverflowException or ArgumentException or InvalidDataException)
    {
        return Json(new Dictionary<string, object?> { ["error"] = $"bad request: {ex.Message}" }, 400);
    }
});

Dictionary<string, object?> BuildState()
{
    var now = (DateTime.UtcNow - DateTime.UnixEpoch).TotalSeconds;
    var queues = new Dictionary<string, object?>();
    foreach (var mode in Modes)
    {
        var ids = db.SortedSetRangeByRank(mm.TimeKey(mode), 0, 49).Select(v => (string)v!).ToArray();
        var records = ids.Length > 0
            ? db.HashGet(mm.PlayersKey(mode), ids.Select(i => (RedisValue)i).ToArray())
            : Array.Empty<RedisValue>();
        var players = new List<Dictionary<string, object?>>();
        for (var i = 0; i < ids.Length; i++)
        {
            string playerName = ids[i];
            var skill = 0.0;
            var joinedAt = now;
            if (!records[i].IsNull)
            {
                using var doc = JsonDocument.Parse((string)records[i]!);
                var root = doc.RootElement;
                if (root.TryGetProperty("name", out var n)) playerName = n.GetString() ?? ids[i];
                if (root.TryGetProperty("skill", out var s)) skill = s.GetDouble();
                if (root.TryGetProperty("joined_at", out var j)) joinedAt = j.GetDouble();
            }
            var waited = Math.Max(0.0, now - joinedAt);
            players.Add(new Dictionary<string, object?>
            {
                ["player_id"] = ids[i],
                ["name"] = playerName,
                ["skill"] = skill,
                ["waited"] = Math.Round(waited, 1),
                ["range"] = Math.Min(mm.MaxRange, mm.BaseRange + mm.WidenPerSecond * waited),
            });
        }
        queues[mode] = new Dictionary<string, object?> { ["size"] = mm.QueueSize(mode), ["players"] = players };
    }

    var sessions = new List<(SessionInfo Info, long Ttl)>();
    var server = redis.GetServer(redis.GetEndPoints()[0]);
    foreach (var key in server.Keys(database: 0, pattern: $"{Prefix}:session:*", pageSize: 200))
    {
        var sid = ((string)key!).Split(':')[^1];
        var session = mm.GetSession(sid);
        if (session is null) continue;
        var ttl = db.KeyTimeToLive(key);
        sessions.Add((session, ttl is null ? -1 : (long)Math.Ceiling(ttl.Value.TotalSeconds)));
    }
    var ordered = sessions.OrderByDescending(s => s.Info.CreatedAt).Take(30).Select(s => new Dictionary<string, object?>
    {
        ["session_id"] = s.Info.SessionId,
        ["mode"] = s.Info.Mode,
        ["players"] = s.Info.Players,
        ["names"] = s.Info.Names,
        ["created_at"] = s.Info.CreatedAt,
        ["ttl"] = s.Ttl,
    }).ToList();

    var beat = db.StringGet(HeartbeatKey);
    return new Dictionary<string, object?>
    {
        ["queues"] = queues,
        ["sessions"] = ordered,
        ["matcher"] = beat.IsNull ? null : JsonSerializer.Deserialize<JsonElement>((string)beat!),
        ["config"] = new Dictionary<string, object?>
        {
            ["team_size"] = mm.TeamSize,
            ["base_range"] = mm.BaseRange,
            ["widen_per_second"] = mm.WidenPerSecond,
            ["max_range"] = mm.MaxRange,
            ["session_ttl"] = mm.SessionTtl,
            ["player_ttl"] = mm.PlayerTtl,
        },
    };
}

static IResult Json(object payload, int status = 200) =>
    Results.Text(JsonSerializer.Serialize(payload), "application/json", statusCode: status);

// Bind the port first. If it fails, no matcher has been started, so none is left behind.
try
{
    app.Start();
}
catch (Exception ex)
{
    Console.Error.WriteLine($"Cannot start the web server on {host}:{port}: {ex.Message}");
    return 1;
}

if (!noMatcher)
{
    // Start the matcher as a separate OS process running this same program.
    var passthrough = args.Where(a => a != "--no-matcher").Concat(new[] { "--role", "matcher" }).ToList();
    var info = new ProcessStartInfo { UseShellExecute = false };
    if (Path.GetFileNameWithoutExtension(Environment.ProcessPath) == "dotnet")
    {
        // Run with "dotnet run" or "dotnet <dll>": relaunch through the dotnet host.
        info.FileName = Environment.ProcessPath!;
        info.ArgumentList.Add(Assembly.GetEntryAssembly()!.Location);
    }
    else
    {
        info.FileName = Environment.ProcessPath!;
    }
    foreach (var a in passthrough) info.ArgumentList.Add(a);
    matcher = Process.Start(info);
}

Console.WriteLine($"Redis matchmaking demo server listening on http://{host}:{port}");
Console.WriteLine($"Using Redis at {redisHost}:{redisPort}");
Console.WriteLine($"Matcher process: {(matcher is null ? "not started" : "pid " + matcher.Id)}");
app.WaitForShutdown();
return 0;

internal static class HtmlPage
{
    public const string Html = """
<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>Redis matchmaking demo</title>
<style>
body{font-family:system-ui,sans-serif;margin:1.5rem auto;max-width:1000px;padding:0 1rem;color:#222}
h1{font-size:1.4rem} h2{font-size:1.05rem;margin:.2rem 0}
.row{display:flex;gap:1rem;flex-wrap:wrap} .card{border:1px solid #ccc;border-radius:6px;padding:.8rem;flex:1;min-width:280px;margin-bottom:1rem}
table{border-collapse:collapse;width:100%;font-size:.9rem} td,th{text-align:left;padding:.2rem .4rem;border-bottom:1px solid #eee}
input,select,button{font:inherit;padding:.25rem .5rem} .muted{color:#666;font-size:.85rem} .ok{color:#080} .bad{color:#b00}
</style></head><body>
<h1>Redis matchmaking demo</h1>
<p id="status" class="muted"></p>
<div class="card"><h2>Add a player</h2>
<form id="join">
<input name="name" placeholder="Name (optional)">
<input name="skill" type="number" value="1500" style="width:6rem" title="Skill">
<select name="mode"></select>
<button>Join queue</button></form>
<form id="bots" style="margin-top:.5rem">Add <input name="count" type="number" value="6" style="width:4rem"> random players, skill
<input name="low" type="number" value="800" style="width:5rem"> to <input name="high" type="number" value="2400" style="width:5rem">
<select name="mode"></select> <button>Add</button></form></div>
<div class="row" id="queues"></div>
<div class="card"><h2>Sessions</h2><table id="sessions"></table></div>
<script>
const $ = s => document.querySelector(s);
let MODES = [];
function cell(tr, value){ const td = document.createElement('td'); td.textContent = value; tr.appendChild(td); return td; }
function btn(label, fn){ const b = document.createElement('button'); b.textContent = label; b.onclick = fn; return b; }
async function post(path, data){
  const r = await fetch(path, {method:'POST', headers:{'Content-Type':'application/x-www-form-urlencoded'}, body:new URLSearchParams(data)});
  return r.json();
}
for (const id of ['join','bots']) $('#'+id).onsubmit = async e => {
  e.preventDefault(); await post('/'+id, Object.fromEntries(new FormData(e.target))); refresh();
};
async function refresh(){
  const s = await (await fetch('/state')).json();
  const c = s.config;
  if (!MODES.length){
    MODES = Object.keys(s.queues);
    document.querySelectorAll('select[name=mode]').forEach(sel => MODES.forEach(m => sel.add(new Option(m, m))));
  }
  const st = $('#status'); st.textContent = '';
  const m = document.createElement('span');
  m.className = s.matcher ? 'ok' : 'bad';
  m.textContent = s.matcher ? 'Matcher running (' + s.matcher.sessions_formed + ' sessions formed)' : 'No matcher process is running';
  st.append(m, ' · team size ' + c.team_size + ' · range ' + c.base_range + ' + ' + c.widen_per_second + '/s, max ' + c.max_range +
    ' · session TTL ' + c.session_ttl + 's · player TTL ' + c.player_ttl + 's');
  const q = $('#queues'); q.textContent = '';
  for (const [mode, info] of Object.entries(s.queues)){
    const card = document.createElement('div'); card.className = 'card';
    const h = document.createElement('h2'); h.textContent = mode + ' queue (' + info.size + ' waiting)'; card.appendChild(h);
    const t = document.createElement('table');
    const head = t.insertRow(); ['Player','Skill','Waited (s)','Range ±',''].forEach(x => { const th = document.createElement('th'); th.textContent = x; head.appendChild(th); });
    for (const p of info.players){
      const tr = t.insertRow();
      cell(tr, p.name); cell(tr, p.skill); cell(tr, p.waited); cell(tr, Math.round(p.range));
      cell(tr, '').appendChild(btn('Leave', async () => { await post('/leave', {player_id:p.player_id, mode}); refresh(); }));
    }
    card.appendChild(t); q.appendChild(card);
  }
  const t = $('#sessions'); t.textContent = '';
  const head = t.insertRow(); ['Session','Mode','Players','Expires in',''].forEach(x => { const th = document.createElement('th'); th.textContent = x; head.appendChild(th); });
  for (const x of s.sessions){
    const tr = t.insertRow();
    cell(tr, x.session_id.slice(0,8)); cell(tr, x.mode); cell(tr, x.names.join(', ')); cell(tr, x.ttl + 's');
    cell(tr, '').appendChild(btn('End', async () => { await post('/end', {session_id:x.session_id}); refresh(); }));
  }
}
refresh(); setInterval(refresh, 1000);
</script></body></html>
""";
}
