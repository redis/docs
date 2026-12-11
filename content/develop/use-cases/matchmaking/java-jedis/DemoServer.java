import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.JsonParser;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import redis.clients.jedis.ConnectionPoolConfig;
import redis.clients.jedis.RedisClient;
import redis.clients.jedis.params.ScanParams;
import redis.clients.jedis.params.SetParams;
import redis.clients.jedis.resps.ScanResult;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.ThreadLocalRandom;

/**
 * Redis matchmaking demo server.
 *
 * <p>Run this class and visit http://localhost:8095 to add players, watch sessions
 * form, and let a player leave the queue. The server starts the matcher as a
 * separate process, so the web server never forms a session itself.</p>
 *
 * <pre>
 * java DemoServer                  # web server + matcher process
 * java DemoServer --no-matcher     # web server only
 * java DemoServer --role matcher   # matcher only (run several if you like)
 * </pre>
 */
public class DemoServer {

    private static final List<String> MODES = List.of("ranked", "casual");
    private static final String PREFIX = "mm-demo";
    private static final String HEARTBEAT_KEY = PREFIX + ":matcher-heartbeat";
    private static final String[] BOT_NAMES = {
        "Ash", "Birch", "Cedar", "Dune", "Ember", "Flint", "Gale", "Haze", "Iris", "Jade",
        "Kite", "Lark", "Moss", "Nova", "Onyx", "Pine", "Quill", "Reed", "Sage", "Thorn"};
    private static final Gson GSON = new GsonBuilder().serializeNulls().create();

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

        try {
            for (int i = 0; i < args.length; i++) {
                switch (args[i]) {
                    case "--role" -> role = args[++i];
                    case "--no-matcher" -> noMatcher = true;
                    case "--host" -> host = args[++i];
                    case "--port" -> port = Integer.parseInt(args[++i]);
                    case "--redis-host" -> redisHost = args[++i];
                    case "--redis-port" -> redisPort = Integer.parseInt(args[++i]);
                    case "--team-size" -> teamSize = Integer.parseInt(args[++i]);
                    case "--base-range" -> baseRange = Double.parseDouble(args[++i]);
                    case "--widen-per-second" -> widenPerSecond = Double.parseDouble(args[++i]);
                    case "--max-range" -> maxRange = Double.parseDouble(args[++i]);
                    case "--session-ttl" -> sessionTtl = Integer.parseInt(args[++i]);
                    case "--player-ttl" -> playerTtl = Integer.parseInt(args[++i]);
                    default -> throw new IllegalArgumentException("unknown argument: " + args[i]);
                }
            }
            if (!role.equals("web") && !role.equals("matcher")) {
                throw new IllegalArgumentException("--role must be web or matcher");
            }
        } catch (RuntimeException e) {
            System.err.println("Error: " + e.getMessage());
            System.exit(2);
        }

        ConnectionPoolConfig poolConfig = new ConnectionPoolConfig();
        poolConfig.setMaxTotal(32);
        poolConfig.setMaxIdle(16);
        poolConfig.setMinIdle(2);
        RedisClient client = RedisClient.builder()
                .hostAndPort(redisHost, redisPort)
                .poolConfig(poolConfig)
                .build();
        try {
            client.ping();
        } catch (Exception e) {
            System.err.printf("Cannot reach Redis at %s:%d: %s%n", redisHost, redisPort, e.getMessage());
            System.exit(1);
        }
        mm = new Matchmaker(client, PREFIX, teamSize, baseRange, widenPerSecond, maxRange,
                sessionTtl, playerTtl);

        if (role.equals("matcher")) {
            runMatcher();
            return;
        }

        Process matcher = null;
        if (!noMatcher) {
            List<String> command = new ArrayList<>();
            command.add(Path.of(System.getProperty("java.home"), "bin", "java").toString());
            command.add("-cp");
            command.add(System.getProperty("java.class.path"));
            command.add("DemoServer");
            for (String arg : args) {
                if (!arg.equals("--no-matcher")) {
                    command.add(arg);
                }
            }
            command.add("--role");
            command.add("matcher");
            matcher = new ProcessBuilder(command).inheritIO().start();
            final Process child = matcher;
            Runtime.getRuntime().addShutdownHook(new Thread(child::destroy));
        }

        HttpServer server = HttpServer.create(new InetSocketAddress(host, port), 0);
        server.createContext("/", DemoServer::handle);
        server.setExecutor(Executors.newFixedThreadPool(16));
        server.start();
        System.out.printf("Redis matchmaking demo server listening on http://%s:%d%n", host, port);
        System.out.printf("Using Redis at %s:%d%n", redisHost, redisPort);
        System.out.printf("Matcher process: %s%n", matcher != null ? "pid " + matcher.pid() : "not started");
    }

    // ---------------------------------------------------------------- matcher --

    /**
     * Poll every mode and form sessions until killed.
     *
     * <p>Several matchers can run at once: the Lua script claims each group
     * atomically, so no player lands in two sessions.</p>
     */
    private static void runMatcher() throws InterruptedException {
        String id = UUID.randomUUID().toString().substring(0, 8);
        long matched = 0;
        System.out.printf("Matcher %s started for modes %s%n", id, String.join(", ", MODES));
        while (true) {
            boolean formedAny = false;
            for (String mode : MODES) {
                Matchmaker.Match session;
                while ((session = mm.tryMatch(mode)) != null) {
                    formedAny = true;
                    matched++;
                    System.out.printf("Matcher %s: session %s (%s) players=%s%n",
                            id, session.sessionId().substring(0, 8), mode, session.players());
                }
            }
            Map<String, Object> beat = new LinkedHashMap<>();
            beat.put("id", id);
            beat.put("sessions_formed", matched);
            mm.redis().set(HEARTBEAT_KEY, GSON.toJson(beat), SetParams.setParams().ex(5));
            if (!formedAny) {
                Thread.sleep(250);
            }
        }
    }

    // -------------------------------------------------------------- web server --

    private static void handle(HttpExchange exchange) throws IOException {
        try {
            String path = exchange.getRequestURI().getPath();
            String method = exchange.getRequestMethod();
            if (method.equals("GET")) {
                if (path.equals("/") || path.equals("/index.html")) {
                    send(exchange, 200, "text/html; charset=utf-8", HTML_PAGE);
                } else if (path.equals("/state")) {
                    json(exchange, 200, state());
                } else {
                    exchange.sendResponseHeaders(404, -1);
                }
            } else if (method.equals("POST")) {
                post(exchange, path);
            } else {
                exchange.sendResponseHeaders(501, -1);
            }
        } catch (RuntimeException e) {
            json(exchange, 500, Map.of("error", String.valueOf(e.getMessage())));
        } finally {
            exchange.close();
        }
    }

    private static void post(HttpExchange exchange, String path) throws IOException {
        try {
            Map<String, String> form = parseForm(exchange.getRequestBody());
            switch (path) {
                case "/join" -> {
                    String playerId = shortId();
                    String name = truncate(form.getOrDefault("name", "").strip(), 30);
                    if (name.isEmpty()) {
                        name = "Player-" + playerId;
                    }
                    mm.join(playerId, required(form, "mode"), Double.parseDouble(required(form, "skill")),
                            name, null);
                    json(exchange, 200, Map.of("player_id", playerId));
                }
                case "/bots" -> {
                    int count = Math.min(Integer.parseInt(form.getOrDefault("count", "6")), 50);
                    double low = Double.parseDouble(form.getOrDefault("low", "800"));
                    double high = Double.parseDouble(form.getOrDefault("high", "2400"));
                    String mode = required(form, "mode");
                    ThreadLocalRandom random = ThreadLocalRandom.current();
                    for (int i = 0; i < count; i++) {
                        String playerId = shortId();
                        double skill = Math.rint(low + (high - low) * random.nextDouble());
                        mm.join(playerId, mode, skill,
                                BOT_NAMES[random.nextInt(BOT_NAMES.length)] + "-" + playerId.substring(0, 3),
                                null);
                    }
                    json(exchange, 200, Map.of("added", count));
                }
                case "/leave" -> json(exchange, 200,
                        Map.of("left", mm.leave(required(form, "player_id"), required(form, "mode"))));
                case "/end" -> json(exchange, 200,
                        Map.of("ended", mm.endSession(required(form, "session_id"))));
                default -> exchange.sendResponseHeaders(404, -1);
            }
        } catch (IllegalArgumentException e) {
            json(exchange, 400, Map.of("error", "bad request: " + e.getMessage()));
        }
    }

    private static Map<String, Object> state() {
        RedisClient r = mm.redis();
        double now = System.currentTimeMillis() / 1000.0;
        Map<String, Object> queues = new LinkedHashMap<>();
        for (String mode : MODES) {
            List<String> ids = r.zrange(mm.timeKey(mode), 0, 49);
            List<String> records = ids.isEmpty()
                    ? List.of() : r.hmget(mm.playersKey(mode), ids.toArray(new String[0]));
            List<Object> players = new ArrayList<>();
            for (int i = 0; i < ids.size(); i++) {
                Map<String, Object> f = records.get(i) == null
                        ? Map.of() : GSON.<Map<String, Object>>fromJson(records.get(i), Map.class);
                double joinedAt = f.get("joined_at") instanceof Number n ? n.doubleValue() : now;
                double waited = Math.max(0.0, now - joinedAt);
                Map<String, Object> player = new LinkedHashMap<>();
                player.put("player_id", ids.get(i));
                player.put("name", f.getOrDefault("name", ids.get(i)));
                player.put("skill", f.get("skill") instanceof Number n ? n.doubleValue() : 0.0);
                player.put("waited", Math.round(waited * 10) / 10.0);
                player.put("range", Math.min(mm.maxRange(), mm.baseRange() + mm.widenPerSecond() * waited));
                players.add(player);
            }
            Map<String, Object> info = new LinkedHashMap<>();
            info.put("size", mm.queueSize(mode));
            info.put("players", players);
            queues.put(mode, info);
        }

        List<Map<String, Object>> sessions = new ArrayList<>();
        String cursor = ScanParams.SCAN_POINTER_START;
        do {
            ScanResult<String> page = r.scan(cursor, new ScanParams().match(PREFIX + ":session:*").count(200));
            for (String key : page.getResult()) {
                String sid = key.substring(key.lastIndexOf(':') + 1);
                Matchmaker.Session session = mm.getSession(sid);
                if (session == null) {
                    continue;
                }
                Map<String, Object> entry = new LinkedHashMap<>();
                entry.put("session_id", session.sessionId());
                entry.put("mode", session.mode());
                entry.put("players", session.players());
                entry.put("names", session.names());
                entry.put("created_at", session.createdAt());
                entry.put("ttl", r.ttl(key));
                sessions.add(entry);
            }
            cursor = page.getCursor();
        } while (!cursor.equals(ScanParams.SCAN_POINTER_START));
        sessions.sort(Comparator.comparingDouble((Map<String, Object> s) -> (Double) s.get("created_at")).reversed());

        String beat = r.get(HEARTBEAT_KEY);
        Map<String, Object> config = new LinkedHashMap<>();
        config.put("team_size", mm.teamSize());
        config.put("base_range", mm.baseRange());
        config.put("widen_per_second", mm.widenPerSecond());
        config.put("max_range", mm.maxRange());
        config.put("session_ttl", mm.sessionTtl());
        config.put("player_ttl", mm.playerTtl());

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("queues", queues);
        out.put("sessions", sessions.subList(0, Math.min(30, sessions.size())));
        out.put("matcher", beat == null ? null : JsonParser.parseString(beat));
        out.put("config", config);
        return out;
    }

    private static String shortId() {
        return UUID.randomUUID().toString().replace("-", "").substring(0, 8);
    }

    private static String required(Map<String, String> form, String key) {
        String value = form.get(key);
        if (value == null) {
            throw new IllegalArgumentException("missing " + key);
        }
        return value;
    }

    private static String truncate(String value, int maxCodePoints) {
        return value.codePointCount(0, value.length()) <= maxCodePoints
                ? value : value.substring(0, value.offsetByCodePoints(0, maxCodePoints));
    }

    /** Parse a form-encoded body. Like the Python server, drop blank values and keep the first of a repeated key. */
    private static Map<String, String> parseForm(InputStream body) throws IOException {
        Map<String, String> form = new LinkedHashMap<>();
        String text = new String(body.readAllBytes(), StandardCharsets.UTF_8);
        for (String pair : text.split("&")) {
            if (pair.isEmpty()) {
                continue;
            }
            int eq = pair.indexOf('=');
            String key = URLDecoder.decode(eq < 0 ? pair : pair.substring(0, eq), StandardCharsets.UTF_8);
            String value = eq < 0 ? "" : URLDecoder.decode(pair.substring(eq + 1), StandardCharsets.UTF_8);
            if (!value.isBlank()) {
                form.putIfAbsent(key, value);
            }
        }
        return form;
    }

    private static void json(HttpExchange exchange, int status, Object payload) throws IOException {
        send(exchange, status, "application/json", GSON.toJson(payload));
    }

    private static void send(HttpExchange exchange, int status, String contentType, String text)
            throws IOException {
        byte[] body = text.getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().set("Content-Type", contentType);
        exchange.sendResponseHeaders(status, body.length);
        try (OutputStream out = exchange.getResponseBody()) {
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
