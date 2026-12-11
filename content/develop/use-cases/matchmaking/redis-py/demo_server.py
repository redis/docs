#!/usr/bin/env python3
"""
Redis matchmaking demo server.

Run this file and visit http://localhost:8095 to add players, watch sessions
form, and let a player leave the queue. The server starts the matcher as a
separate process, so the web server never forms a session itself.

    python3 demo_server.py                  # web server + matcher process
    python3 demo_server.py --no-matcher     # web server only
    python3 demo_server.py --role matcher   # matcher only (run several if you like)
"""

from __future__ import annotations

import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import random
import subprocess
import sys
import time
from urllib.parse import parse_qs, urlparse
import uuid

sys.path.insert(0, str(Path(__file__).resolve().parent))

try:
    import redis

    from matchmaking import Matchmaker
except ImportError as exc:
    print(f"Error: {exc}")
    print("Make sure the 'redis' package is installed: pip install redis")
    sys.exit(1)

MODES = ["ranked", "casual"]
PREFIX = "mm-demo"
BOT_NAMES = ["Ash", "Birch", "Cedar", "Dune", "Ember", "Flint", "Gale", "Haze", "Iris", "Jade",
             "Kite", "Lark", "Moss", "Nova", "Onyx", "Pine", "Quill", "Reed", "Sage", "Thorn"]


def heartbeat_key() -> str:
    return f"{PREFIX}:matcher-heartbeat"


def build_matchmaker(args: argparse.Namespace) -> Matchmaker:
    client = redis.Redis(host=args.redis_host, port=args.redis_port, db=0)
    return Matchmaker(
        client,
        prefix=PREFIX,
        team_size=args.team_size,
        base_range=args.base_range,
        widen_per_second=args.widen_per_second,
        max_range=args.max_range,
        session_ttl=args.session_ttl,
        player_ttl=args.player_ttl,
    )


def text(value) -> str:
    return value.decode() if isinstance(value, bytes) else str(value)


# ---------------------------------------------------------------- matcher --

def run_matcher(mm: Matchmaker) -> None:
    """Poll every mode and form sessions until killed.

    Several matchers can run at once: the Lua script claims each group
    atomically, so no player lands in two sessions.
    """
    pid = str(uuid.uuid4())[:8]
    matched = 0
    print(f"Matcher {pid} started for modes {', '.join(MODES)}", flush=True)
    while True:
        formed_any = False
        for mode in MODES:
            while True:
                session = mm.try_match(mode)
                if session is None:
                    break
                formed_any = True
                matched += 1
                print(f"Matcher {pid}: session {session['session_id'][:8]} "
                      f"({mode}) players={session['players']}", flush=True)
        mm.redis.set(heartbeat_key(), json.dumps({"id": pid, "sessions_formed": matched}), ex=5)
        if not formed_any:
            time.sleep(0.25)


# -------------------------------------------------------------- web server --

class DemoHandler(BaseHTTPRequestHandler):
    mm: Matchmaker

    def do_GET(self) -> None:
        path = urlparse(self.path).path
        if path in {"/", "/index.html"}:
            body = HTML_PAGE.encode()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        elif path == "/state":
            self._json(self._state())
        else:
            self.send_error(404)

    def do_POST(self) -> None:
        parsed = urlparse(self.path)
        length = int(self.headers.get("Content-Length") or 0)
        form = {k: v[0] for k, v in parse_qs(self.rfile.read(length).decode()).items()}
        mm = self.mm
        try:
            if parsed.path == "/join":
                player_id = uuid.uuid4().hex[:8]
                name = (form.get("name") or "").strip()[:30] or f"Player-{player_id}"
                mm.join(player_id, form["mode"], float(form["skill"]), name=name)
                self._json({"player_id": player_id})
            elif parsed.path == "/bots":
                count = min(int(form.get("count", 6)), 50)
                low, high = float(form.get("low", 800)), float(form.get("high", 2400))
                for _ in range(count):
                    pid = uuid.uuid4().hex[:8]
                    mm.join(pid, form["mode"], round(random.uniform(low, high)),
                            name=f"{random.choice(BOT_NAMES)}-{pid[:3]}")
                self._json({"added": count})
            elif parsed.path == "/leave":
                self._json({"left": mm.leave(form["player_id"], form["mode"])})
            elif parsed.path == "/end":
                self._json({"ended": mm.end_session(form["session_id"])})
            else:
                self.send_error(404)
        except (KeyError, ValueError) as exc:
            self._json({"error": f"bad request: {exc}"}, 400)

    def _state(self) -> dict:
        mm, r, now = self.mm, self.mm.redis, time.time()
        queues = {}
        for mode in MODES:
            ids = [text(i) for i in r.zrange(mm._time_key(mode), 0, 49)]
            pipe = r.pipeline(transaction=False)
            for pid in ids:
                pipe.hgetall(mm._player_key(mode, pid))
            players = []
            for pid, fields in zip(ids, pipe.execute()):
                f = {text(k): text(v) for k, v in fields.items()}
                waited = max(0.0, now - float(f.get("joined_at", now)))
                players.append({
                    "player_id": pid, "name": f.get("name", pid),
                    "skill": float(f.get("skill", 0)), "waited": round(waited, 1),
                    "range": min(mm.max_range, mm.base_range + mm.widen_per_second * waited),
                })
            queues[mode] = {"size": mm.queue_size(mode), "players": players}

        sessions = []
        for key in r.scan_iter(match=f"{PREFIX}:session:*", count=200):
            sid = text(key).rsplit(":", 1)[1]
            session = mm.get_session(sid)
            if session is None:
                continue
            names = []
            for pid in session["players"]:
                name = r.hget(mm._player_key(session["mode"], pid), "name")
                names.append(text(name) if name else pid)
            session["names"] = names
            session["ttl"] = r.ttl(key)
            sessions.append(session)
        sessions.sort(key=lambda s: -s["created_at"])

        beat = r.get(heartbeat_key())
        return {
            "queues": queues,
            "sessions": sessions[:30],
            "matcher": json.loads(beat) if beat else None,
            "config": {
                "team_size": mm.team_size, "base_range": mm.base_range,
                "widen_per_second": mm.widen_per_second, "max_range": mm.max_range,
                "session_ttl": mm.session_ttl, "player_ttl": mm.player_ttl,
            },
        }

    def _json(self, payload: dict, status: int = 200) -> None:
        body = json.dumps(payload).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, format: str, *args) -> None:  # noqa: A002
        pass


HTML_PAGE = """<!DOCTYPE html>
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
"""


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(description="Run the Redis matchmaking demo server.")
    p.add_argument("--role", choices=["web", "matcher"], default="web",
                   help="'web' serves the UI (and starts a matcher); 'matcher' runs only the matcher")
    p.add_argument("--no-matcher", action="store_true", help="Do not start the matcher process")
    p.add_argument("--host", default="127.0.0.1", help="HTTP bind host")
    p.add_argument("--port", type=int, default=8095, help="HTTP bind port")
    p.add_argument("--redis-host", default="localhost", help="Redis host")
    p.add_argument("--redis-port", type=int, default=6379, help="Redis port")
    p.add_argument("--team-size", type=int, default=2)
    p.add_argument("--base-range", type=float, default=100.0)
    p.add_argument("--widen-per-second", type=float, default=10.0)
    p.add_argument("--max-range", type=float, default=1000.0)
    p.add_argument("--session-ttl", type=int, default=600)
    p.add_argument("--player-ttl", type=int, default=300)
    return p.parse_args()


def main() -> None:
    args = parse_args()
    mm = build_matchmaker(args)
    try:
        mm.redis.ping()
    except redis.exceptions.ConnectionError as exc:
        print(f"Cannot reach Redis at {args.redis_host}:{args.redis_port}: {exc}")
        sys.exit(1)

    if args.role == "matcher":
        try:
            run_matcher(mm)
        except KeyboardInterrupt:
            pass
        return

    matcher = None
    if not args.no_matcher:
        passthrough = [a for a in sys.argv[1:] if a != "--no-matcher"]
        matcher = subprocess.Popen([sys.executable, __file__, *passthrough, "--role", "matcher"])

    DemoHandler.mm = mm
    server = ThreadingHTTPServer((args.host, args.port), DemoHandler)
    print(f"Redis matchmaking demo server listening on http://{args.host}:{args.port}")
    print(f"Using Redis at {args.redis_host}:{args.redis_port}")
    print(f"Matcher process: {'pid ' + str(matcher.pid) if matcher else 'not started'}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down...")
    finally:
        server.server_close()
        if matcher:
            matcher.terminate()
            matcher.wait(timeout=5)


if __name__ == "__main__":
    main()
