//! Redis matchmaking demo server.
//!
//! Run this binary and visit http://localhost:8095 to add players, watch sessions
//! form, and let a player leave the queue. The server starts the matcher as a
//! separate process, so the web server never forms a session itself.
//!
//!     cargo run --release                          # web server + matcher process
//!     cargo run --release -- --no-matcher          # web server only
//!     cargo run --release -- --role matcher        # matcher only (run several if you like)

mod matchmaking;

use std::collections::HashMap;
use std::env;
use std::process::{Child, Command};
use std::time::Duration;

use axum::{
    extract::State,
    http::StatusCode,
    response::{Html, IntoResponse, Response},
    routing::{get, post},
    body::Bytes,
    Json, Router,
};
use rand::Rng;
use redis::aio::{ConnectionManager, ConnectionManagerConfig};
use redis::{AsyncCommands, Client};
use serde_json::{json, Value};

use matchmaking::{Matchmaker, MatchmakerOptions, Session};

const MODES: [&str; 2] = ["ranked", "casual"];
const PREFIX: &str = "mm-demo";
const BOT_NAMES: [&str; 20] = [
    "Ash", "Birch", "Cedar", "Dune", "Ember", "Flint", "Gale", "Haze", "Iris", "Jade", "Kite", "Lark",
    "Moss", "Nova", "Onyx", "Pine", "Quill", "Reed", "Sage", "Thorn",
];

fn heartbeat_key() -> String {
    format!("{}:matcher-heartbeat", PREFIX)
}

fn unix_now() -> f64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs_f64())
        .unwrap_or(0.0)
}

fn short_id() -> String {
    let n: u32 = rand::thread_rng().gen();
    format!("{:08x}", n)
}

/// Return the value after the last occurrence of `flag`, if any.
fn parse_arg(args: &[String], flag: &str) -> Option<String> {
    args.iter().rposition(|a| a == flag).and_then(|i| args.get(i + 1).cloned())
}

fn parse_or<T: std::str::FromStr>(args: &[String], flag: &str, default: T) -> T {
    match parse_arg(args, flag) {
        None => default,
        Some(v) => v.parse().unwrap_or_else(|_| {
            eprintln!("Invalid value for {}: {}", flag, v);
            std::process::exit(2);
        }),
    }
}

// ---------------------------------------------------------------- matcher --

/// Poll every mode and form sessions until killed.
///
/// Several matchers can run at once: the Lua script claims each group
/// atomically, so no player lands in two sessions.
async fn run_matcher(mm: Matchmaker) {
    let pid = short_id();
    let mut matched: u64 = 0;
    println!("Matcher {} started for modes {}", pid, MODES.join(", "));
    let mut conn = mm.connection();
    loop {
        let mut formed_any = false;
        for mode in MODES {
            loop {
                match mm.try_match(mode, None).await {
                    Ok(Some(session)) => {
                        formed_any = true;
                        matched += 1;
                        println!(
                            "Matcher {}: session {} ({}) players={:?}",
                            pid,
                            &session.session_id[..8],
                            mode,
                            session.players
                        );
                    }
                    Ok(None) => break,
                    Err(e) => {
                        eprintln!("Matcher {}: {}", pid, e);
                        tokio::time::sleep(Duration::from_secs(1)).await;
                        break;
                    }
                }
            }
        }
        let beat = json!({"id": pid, "sessions_formed": matched}).to_string();
        let result: redis::RedisResult<()> = redis::cmd("SET")
            .arg(heartbeat_key())
            .arg(beat)
            .arg("EX")
            .arg(5)
            .query_async(&mut conn)
            .await;
        if let Err(e) = result {
            eprintln!("Matcher {}: heartbeat failed: {}", pid, e);
        }
        if !formed_any {
            tokio::time::sleep(Duration::from_millis(250)).await;
        }
    }
}

// -------------------------------------------------------------- web server --

#[derive(Clone)]
struct AppState {
    mm: Matchmaker,
}

/// Parse a form-encoded body like Python's `parse_qs`: the first value of a
/// repeated field wins, and an empty value counts as missing. The optional
/// fields also treat a whitespace-only value as missing.
fn parse_form(body: &[u8]) -> HashMap<String, String> {
    let mut form = HashMap::new();
    for (k, v) in form_urlencoded::parse(body) {
        if v.is_empty() {
            continue;
        }
        form.entry(k.into_owned()).or_insert_with(|| v.into_owned());
    }
    for key in ["name", "count", "low", "high"] {
        if form.get(key).map_or(false, |v| v.trim().is_empty()) {
            form.remove(key);
        }
    }
    form
}

fn bad_request(msg: impl std::fmt::Display) -> Response {
    (
        StatusCode::BAD_REQUEST,
        Json(json!({"error": format!("bad request: {}", msg)})),
    )
        .into_response()
}

fn server_error(msg: impl std::fmt::Display) -> Response {
    (
        StatusCode::INTERNAL_SERVER_ERROR,
        Json(json!({"error": msg.to_string()})),
    )
        .into_response()
}

fn required<'a>(form: &'a HashMap<String, String>, key: &str) -> Result<&'a str, Response> {
    form.get(key)
        .map(|s| s.as_str())
        .ok_or_else(|| bad_request(format!("missing field '{}'", key)))
}

fn number(form: &HashMap<String, String>, key: &str, default: Option<f64>) -> Result<f64, Response> {
    match form.get(key) {
        Some(v) => v.trim().parse().map_err(|_| bad_request(format!("invalid number for '{}'", key))),
        None => default.ok_or_else(|| bad_request(format!("missing field '{}'", key))),
    }
}

async fn index() -> Html<&'static str> {
    Html(HTML_PAGE)
}

async fn join(State(st): State<AppState>, body: Bytes) -> Response {
    let form = parse_form(&body);
    let run = async {
        let mode = required(&form, "mode")?;
        let skill = number(&form, "skill", None)?;
        let player_id = short_id();
        let name: String = form.get("name").map(|s| s.trim().chars().take(30).collect()).unwrap_or_default();
        let name = if name.is_empty() { format!("Player-{}", player_id) } else { name };
        match st.mm.join(&player_id, mode, skill, Some(&name), None).await {
            Ok(()) => Ok(Json(json!({"player_id": player_id})).into_response()),
            Err(matchmaking::MatchmakerError::Invalid(m)) => Err(bad_request(m)),
            Err(e) => Err(server_error(e)),
        }
    };
    run.await.unwrap_or_else(|r: Response| r)
}

async fn bots(State(st): State<AppState>, body: Bytes) -> Response {
    let form = parse_form(&body);
    let run = async {
        let mode = required(&form, "mode")?;
        let count = match form.get("count") {
            Some(v) => v.trim().parse::<i64>().map_err(|_| bad_request("invalid integer for 'count'"))?,
            None => 6,
        }
        .min(50);
        let (mut low, mut high) = (number(&form, "low", Some(800.0))?, number(&form, "high", Some(2400.0))?);
        if !low.is_finite() || !high.is_finite() || !(high - low).abs().is_finite() {
            return Err(bad_request("'low' and 'high' must be finite numbers"));
        }
        if low > high {
            std::mem::swap(&mut low, &mut high);
        }
        for _ in 0..count.max(0) {
            let pid = short_id();
            let skill = low + (high - low) * rand::thread_rng().gen::<f64>();
            let bot = BOT_NAMES[rand::thread_rng().gen_range(0..BOT_NAMES.len())];
            let name = format!("{}-{}", bot, &pid[..3]);
            match st.mm.join(&pid, mode, skill.round(), Some(&name), None).await {
                Ok(()) => {}
                Err(matchmaking::MatchmakerError::Invalid(m)) => return Err(bad_request(m)),
                Err(e) => return Err(server_error(e)),
            }
        }
        Ok(Json(json!({"added": count})).into_response())
    };
    run.await.unwrap_or_else(|r: Response| r)
}

async fn leave(State(st): State<AppState>, body: Bytes) -> Response {
    let form = parse_form(&body);
    let run = async {
        let player_id = required(&form, "player_id")?;
        let mode = required(&form, "mode")?;
        match st.mm.leave(player_id, mode).await {
            Ok(left) => Ok(Json(json!({"left": left})).into_response()),
            Err(e) => Err(server_error(e)),
        }
    };
    run.await.unwrap_or_else(|r: Response| r)
}

async fn end(State(st): State<AppState>, body: Bytes) -> Response {
    let form = parse_form(&body);
    let run = async {
        let session_id = required(&form, "session_id")?;
        match st.mm.end_session(session_id).await {
            Ok(ended) => Ok(Json(json!({"ended": ended})).into_response()),
            Err(e) => Err(server_error(e)),
        }
    };
    run.await.unwrap_or_else(|r: Response| r)
}

async fn state(State(st): State<AppState>) -> Response {
    match build_state(&st.mm).await {
        Ok(v) => Json(v).into_response(),
        Err(e) => server_error(e),
    }
}

async fn build_state(mm: &Matchmaker) -> Result<Value, Box<dyn std::error::Error>> {
    let mut conn = mm.connection();
    let opts = mm.options();
    let now = unix_now();

    let mut queues = serde_json::Map::new();
    for mode in MODES {
        let ids: Vec<String> = conn.zrange(mm.time_key(mode), 0, 49).await?;
        let records: Vec<Option<String>> = if ids.is_empty() {
            Vec::new()
        } else {
            redis::cmd("HMGET").arg(mm.players_key(mode)).arg(&ids).query_async(&mut conn).await?
        };
        let mut players = Vec::new();
        for (pid, record) in ids.iter().zip(records.iter()) {
            let f: Value = record.as_deref().and_then(|r| serde_json::from_str(r).ok()).unwrap_or(json!({}));
            let joined = f.get("joined_at").and_then(Value::as_f64).unwrap_or(now);
            let waited = (now - joined).max(0.0);
            players.push(json!({
                "player_id": pid,
                "name": f.get("name").and_then(Value::as_str).unwrap_or(pid),
                "skill": f.get("skill").and_then(Value::as_f64).unwrap_or(0.0),
                "waited": (waited * 10.0).round() / 10.0,
                "range": opts.max_range.min(opts.base_range + opts.widen_per_second * waited),
            }));
        }
        queues.insert(mode.to_string(), json!({"size": mm.queue_size(mode).await?, "players": players}));
    }

    let mut sessions: Vec<(Session, i64)> = Vec::new();
    let pattern = format!("{}:session:*", PREFIX);
    let mut cursor: u64 = 0;
    loop {
        let (next, keys): (u64, Vec<String>) = redis::cmd("SCAN")
            .arg(cursor)
            .arg("MATCH")
            .arg(&pattern)
            .arg("COUNT")
            .arg(200)
            .query_async(&mut conn)
            .await?;
        for key in keys {
            let sid = key.rsplit(':').next().unwrap_or("").to_string();
            if let Some(session) = mm.get_session(&sid).await? {
                let ttl: i64 = conn.ttl(&key).await?;
                sessions.push((session, ttl));
            }
        }
        cursor = next;
        if cursor == 0 {
            break;
        }
    }
    sessions.sort_by(|a, b| b.0.created_at.partial_cmp(&a.0.created_at).unwrap_or(std::cmp::Ordering::Equal));
    let sessions: Vec<Value> = sessions
        .into_iter()
        .take(30)
        .map(|(s, ttl)| {
            let mut v = serde_json::to_value(&s).unwrap_or(json!({}));
            v["ttl"] = json!(ttl);
            v
        })
        .collect();

    let beat: Option<String> = conn.get(heartbeat_key()).await?;
    let matcher: Value = beat.and_then(|b| serde_json::from_str(&b).ok()).unwrap_or(Value::Null);
    Ok(json!({
        "queues": queues,
        "sessions": sessions,
        "matcher": matcher,
        "config": {
            "team_size": opts.team_size, "base_range": opts.base_range,
            "widen_per_second": opts.widen_per_second, "max_range": opts.max_range,
            "session_ttl": opts.session_ttl, "player_ttl": opts.player_ttl,
        },
    }))
}

const HTML_PAGE: &str = r##"<!DOCTYPE html>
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
"##;

fn build_options(args: &[String]) -> MatchmakerOptions {
    MatchmakerOptions {
        prefix: PREFIX.to_string(),
        team_size: parse_or(args, "--team-size", 2),
        base_range: parse_or(args, "--base-range", 100.0),
        widen_per_second: parse_or(args, "--widen-per-second", 10.0),
        max_range: parse_or(args, "--max-range", 1000.0),
        session_ttl: parse_or(args, "--session-ttl", 600),
        player_ttl: parse_or(args, "--player-ttl", 300),
    }
}

async fn wait_for_shutdown() {
    #[cfg(unix)]
    {
        use tokio::signal::unix::{signal, SignalKind};
        if let Ok(mut term) = signal(SignalKind::terminate()) {
            tokio::select! {
                _ = tokio::signal::ctrl_c() => {}
                _ = term.recv() => {}
            }
            return;
        }
    }
    let _ = tokio::signal::ctrl_c().await;
}

#[tokio::main]
async fn main() {
    let args: Vec<String> = env::args().skip(1).collect();
    let role = parse_arg(&args, "--role").unwrap_or_else(|| "web".to_string());
    if role != "web" && role != "matcher" {
        eprintln!("--role must be 'web' or 'matcher'");
        std::process::exit(2);
    }
    let no_matcher = args.iter().any(|a| a == "--no-matcher");
    let host = parse_arg(&args, "--host").unwrap_or_else(|| "127.0.0.1".to_string());
    let port: u16 = parse_or(&args, "--port", 8095);
    let redis_host = parse_arg(&args, "--redis-host").unwrap_or_else(|| "localhost".to_string());
    let redis_port: u16 = parse_or(&args, "--redis-port", 6379);

    let client = Client::open(format!("redis://{}:{}/0", redis_host, redis_port)).unwrap_or_else(|e| {
        eprintln!("Invalid Redis address {}:{}: {}", redis_host, redis_port, e);
        std::process::exit(1);
    });
    // The default response timeout in redis-rs 1.x is 500 ms. The claim script can
    // take longer on a large queue, and Redis can still apply a command after the
    // client gives up on it, so allow 5 seconds for a reply.
    let config = ConnectionManagerConfig::new()
        .set_response_timeout(Some(Duration::from_secs(5)))
        .set_connection_timeout(Some(Duration::from_secs(5)));
    let conn = ConnectionManager::new_with_config(client, config)
        .await
        .unwrap_or_else(|e| {
            eprintln!("Cannot reach Redis at {}:{}: {}", redis_host, redis_port, e);
            std::process::exit(1);
        });
    let mm = Matchmaker::new(conn, build_options(&args)).unwrap_or_else(|e| {
        eprintln!("{}", e);
        std::process::exit(2);
    });

    if role == "matcher" {
        tokio::select! {
            _ = run_matcher(mm) => {}
            _ = wait_for_shutdown() => {}
        }
        return;
    }

    let app = Router::new()
        .route("/", get(index))
        .route("/index.html", get(index))
        .route("/state", get(state))
        .route("/join", post(join))
        .route("/bots", post(bots))
        .route("/leave", post(leave))
        .route("/end", post(end))
        .with_state(AppState { mm });

    // Bind before starting the matcher, so a bind failure leaves no child behind.
    let addr = format!("{}:{}", host, port);
    let listener = match tokio::net::TcpListener::bind(&addr).await {
        Ok(l) => l,
        Err(e) => {
            eprintln!("Cannot listen on {}: {}", addr, e);
            std::process::exit(1);
        }
    };
    let mut matcher: Option<Child> = None;
    if !no_matcher {
        let mut passthrough: Vec<String> = args.iter().filter(|a| *a != "--no-matcher").cloned().collect();
        passthrough.extend(["--role".to_string(), "matcher".to_string()]);
        match env::current_exe().and_then(|exe| Command::new(exe).args(&passthrough).spawn()) {
            Ok(child) => matcher = Some(child),
            Err(e) => {
                eprintln!("Cannot start the matcher process: {}", e);
                std::process::exit(1);
            }
        }
    }
    println!("Redis matchmaking demo server listening on http://{}", addr);
    println!("Using Redis at {}:{}", redis_host, redis_port);
    match &matcher {
        Some(child) => println!("Matcher process: pid {}", child.id()),
        None => println!("Matcher process: not started"),
    }
    let _ = axum::serve(listener, app).with_graceful_shutdown(wait_for_shutdown()).await;
    println!("\nShutting down...");
    if let Some(mut child) = matcher {
        let _ = child.kill();
        let _ = child.wait();
    }
}
