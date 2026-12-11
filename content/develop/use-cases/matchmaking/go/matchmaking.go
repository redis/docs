// Package matchmaking is a Redis matchmaking helper and demo server.
// Import it to use Matchmaker, or call RunDemoServer to start the demo.
//
// Players wait in two sorted sets per game mode: one scored by skill and one
// scored by join time. A hash per mode holds each waiting player's details. A
// Lua script claims a whole group in one atomic step: it takes the
// longest-waiting player (the anchor), finds teamSize-1 other waiting players
// whose skill is within the anchor's acceptable range, removes them from the
// queue, and creates the session hash before any other client can see the
// queue again. Every key the scripts touch is passed in KEYS, so they are safe
// on Redis Cluster when the keys share a hash slot.
package matchmaking

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"strconv"
	"time"

	"github.com/redis/go-redis/v9"
)

// KEYS[1] skill sorted set, KEYS[2] join-time sorted set, KEYS[3] players hash,
// KEYS[4] session hash
// ARGV: now, team_size, base_range, widen_per_second, max_range, session_ttl,
//
//	player_ttl, mode, session id
//
// The script never reads the server clock. The caller passes now, so the
// result is deterministic and the effects replicate safely.
var matchScript = redis.NewScript(`local skill_key, time_key, players_key, session_key = KEYS[1], KEYS[2], KEYS[3], KEYS[4]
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
`)

// KEYS[1] skill sorted set, KEYS[2] join-time sorted set, KEYS[3] players hash
// ARGV[1] player id
var leaveScript = redis.NewScript(`local removed = redis.call('ZREM', KEYS[1], ARGV[1])
redis.call('ZREM', KEYS[2], ARGV[1])
if removed == 1 then redis.call('HDEL', KEYS[3], ARGV[1]) end
return removed
`)

// Matchmaker queues players by mode and skill, and allocates them to sessions.
type Matchmaker struct {
	client         redis.UniversalClient
	prefix         string
	teamSize       int
	baseRange      float64
	widenPerSecond float64
	maxRange       float64
	sessionTTL     int
	playerTTL      int
}

// Option configures a Matchmaker.
type Option func(*Matchmaker)

// WithPrefix sets the key prefix (default "mm"). To use Redis Cluster, give the
// prefix a hash tag, such as "{mm}", so all keys share one slot.
func WithPrefix(prefix string) Option { return func(m *Matchmaker) { m.prefix = prefix } }

// WithTeamSize sets the number of players per session (default 2).
func WithTeamSize(n int) Option { return func(m *Matchmaker) { m.teamSize = n } }

// WithBaseRange sets the skill range for a player who has just joined (default 100).
func WithBaseRange(v float64) Option { return func(m *Matchmaker) { m.baseRange = v } }

// WithWidenPerSecond sets how much the range grows each second of waiting (default 10).
func WithWidenPerSecond(v float64) Option { return func(m *Matchmaker) { m.widenPerSecond = v } }

// WithMaxRange caps the range (default 1000).
func WithMaxRange(v float64) Option { return func(m *Matchmaker) { m.maxRange = v } }

// WithSessionTTL sets the session hash TTL in seconds (default 600).
func WithSessionTTL(seconds int) Option { return func(m *Matchmaker) { m.sessionTTL = seconds } }

// WithPlayerTTL sets how long a player can wait before expiring, in seconds (default 300).
func WithPlayerTTL(seconds int) Option { return func(m *Matchmaker) { m.playerTTL = seconds } }

// CallOption sets per-call values for Join and TryMatch.
type CallOption func(*callOptions)

type callOptions struct {
	name *string
	now  *float64
}

// WithName sets the player's display name for Join. The default is the player ID.
func WithName(name string) CallOption { return func(o *callOptions) { o.name = &name } }

// AtUnix sets the time, in Unix seconds, instead of using the current time.
func AtUnix(now float64) CallOption { return func(o *callOptions) { o.now = &now } }

func (o *callOptions) nowOrCurrent() (float64, error) {
	if o.now != nil {
		if math.IsNaN(*o.now) || math.IsInf(*o.now, 0) {
			return 0, errors.New("now must be a finite number")
		}
		return *o.now, nil
	}
	return float64(time.Now().UnixNano()) / 1e9, nil
}

func buildCallOptions(opts []CallOption) *callOptions {
	o := &callOptions{}
	for _, f := range opts {
		f(o)
	}
	return o
}

// Match is the result of a successful TryMatch.
type Match struct {
	SessionID string
	Mode      string
	Players   []string
	CreatedAt float64
}

// Session is a session read back with GetSession.
type Session struct {
	SessionID string
	Mode      string
	Players   []string
	Names     []string
	CreatedAt float64
}

// NewMatchmaker creates a Matchmaker that uses the given client.
func NewMatchmaker(client redis.UniversalClient, opts ...Option) (*Matchmaker, error) {
	m := &Matchmaker{
		client:         client,
		prefix:         "mm",
		teamSize:       2,
		baseRange:      100,
		widenPerSecond: 10,
		maxRange:       1000,
		sessionTTL:     600,
		playerTTL:      300,
	}
	for _, o := range opts {
		o(m)
	}
	if m.teamSize < 1 {
		return nil, errors.New("team size must be at least 1")
	}
	for _, v := range []float64{m.baseRange, m.widenPerSecond, m.maxRange} {
		if math.IsNaN(v) || math.IsInf(v, 0) || v < 0 {
			return nil, errors.New("ranges must be finite and not negative")
		}
	}
	// The TTL options are ints, so they are always whole numbers.
	if m.sessionTTL < 1 || m.playerTTL < 1 {
		return nil, errors.New("TTLs must be whole numbers of at least 1 second")
	}
	return m, nil
}

// Key names. Every key starts with the prefix.
func (m *Matchmaker) skillKey(mode string) string   { return m.prefix + ":queue:" + mode + ":skill" }
func (m *Matchmaker) timeKey(mode string) string    { return m.prefix + ":queue:" + mode + ":time" }
func (m *Matchmaker) playersKey(mode string) string { return m.prefix + ":players:" + mode }
func (m *Matchmaker) sessionKey(id string) string   { return m.prefix + ":session:" + id }

// formatFloat returns the shortest text that parses back to the same float64.
func formatFloat(v float64) string { return strconv.FormatFloat(v, 'f', -1, 64) }

type playerRecord struct {
	Name     string  `json:"name"`
	Skill    float64 `json:"skill"`
	JoinedAt float64 `json:"joined_at"`
}

// Join adds a player to the queue. Joining again resets the wait.
func (m *Matchmaker) Join(ctx context.Context, playerID, mode string, skill float64, opts ...CallOption) error {
	if math.IsNaN(skill) || math.IsInf(skill, 0) {
		return errors.New("skill must be a finite number")
	}
	o := buildCallOptions(opts)
	now, err := o.nowOrCurrent()
	if err != nil {
		return err
	}
	name := playerID
	if o.name != nil {
		name = *o.name
	}
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	if err := enc.Encode(playerRecord{Name: name, Skill: skill, JoinedAt: now}); err != nil {
		return err
	}
	record := string(bytes.TrimSpace(buf.Bytes()))
	_, err = m.client.TxPipelined(ctx, func(pipe redis.Pipeliner) error {
		pipe.HSet(ctx, m.playersKey(mode), playerID, record)
		pipe.ZAdd(ctx, m.skillKey(mode), redis.Z{Score: skill, Member: playerID})
		pipe.ZAdd(ctx, m.timeKey(mode), redis.Z{Score: now, Member: playerID})
		return nil
	})
	return err
}

// Leave removes a waiting player. It returns true if the player was waiting.
func (m *Matchmaker) Leave(ctx context.Context, playerID, mode string) (bool, error) {
	removed, err := leaveScript.Run(ctx, m.client,
		[]string{m.skillKey(mode), m.timeKey(mode), m.playersKey(mode)}, playerID).Int64()
	if err != nil {
		return false, err
	}
	return removed == 1, nil
}

// TryMatch forms one session if the longest-waiting player can be matched. It
// returns nil if no session formed.
func (m *Matchmaker) TryMatch(ctx context.Context, mode string, opts ...CallOption) (*Match, error) {
	now, err := buildCallOptions(opts).nowOrCurrent()
	if err != nil {
		return nil, err
	}
	raw := make([]byte, 16)
	if _, err := rand.Read(raw); err != nil {
		return nil, err
	}
	sessionID := hex.EncodeToString(raw)
	res, err := matchScript.Run(ctx, m.client,
		[]string{m.skillKey(mode), m.timeKey(mode), m.playersKey(mode), m.sessionKey(sessionID)},
		formatFloat(now), m.teamSize, formatFloat(m.baseRange), formatFloat(m.widenPerSecond),
		formatFloat(m.maxRange), m.sessionTTL, m.playerTTL, mode, sessionID).Result()
	if errors.Is(err, redis.Nil) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	items, ok := res.([]interface{})
	if !ok || len(items) == 0 {
		return nil, nil
	}
	players := make([]string, len(items))
	for i, item := range items {
		players[i] = fmt.Sprint(item)
	}
	return &Match{SessionID: sessionID, Mode: mode, Players: players, CreatedAt: now}, nil
}

// GetSession reads a session. It returns nil if the session does not exist.
func (m *Matchmaker) GetSession(ctx context.Context, sessionID string) (*Session, error) {
	fields, err := m.client.HGetAll(ctx, m.sessionKey(sessionID)).Result()
	if err != nil {
		return nil, err
	}
	if len(fields) == 0 {
		return nil, nil
	}
	s := &Session{SessionID: fields["session_id"], Mode: fields["mode"]}
	if err := json.Unmarshal([]byte(fields["players"]), &s.Players); err != nil {
		return nil, err
	}
	if err := json.Unmarshal([]byte(fields["names"]), &s.Names); err != nil {
		return nil, err
	}
	if s.CreatedAt, err = strconv.ParseFloat(fields["created_at"], 64); err != nil {
		return nil, err
	}
	return s, nil
}

// QueueSize returns the number of players waiting in a mode.
func (m *Matchmaker) QueueSize(ctx context.Context, mode string) (int, error) {
	n, err := m.client.ZCard(ctx, m.skillKey(mode)).Result()
	return int(n), err
}

// EndSession deletes a session. It returns true if the session existed.
func (m *Matchmaker) EndSession(ctx context.Context, sessionID string) (bool, error) {
	n, err := m.client.Del(ctx, m.sessionKey(sessionID)).Result()
	return n > 0, err
}
