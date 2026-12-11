import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import io.lettuce.core.KeyScanCursor;
import io.lettuce.core.KeyValue;
import io.lettuce.core.RedisClient;
import io.lettuce.core.RedisURI;
import io.lettuce.core.ScanArgs;
import io.lettuce.core.ScanCursor;
import io.lettuce.core.SetArgs;
import io.lettuce.core.api.sync.RedisCommands;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.ThreadLocalRandom;

/**
 * Redis matchmaking demo server.
 *
 * Run this class and visit http://localhost:8095 to add players, watch sessions
 * form, and let a player leave the queue. The server starts the matcher as a
 * separate process, so the web server never forms a session itself.
 *
 *   java -cp "build:lib/*" DemoServer                  # web server + matcher process
 *   java -cp "build:lib/*" DemoServer --no-matcher     # web server only
 *   java -cp "build:lib/*" DemoServer --role matcher   # matcher only (run several if you like)
 */
public class DemoServer {

    private static final List<String> MODES = List.of("ranked", "casual");
    private static final String PREFIX = "mm-demo";
    private static final String[] BOT_NAMES = {"Ash", "Birch", "Cedar", "Dune", "Ember", "Flint",
        "Gale", "Haze", "Iris", "Jade", "Kite", "Lark", "Moss", "Nova", "Onyx", "Pine", "Quill",
        "Reed", "Sage", "Thorn"};

    private static final String HEARTBEAT_KEY = PREFIX + ":matcher-heartbeat";

    private static Matchmaker mm;

    public static void main(String[] args) throws Exception {
        String role = "web";
        boolean noMatcher = false;
        String host = "127.0.0.1";
        int port = 8095;
        String redisHost = "localhost";
        int redisPort = 6379;
        int teamSize = 2;
        double baseRange = 100.0;
        double widenPerSecond = 10.0;
        double maxRange = 1000.0;
        int sessionTtl = 600;
        int playerTtl = 300;

        List<String> passthrough = new ArrayList<>();
        for (int i = 0; i < args.length; i++) {
            if (!args[i].equals("--no-matcher")) {
                passthrough.add(args[i]);
            }
            switch (args[i]) {
                case "--role":              role = args[++i]; passthrough.add(args[i]); break;
                case "--no-matcher":        noMatcher = true; break;
                case "--host":              host = args[++i]; passthrough.add(args[i]); break;
                case "--port":              port = Integer.parseInt(args[++i]); passthrough.add(args[i]); break;
                case "--redis-host":        redisHost = args[++i]; passthrough.add(args[i]); break;
                case "--redis-port":        redisPort = Integer.parseInt(args[++i]); passthrough.add(args[i]); break;
                case "--team-size":         teamSize = Integer.parseInt(args[++i]); passthrough.add(args[i]); break;
                case "--base-range":        baseRange = Double.parseDouble(args[++i]); passthrough.add(args[i]); break;
                case "--widen-per-second":  widenPerSecond = Double.parseDouble(args[++i]); passthrough.add(args[i]); break;
                case "--max-range":         maxRange = Double.parseDouble(args[++i]); passthrough.add(args[i]); break;
                case "--session-ttl":       sessionTtl = Integer.parseInt(args[++i]); passthrough.add(args[i]); break;
                case "--player-ttl":        playerTtl = Integer.parseInt(args[++i]); passthrough.add(args[i]); break;
                default: break;
            }
        }
        if (!role.equals("web") && !role.equals("matcher")) {
            System.err.println("--role must be 'web' or 'matcher'");
            System.exit(2);
        }

        try {
            RedisClient client = RedisClient.create(RedisURI.Builder.redis(redisHost, redisPort).build());
            mm = new Matchmaker(client, PREFIX, teamSize, baseRange, widenPerSecond, maxRange,
                    sessionTtl, playerTtl);
            mm.redis().ping();
        } catch (IllegalArgumentException e) {
            System.out.printf("Invalid option: %s%n", e.getMessage());
            System.exit(2);
            return;
        } catch (Exception e) {
            System.out.printf("Cannot reach Redis at %s:%d: %s%n", redisHost, redisPort, e.getMessage());
            System.exit(1);
            return;
        }

        if (role.equals("matcher")) {
            runMatcher();
            return;
        }

        // Bind the port before starting the matcher, so a bind failure leaves no child process behind.
        HttpServer server;
        try {
            server = HttpServer.create(new InetSocketAddress(host, port), 0);
        } catch (IOException e) {
            System.out.printf("Cannot listen on %s:%d: %s%n", host, port, e.getMessage());
            System.exit(1);
            return;
        }
        server.setExecutor(Executors.newFixedThreadPool(16));
        server.createContext("/", DemoServer::handle);

        Process matcher = null;
        if (!noMatcher) {
            String java = ProcessHandle.current().info().command()
                    .orElse(System.getProperty("java.home") + "/bin/java");
            List<String> command = new ArrayList<>(List.of(java, "-cp",
                    System.getProperty("java.class.path"), "DemoServer"));
            command.addAll(passthrough);
            command.add("--role");
            command.add("matcher");
            matcher = new ProcessBuilder(command).inheritIO().start();
        }
        final Process matcherProcess = matcher;
        Runtime.getRuntime().addShutdownHook(new Thread(() -> {
            System.out.println("\nShutting down...");
            if (matcherProcess != null) {
                matcherProcess.destroy();
            }
        }));
        server.start();
        System.out.printf("Redis matchmaking demo server listening on http://%s:%d%n", host, port);
        System.out.printf("Using Redis at %s:%d%n", redisHost, redisPort);
        System.out.printf("Matcher process: %s%n",
                matcher != null ? "pid " + matcher.pid() : "not started");
    }

    // ---------------------------------------------------------------- matcher --

    /**
     * Polls every mode and forms sessions until killed.
     *
     * Several matchers can run at once: the Lua script claims each group
     * atomically, so no player lands in two sessions.
     */
    private static void runMatcher() throws InterruptedException {
        String pid = UUID.randomUUID().toString().substring(0, 8);
        int matched = 0;
        System.out.printf("Matcher %s started for modes %s%n", pid, String.join(", ", MODES));
        System.out.flush();
        while (true) {
            boolean formedAny = false;
            for (String mode : MODES) {
                while (true) {
                    Matchmaker.Match session = mm.tryMatch(mode);
                    if (session == null) {
                        break;
                    }
                    formedAny = true;
                    matched++;
                    System.out.printf("Matcher %s: session %s (%s) players=%s%n", pid,
                            session.sessionId().substring(0, 8), mode, session.players());
                    System.out.flush();
                }
            }
            Map<String, Object> beat = new LinkedHashMap<>();
            beat.put("id", pid);
            beat.put("sessions_formed", matched);
            mm.redis().set(HEARTBEAT_KEY, Matchmaker.Json.stringify(beat), SetArgs.Builder.ex(5));
            if (!formedAny) {
                Thread.sleep(250);
            }
        }
    }

    // -------------------------------------------------------------- web server --

    private static void handle(HttpExchange ex) throws IOException {
        try {
            String path = ex.getRequestURI().getPath();
            String method = ex.getRequestMethod();
            if (method.equals("GET") && (path.equals("/") || path.equals("/index.html"))) {
                send(ex, 200, "text/html; charset=utf-8", HTML_PAGE);
            } else if (method.equals("GET") && path.equals("/state")) {
                json(ex, 200, state());
            } else if (method.equals("POST")) {
                post(ex, path);
            } else {
                ex.sendResponseHeaders(404, -1);
            }
        } catch (RuntimeException e) {
            json(ex, 500, Map.of("error", String.valueOf(e.getMessage())));
        } finally {
            ex.close();
        }
    }

    private static void post(HttpExchange ex, String path) throws IOException {
        try {
            Map<String, String> form = parseForm(ex.getRequestBody());
            switch (path) {
                case "/join": {
                    String playerId = UUID.randomUUID().toString().replace("-", "").substring(0, 8);
                    String name = form.getOrDefault("name", "").strip();
                    // Cut by code points so a surrogate pair is never split.
                    if (name.codePointCount(0, name.length()) > 30) {
                        name = name.substring(0, name.offsetByCodePoints(0, 30));
                    }
                    if (name.isEmpty()) {
                        name = "Player-" + playerId;
                    }
                    mm.join(playerId, required(form, "mode"), Double.parseDouble(required(form, "skill")),
                            name);
                    json(ex, 200, Map.of("player_id", playerId));
                    break;
                }
                case "/bots": {
                    int count = Math.min(Integer.parseInt(form.getOrDefault("count", "6")), 50);
                    double low = Double.parseDouble(form.getOrDefault("low", "800"));
                    double high = Double.parseDouble(form.getOrDefault("high", "2400"));
                    String mode = required(form, "mode");
                    ThreadLocalRandom random = ThreadLocalRandom.current();
                    for (int i = 0; i < count; i++) {
                        String pid = UUID.randomUUID().toString().replace("-", "").substring(0, 8);
                        double skill = Math.rint(low + (high - low) * random.nextDouble());
                        mm.join(pid, mode, skill,
                                BOT_NAMES[random.nextInt(BOT_NAMES.length)] + "-" + pid.substring(0, 3));
                    }
                    json(ex, 200, Map.of("added", count));
                    break;
                }
                case "/leave":
                    json(ex, 200, Map.of("left",
                            mm.leave(required(form, "player_id"), required(form, "mode"))));
                    break;
                case "/end":
                    json(ex, 200, Map.of("ended", mm.endSession(required(form, "session_id"))));
                    break;
                default:
                    ex.sendResponseHeaders(404, -1);
            }
        } catch (NoSuchElementException | IllegalArgumentException e) {
            json(ex, 400, Map.of("error", "bad request: " + e.getMessage()));
        }
    }

    private static String required(Map<String, String> form, String key) {
        String value = form.get(key);
        if (value == null) {
            throw new NoSuchElementException("missing field '" + key + "'");
        }
        return value;
    }

    private static Map<String, String> parseForm(InputStream in) throws IOException {
        String body = new String(in.readAllBytes(), StandardCharsets.UTF_8);
        Map<String, String> form = new LinkedHashMap<>();
        for (String pair : body.split("&")) {
            if (pair.isEmpty()) {
                continue;
            }
            int eq = pair.indexOf('=');
            String key = URLDecoder.decode(eq < 0 ? pair : pair.substring(0, eq), StandardCharsets.UTF_8);
            String value = eq < 0 ? "" : URLDecoder.decode(pair.substring(eq + 1), StandardCharsets.UTF_8);
            // Like Python's parse_qs, drop blank values: a blank optional field
            // falls back to its default and a blank required field is missing.
            // The first value of a repeated field wins.
            if (!value.isBlank()) {
                form.putIfAbsent(key, value);
            }
        }
        return form;
    }

    private static Map<String, Object> state() {
        RedisCommands<String, String> r = mm.redis();
        double now = System.currentTimeMillis() / 1000.0;
        Map<String, Object> queues = new LinkedHashMap<>();
        for (String mode : MODES) {
            List<String> ids = r.zrange(mm.timeKey(mode), 0, 49);
            List<KeyValue<String, String>> records = ids.isEmpty()
                    ? List.of() : r.hmget(mm.playersKey(mode), ids.toArray(new String[0]));
            List<Object> players = new ArrayList<>();
            for (int i = 0; i < ids.size(); i++) {
                KeyValue<String, String> record = records.get(i);
                Map<?, ?> f = record.hasValue() ? (Map<?, ?>) Matchmaker.Json.parse(record.getValue()) : Map.of();
                double joinedAt = f.get("joined_at") instanceof Number n ? n.doubleValue() : now;
                double waited = Math.max(0.0, now - joinedAt);
                Map<String, Object> p = new LinkedHashMap<>();
                p.put("player_id", ids.get(i));
                p.put("name", f.get("name") != null ? f.get("name") : ids.get(i));
                p.put("skill", f.get("skill") instanceof Number n ? n.doubleValue() : 0.0);
                p.put("waited", Math.round(waited * 10) / 10.0);
                p.put("range", Math.min(mm.maxRange, mm.baseRange + mm.widenPerSecond * waited));
                players.add(p);
            }
            Map<String, Object> q = new LinkedHashMap<>();
            q.put("size", mm.queueSize(mode));
            q.put("players", players);
            queues.put(mode, q);
        }

        List<Map<String, Object>> sessions = new ArrayList<>();
        ScanCursor cursor = ScanCursor.INITIAL;
        do {
            KeyScanCursor<String> page = r.scan(cursor, ScanArgs.Builder.matches(PREFIX + ":session:*").limit(200));
            for (String key : page.getKeys()) {
                String sid = key.substring(key.lastIndexOf(':') + 1);
                Matchmaker.Session session = mm.getSession(sid);
                if (session == null) {
                    continue;
                }
                Map<String, Object> s = new LinkedHashMap<>();
                s.put("session_id", session.sessionId());
                s.put("mode", session.mode());
                s.put("players", session.players());
                s.put("names", session.names());
                s.put("created_at", session.createdAt());
                s.put("ttl", r.ttl(key));
                sessions.add(s);
            }
            cursor = page;
        } while (!cursor.isFinished());
        sessions.sort(Comparator.comparingDouble((Map<String, Object> s) -> (Double) s.get("created_at")).reversed());

        String beat = r.get(HEARTBEAT_KEY);
        Map<String, Object> config = new LinkedHashMap<>();
        config.put("team_size", mm.teamSize);
        config.put("base_range", mm.baseRange);
        config.put("widen_per_second", mm.widenPerSecond);
        config.put("max_range", mm.maxRange);
        config.put("session_ttl", mm.sessionTtl);
        config.put("player_ttl", mm.playerTtl);

        Map<String, Object> state = new LinkedHashMap<>();
        state.put("queues", queues);
        state.put("sessions", sessions.subList(0, Math.min(30, sessions.size())));
        state.put("matcher", beat != null ? Matchmaker.Json.parse(beat) : null);
        state.put("config", config);
        return state;
    }

    private static void json(HttpExchange ex, int status, Object payload) throws IOException {
        send(ex, status, "application/json", Matchmaker.Json.stringify(payload));
    }

    private static void send(HttpExchange ex, int status, String contentType, String text) throws IOException {
        byte[] body = text.getBytes(StandardCharsets.UTF_8);
        ex.getResponseHeaders().set("Content-Type", contentType);
        ex.sendResponseHeaders(status, body.length);
        try (OutputStream out = ex.getResponseBody()) {
            out.write(body);
        }
    }

    private static final String HTML_PAGE = """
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
