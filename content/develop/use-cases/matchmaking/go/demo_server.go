// Redis matchmaking demo server.
//
// Create a cmd/demo/main.go file next to this package:
//
//	package main
//
//	import "matchmaking"
//
//	func main() { matchmaking.RunDemoServer() }
//
// Then run it and visit http://localhost:8095 to add players, watch sessions
// form, and let a player leave the queue. The server starts the matcher as a
// separate process, so the web server never forms a session itself.
//
//	go run ./cmd/demo                    # web server + matcher process
//	go run ./cmd/demo --no-matcher       # web server only
//	go run ./cmd/demo --role matcher     # matcher only (run several if you like)
package matchmaking

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"math"
	mrand "math/rand"
	"net"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"sort"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/redis/go-redis/v9"
)

var modes = []string{"ranked", "casual"}

const prefix = "mm-demo"

var botNames = []string{"Ash", "Birch", "Cedar", "Dune", "Ember", "Flint", "Gale", "Haze", "Iris", "Jade",
	"Kite", "Lark", "Moss", "Nova", "Onyx", "Pine", "Quill", "Reed", "Sage", "Thorn"}

func heartbeatKey() string { return prefix + ":matcher-heartbeat" }

func randomID() string {
	b := make([]byte, 4)
	if _, err := rand.Read(b); err != nil {
		panic(err)
	}
	return hex.EncodeToString(b)
}

// ---------------------------------------------------------------- matcher --

// runMatcher polls every mode and forms sessions until killed.
//
// Several matchers can run at once: the Lua script claims each group
// atomically, so no player lands in two sessions.
func runMatcher(ctx context.Context, mm *Matchmaker) {
	pid := randomID()
	matched := 0
	fmt.Printf("Matcher %s started for modes %s\n", pid, strings.Join(modes, ", "))
	for {
		formedAny := false
		for _, mode := range modes {
			for {
				session, err := mm.TryMatch(ctx, mode)
				if err != nil {
					fmt.Printf("Matcher %s: %v\n", pid, err)
					break
				}
				if session == nil {
					break
				}
				formedAny = true
				matched++
				fmt.Printf("Matcher %s: session %s (%s) players=%v\n", pid, session.SessionID[:8], mode, session.Players)
			}
		}
		beat, _ := json.Marshal(map[string]any{"id": pid, "sessions_formed": matched})
		if err := mm.client.Set(ctx, heartbeatKey(), string(beat), 5*time.Second).Err(); err != nil {
			fmt.Printf("Matcher %s: %v\n", pid, err)
		}
		if !formedAny {
			time.Sleep(250 * time.Millisecond)
		}
	}
}

// -------------------------------------------------------------- web server --

type server struct {
	mm *Matchmaker
}

func writeJSON(w http.ResponseWriter, payload any, status int) {
	body, _ := json.Marshal(payload)
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	w.Write(body)
}

func (s *server) handleIndex(w http.ResponseWriter, r *http.Request) {
	if r.URL.Path != "/" && r.URL.Path != "/index.html" {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Write([]byte(htmlPage))
}

func (s *server) handleState(w http.ResponseWriter, r *http.Request) {
	state, err := s.state(r.Context())
	if err != nil {
		writeJSON(w, map[string]string{"error": err.Error()}, http.StatusInternalServerError)
		return
	}
	writeJSON(w, state, http.StatusOK)
}

type badRequest struct{ msg string }

func (e badRequest) Error() string { return e.msg }

// formValue returns a required field. A blank value counts as missing, as it
// does when Python's parse_qs drops blank values.
func formValue(r *http.Request, key string) (string, error) {
	v := r.PostForm.Get(key)
	if v == "" {
		return "", badRequest{"missing field '" + key + "'"}
	}
	return v, nil
}

// optionalValue returns an optional field, or "" if it is missing or blank.
// If a field repeats, the first value wins.
func optionalValue(r *http.Request, key string) string {
	return strings.TrimSpace(r.PostForm.Get(key))
}

func formFloat(r *http.Request, key string, def float64) (float64, error) {
	v := optionalValue(r, key)
	if v == "" {
		return def, nil
	}
	f, err := strconv.ParseFloat(v, 64)
	if err != nil || math.IsNaN(f) || math.IsInf(f, 0) {
		return 0, badRequest{"invalid number for '" + key + "'"}
	}
	return f, nil
}

func (s *server) handlePost(w http.ResponseWriter, r *http.Request) {
	if err := r.ParseForm(); err != nil {
		writeJSON(w, map[string]string{"error": "bad request: " + err.Error()}, http.StatusBadRequest)
		return
	}
	result, err := s.dispatch(r)
	var bad badRequest
	switch {
	case errors.As(err, &bad):
		writeJSON(w, map[string]string{"error": "bad request: " + bad.msg}, http.StatusBadRequest)
	case err != nil:
		writeJSON(w, map[string]string{"error": err.Error()}, http.StatusInternalServerError)
	default:
		writeJSON(w, result, http.StatusOK)
	}
}

func (s *server) dispatch(r *http.Request) (any, error) {
	ctx, mm := r.Context(), s.mm
	switch r.URL.Path {
	case "/join":
		mode, err := formValue(r, "mode")
		if err != nil {
			return nil, err
		}
		skill, err := formFloat(r, "skill", math.NaN())
		if err != nil || math.IsNaN(skill) {
			return nil, badRequest{"invalid or missing 'skill'"}
		}
		playerID := randomID()
		// Cut by Unicode code points, so a cut never splits a surrogate pair.
		name := []rune(optionalValue(r, "name"))
		if len(name) > 30 {
			name = name[:30]
		}
		display := string(name)
		if display == "" {
			display = "Player-" + playerID
		}
		if err := mm.Join(ctx, playerID, mode, skill, WithName(display)); err != nil {
			return nil, err
		}
		return map[string]string{"player_id": playerID}, nil
	case "/bots":
		mode, err := formValue(r, "mode")
		if err != nil {
			return nil, err
		}
		count := 6
		if v := optionalValue(r, "count"); v != "" {
			if count, err = strconv.Atoi(v); err != nil {
				return nil, badRequest{"invalid 'count'"}
			}
		}
		if count > 50 {
			count = 50
		}
		low, err := formFloat(r, "low", 800)
		if err != nil {
			return nil, err
		}
		high, err := formFloat(r, "high", 2400)
		if err != nil {
			return nil, err
		}
		for i := 0; i < count; i++ {
			pid := randomID()
			skill := math.Round(low + mrand.Float64()*(high-low))
			name := fmt.Sprintf("%s-%s", botNames[mrand.Intn(len(botNames))], pid[:3])
			if err := mm.Join(ctx, pid, mode, skill, WithName(name)); err != nil {
				return nil, err
			}
		}
		return map[string]int{"added": max(count, 0)}, nil
	case "/leave":
		playerID, err := formValue(r, "player_id")
		if err != nil {
			return nil, err
		}
		mode, err := formValue(r, "mode")
		if err != nil {
			return nil, err
		}
		left, err := mm.Leave(ctx, playerID, mode)
		return map[string]bool{"left": left}, err
	case "/end":
		sessionID, err := formValue(r, "session_id")
		if err != nil {
			return nil, err
		}
		ended, err := mm.EndSession(ctx, sessionID)
		return map[string]bool{"ended": ended}, err
	}
	return nil, badRequest{"unknown path"}
}

func (s *server) state(ctx context.Context) (map[string]any, error) {
	mm, rdb := s.mm, s.mm.client
	now := float64(time.Now().UnixNano()) / 1e9
	queues := map[string]any{}
	for _, mode := range modes {
		ids, err := rdb.ZRange(ctx, mm.timeKey(mode), 0, 49).Result()
		if err != nil {
			return nil, err
		}
		var records []any
		if len(ids) > 0 {
			if records, err = rdb.HMGet(ctx, mm.playersKey(mode), ids...).Result(); err != nil {
				return nil, err
			}
		}
		players := []map[string]any{}
		for i, pid := range ids {
			f := struct {
				Name     *string  `json:"name"`
				Skill    float64  `json:"skill"`
				JoinedAt *float64 `json:"joined_at"`
			}{}
			if text, ok := records[i].(string); ok {
				json.Unmarshal([]byte(text), &f)
			}
			name, joined := pid, now
			if f.Name != nil {
				name = *f.Name
			}
			if f.JoinedAt != nil {
				joined = *f.JoinedAt
			}
			waited := math.Max(0, now-joined)
			players = append(players, map[string]any{
				"player_id": pid, "name": name, "skill": f.Skill,
				"waited": math.Round(waited*10) / 10,
				"range":  math.Min(mm.maxRange, mm.baseRange+mm.widenPerSecond*waited),
			})
		}
		size, err := mm.QueueSize(ctx, mode)
		if err != nil {
			return nil, err
		}
		queues[mode] = map[string]any{"size": size, "players": players}
	}

	type sessionView struct {
		SessionID string   `json:"session_id"`
		Mode      string   `json:"mode"`
		Players   []string `json:"players"`
		Names     []string `json:"names"`
		CreatedAt float64  `json:"created_at"`
		TTL       int64    `json:"ttl"`
	}
	sessions := []sessionView{}
	iter := rdb.Scan(ctx, 0, prefix+":session:*", 200).Iterator()
	for iter.Next(ctx) {
		key := iter.Val()
		sid := key[strings.LastIndex(key, ":")+1:]
		session, err := mm.GetSession(ctx, sid)
		if err != nil {
			return nil, err
		}
		if session == nil {
			continue
		}
		ttl, err := rdb.Do(ctx, "TTL", key).Int64()
		if err != nil {
			return nil, err
		}
		sessions = append(sessions, sessionView{session.SessionID, session.Mode, session.Players,
			session.Names, session.CreatedAt, ttl})
	}
	if err := iter.Err(); err != nil {
		return nil, err
	}
	sort.Slice(sessions, func(i, j int) bool { return sessions[i].CreatedAt > sessions[j].CreatedAt })
	if len(sessions) > 30 {
		sessions = sessions[:30]
	}

	var matcher any
	if beat, err := rdb.Get(ctx, heartbeatKey()).Result(); err == nil {
		matcher = json.RawMessage(beat)
	} else if !errors.Is(err, redis.Nil) {
		return nil, err
	}
	return map[string]any{
		"queues":   queues,
		"sessions": sessions,
		"matcher":  matcher,
		"config": map[string]any{
			"team_size": mm.teamSize, "base_range": mm.baseRange,
			"widen_per_second": mm.widenPerSecond, "max_range": mm.maxRange,
			"session_ttl": mm.sessionTTL, "player_ttl": mm.playerTTL,
		},
	}, nil
}

const htmlPage = `<!DOCTYPE html>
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
`

// RunDemoServer is the entry point for the demo. Build a small main.go that
// calls matchmaking.RunDemoServer().
func RunDemoServer() {
	role := flag.String("role", "web", "'web' serves the UI (and starts a matcher); 'matcher' runs only the matcher")
	noMatcher := flag.Bool("no-matcher", false, "Do not start the matcher process")
	host := flag.String("host", "127.0.0.1", "HTTP bind host")
	port := flag.Int("port", 8095, "HTTP bind port")
	redisHost := flag.String("redis-host", "localhost", "Redis host")
	redisPort := flag.Int("redis-port", 6379, "Redis port")
	teamSize := flag.Int("team-size", 2, "Players per session")
	baseRange := flag.Float64("base-range", 100, "Skill range for a player who has just joined")
	widen := flag.Float64("widen-per-second", 10, "Range growth per second of waiting")
	maxRange := flag.Float64("max-range", 1000, "Maximum skill range")
	sessionTTL := flag.Int("session-ttl", 600, "Session TTL in seconds")
	playerTTL := flag.Int("player-ttl", 300, "Seconds a player can wait before expiring")
	flag.Parse()
	if *role != "web" && *role != "matcher" {
		fmt.Fprintf(os.Stderr, "invalid --role %q: use web or matcher\n", *role)
		os.Exit(2)
	}

	client := redis.NewClient(&redis.Options{Addr: fmt.Sprintf("%s:%d", *redisHost, *redisPort)})
	mm, err := NewMatchmaker(client,
		WithPrefix(prefix), WithTeamSize(*teamSize), WithBaseRange(*baseRange),
		WithWidenPerSecond(*widen), WithMaxRange(*maxRange),
		WithSessionTTL(*sessionTTL), WithPlayerTTL(*playerTTL))
	if err != nil {
		fmt.Println("Error:", err)
		os.Exit(1)
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	if err := client.Ping(ctx).Err(); err != nil {
		fmt.Printf("Cannot reach Redis at %s:%d: %v\n", *redisHost, *redisPort, err)
		os.Exit(1)
	}

	if *role == "matcher" {
		go runMatcher(ctx, mm)
		<-ctx.Done()
		return
	}

	srv := &server{mm: mm}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /{$}", srv.handleIndex)
	mux.HandleFunc("GET /index.html", srv.handleIndex)
	mux.HandleFunc("GET /state", srv.handleState)
	for _, path := range []string{"POST /join", "POST /bots", "POST /leave", "POST /end"} {
		mux.HandleFunc(path, srv.handlePost)
	}
	addr := fmt.Sprintf("%s:%d", *host, *port)
	httpServer := &http.Server{Addr: addr, Handler: mux}
	listener, err := net.Listen("tcp", addr)
	if err != nil {
		fmt.Println("Error:", err)
		os.Exit(1)
	}
	var matcher *exec.Cmd
	if !*noMatcher {
		exe, err := os.Executable()
		if err != nil {
			fmt.Println("Error:", err)
			os.Exit(1)
		}
		var passthrough []string
		for _, a := range os.Args[1:] {
			if a == "--no-matcher" || a == "-no-matcher" || strings.HasPrefix(a, "--no-matcher=") || strings.HasPrefix(a, "-no-matcher=") {
				continue
			}
			passthrough = append(passthrough, a)
		}
		matcher = exec.Command(exe, append(passthrough, "--role", "matcher")...)
		matcher.Stdout, matcher.Stderr = os.Stdout, os.Stderr
		if err := matcher.Start(); err != nil {
			fmt.Println("Error starting matcher:", err)
			os.Exit(1)
		}
	}

	fmt.Printf("Redis matchmaking demo server listening on http://%s\n", addr)
	fmt.Printf("Using Redis at %s:%d\n", *redisHost, *redisPort)
	if matcher != nil {
		fmt.Printf("Matcher process: pid %d\n", matcher.Process.Pid)
	} else {
		fmt.Println("Matcher process: not started")
	}
	go func() {
		<-ctx.Done()
		fmt.Println("\nShutting down...")
		httpServer.Shutdown(context.Background())
	}()
	if err := httpServer.Serve(listener); err != nil && !errors.Is(err, http.ErrServerClosed) {
		fmt.Println("Error:", err)
	}
	if matcher != nil {
		matcher.Process.Signal(syscall.SIGTERM)
		matcher.Wait()
	}
}
