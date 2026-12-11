#!/usr/bin/env node
/**
 * Redis matchmaking demo server.
 *
 * Run this file and visit http://localhost:8095 to add players, watch sessions
 * form, and let a player leave the queue. The server starts the matcher as a
 * separate process, so the web server never forms a session itself.
 *
 *     node demoServer.js                  # web server + matcher process
 *     node demoServer.js --no-matcher     # web server only
 *     node demoServer.js --role matcher   # matcher only (run several if you like)
 */

"use strict";

const crypto = require("crypto");
const http = require("http");
const { spawn } = require("child_process");
const { createClient } = require("redis");
const { Matchmaker } = require("./matchmaking");

const MODES = ["ranked", "casual"];
const PREFIX = "mm-demo";
const BOT_NAMES = ["Ash", "Birch", "Cedar", "Dune", "Ember", "Flint", "Gale", "Haze", "Iris", "Jade",
  "Kite", "Lark", "Moss", "Nova", "Onyx", "Pine", "Quill", "Reed", "Sage", "Thorn"];

const heartbeatKey = () => `${PREFIX}:matcher-heartbeat`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const text = (value) => (Buffer.isBuffer(value) ? value.toString() : String(value));
const shortId = () => crypto.randomUUID().replace(/-/g, "").slice(0, 8);

// ----------------------------------------------------------------- args --

function parseArgs(argv) {
  const args = {
    role: "web", noMatcher: false, host: "127.0.0.1", port: 8095,
    redisHost: "localhost", redisPort: 6379, teamSize: 2, baseRange: 100,
    widenPerSecond: 10, maxRange: 1000, sessionTtl: 600, playerTtl: 300,
  };
  const numeric = {
    "--port": "port", "--redis-port": "redisPort", "--team-size": "teamSize",
    "--base-range": "baseRange", "--widen-per-second": "widenPerSecond",
    "--max-range": "maxRange", "--session-ttl": "sessionTtl", "--player-ttl": "playerTtl",
  };
  const strings = { "--host": "host", "--redis-host": "redisHost" };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (flag === "--no-matcher") {
      args.noMatcher = true;
    } else if (flag === "--role") {
      args.role = argv[++i];
      if (!["web", "matcher"].includes(args.role)) {
        console.error("--role must be 'web' or 'matcher'");
        process.exit(2);
      }
    } else if (flag in strings) {
      args[strings[flag]] = argv[++i];
    } else if (flag in numeric) {
      const value = Number(argv[++i]);
      if (Number.isNaN(value)) {
        console.error(`${flag} must be a number`);
        process.exit(2);
      }
      args[numeric[flag]] = value;
    } else {
      console.error(`Unknown option: ${flag}`);
      process.exit(2);
    }
  }
  return args;
}

function buildMatchmaker(client, args) {
  return new Matchmaker(client, {
    prefix: PREFIX,
    teamSize: args.teamSize,
    baseRange: args.baseRange,
    widenPerSecond: args.widenPerSecond,
    maxRange: args.maxRange,
    sessionTtl: args.sessionTtl,
    playerTtl: args.playerTtl,
  });
}

// -------------------------------------------------------------- matcher --

/**
 * Poll every mode and form sessions until killed.
 *
 * Several matchers can run at once: the Lua script claims each group
 * atomically, so no player lands in two sessions.
 */
async function runMatcher(mm) {
  const pid = crypto.randomUUID().slice(0, 8);
  let matched = 0;
  console.log(`Matcher ${pid} started for modes ${MODES.join(", ")}`);
  for (;;) {
    let formedAny = false;
    for (const mode of MODES) {
      for (;;) {
        const session = await mm.tryMatch(mode);
        if (session === null) break;
        formedAny = true;
        matched += 1;
        console.log(`Matcher ${pid}: session ${session.session_id.slice(0, 8)} ` +
          `(${mode}) players=${JSON.stringify(session.players)}`);
      }
    }
    await mm.redis.set(heartbeatKey(), JSON.stringify({ id: pid, sessions_formed: matched }), { EX: 5 });
    if (!formedAny) await sleep(250);
  }
}

// ----------------------------------------------------------- web server --

async function scanKeys(r, match) {
  const keys = [];
  for await (const batch of r.scanIterator({ MATCH: match, COUNT: 200 })) {
    if (Array.isArray(batch)) keys.push(...batch.map(text));
    else keys.push(text(batch));
  }
  return keys;
}

async function buildState(mm) {
  const r = mm.redis;
  const now = Date.now() / 1000;
  const queues = {};
  for (const mode of MODES) {
    const ids = (await r.zRange(mm.timeKey(mode), 0, 49)).map(text);
    const records = ids.length ? await r.hmGet(mm.playersKey(mode), ids) : [];
    const players = ids.map((pid, i) => {
      const f = records[i] ? JSON.parse(text(records[i])) : {};
      const waited = Math.max(0, now - Number(f.joined_at ?? now));
      return {
        player_id: pid,
        name: f.name ?? pid,
        skill: Number(f.skill ?? 0),
        waited: Math.round(waited * 10) / 10,
        range: Math.min(mm.maxRange, mm.baseRange + mm.widenPerSecond * waited),
      };
    });
    queues[mode] = { size: await mm.queueSize(mode), players };
  }

  const sessions = [];
  for (const key of await scanKeys(r, `${PREFIX}:session:*`)) {
    const sid = key.slice(key.lastIndexOf(":") + 1);
    const session = await mm.getSession(sid);
    if (session === null) continue;
    session.ttl = await r.ttl(key);
    sessions.push(session);
  }
  sessions.sort((a, b) => b.created_at - a.created_at);

  const beat = await r.get(heartbeatKey());
  return {
    queues,
    sessions: sessions.slice(0, 30),
    matcher: beat ? JSON.parse(text(beat)) : null,
    config: {
      team_size: mm.teamSize, base_range: mm.baseRange,
      widen_per_second: mm.widenPerSecond, max_range: mm.maxRange,
      session_ttl: mm.sessionTtl, player_ttl: mm.playerTtl,
    },
  };
}

class BadRequest extends Error {}

function required(form, key) {
  if (!form.has(key)) throw new BadRequest(`missing field '${key}'`);
  return form.get(key);
}

// An optional field that is blank or whitespace-only counts as missing.
function optional(form, key) {
  const value = (form.get(key) ?? "").trim();
  return value === "" ? undefined : value;
}

function toNumber(value, label) {
  const n = Number(value);
  if (value === "" || Number.isNaN(n)) throw new BadRequest(`${label} must be a number`);
  return n;
}

function sendJson(res, payload, status = 200) {
  const body = Buffer.from(JSON.stringify(payload));
  res.writeHead(status, { "Content-Type": "application/json", "Content-Length": body.length });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks).toString()));
    req.on("error", reject);
  });
}

async function handlePost(mm, path, form, res) {
  try {
    if (path === "/join") {
      const playerId = shortId();
      const name = Array.from(optional(form, "name") ?? "").slice(0, 30).join("") || `Player-${playerId}`;
      const mode = required(form, "mode");
      const skill = toNumber(required(form, "skill"), "skill");
      await mm.join(playerId, mode, skill, { name });
      sendJson(res, { player_id: playerId });
    } else if (path === "/bots") {
      const mode = required(form, "mode");
      const count = Math.min(Math.trunc(toNumber(optional(form, "count") ?? 6, "count")), 50);
      const low = toNumber(optional(form, "low") ?? 800, "low");
      const high = toNumber(optional(form, "high") ?? 2400, "high");
      for (let i = 0; i < count; i++) {
        const pid = shortId();
        const skill = Math.round(low + Math.random() * (high - low));
        const botName = BOT_NAMES[Math.floor(Math.random() * BOT_NAMES.length)];
        await mm.join(pid, mode, skill, { name: `${botName}-${pid.slice(0, 3)}` });
      }
      sendJson(res, { added: Math.max(count, 0) });
    } else if (path === "/leave") {
      sendJson(res, { left: await mm.leave(required(form, "player_id"), required(form, "mode")) });
    } else if (path === "/end") {
      sendJson(res, { ended: await mm.endSession(required(form, "session_id")) });
    } else {
      res.writeHead(404).end();
    }
  } catch (err) {
    if (err instanceof BadRequest || err instanceof RangeError) {
      sendJson(res, { error: `bad request: ${err.message}` }, 400);
    } else {
      console.error(err);
      sendJson(res, { error: "server error" }, 500);
    }
  }
}

function createServer(mm) {
  return http.createServer(async (req, res) => {
    const path = new URL(req.url, "http://localhost").pathname;
    try {
      if (req.method === "GET") {
        if (path === "/" || path === "/index.html") {
          const body = Buffer.from(HTML_PAGE);
          res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Content-Length": body.length });
          res.end(body);
        } else if (path === "/state") {
          sendJson(res, await buildState(mm));
        } else {
          res.writeHead(404).end();
        }
      } else if (req.method === "POST") {
        const form = new URLSearchParams(await readBody(req));
        await handlePost(mm, path, form, res);
      } else {
        res.writeHead(501).end();
      }
    } catch (err) {
      console.error(err);
      if (!res.headersSent) sendJson(res, { error: "server error" }, 500);
    }
  });
}

const HTML_PAGE = `<!DOCTYPE html>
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
`;

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const client = createClient({ socket: { host: args.redisHost, port: args.redisPort } });
  client.on("error", () => {});
  try {
    await client.connect();
    await client.ping();
  } catch (err) {
    console.log(`Cannot reach Redis at ${args.redisHost}:${args.redisPort}: ${err.message}`);
    process.exit(1);
  }
  const mm = buildMatchmaker(client, args);

  if (args.role === "matcher") {
    process.on("SIGINT", () => process.exit(0));
    process.on("SIGTERM", () => process.exit(0));
    await runMatcher(mm);
    return;
  }

  let matcher = null;
  if (!args.noMatcher) {
    const passthrough = process.argv.slice(2).filter((a) => a !== "--no-matcher");
    matcher = spawn(process.execPath, [__filename, ...passthrough, "--role", "matcher"], { stdio: "inherit" });
    matcher.on("error", (err) => {
      console.error(`Cannot start the matcher: ${err.message}`);
      process.exit(1);
    });
  }

  const server = createServer(mm);
  server.on("error", (err) => {
    console.error(`Cannot start the web server: ${err.message}`);
    if (matcher) matcher.kill();
    process.exit(1);
  });
  server.listen(args.port, args.host, () => {
    console.log(`Redis matchmaking demo server listening on http://${args.host}:${args.port}`);
    console.log(`Using Redis at ${args.redisHost}:${args.redisPort}`);
    console.log(`Matcher process: ${matcher ? "pid " + matcher.pid : "not started"}`);
  });

  const shutdown = () => {
    console.log("\nShutting down...");
    if (matcher) matcher.kill();
    server.close();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
