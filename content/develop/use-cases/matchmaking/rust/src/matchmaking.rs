//! Redis matchmaking helper.
//!
//! Players wait in two sorted sets per game mode: one scored by skill and one
//! scored by join time. A hash per mode holds each waiting player's details. A Lua
//! script claims a whole group in one atomic step: it takes the longest-waiting
//! player (the anchor), finds team_size - 1 other waiting players whose skill is
//! within the anchor's acceptable range, removes them from the queue, and creates
//! the session hash before any other client can see the queue again. Every key
//! the scripts touch is passed in KEYS, so they are safe on Redis Cluster when the
//! keys share a hash slot.

use std::collections::HashMap;
use std::fmt;
use std::time::{SystemTime, UNIX_EPOCH};

use rand::RngCore;
use redis::aio::ConnectionManager;
use redis::{AsyncCommands, RedisError, Script};
use serde::Serialize;

// KEYS[1] skill sorted set, KEYS[2] join-time sorted set, KEYS[3] players hash,
// KEYS[4] session hash
// ARGV: now, team_size, base_range, widen_per_second, max_range, session_ttl,
//       player_ttl, mode, session id
//
// The script never reads the server clock. The caller passes `now`, so the
// result is deterministic and the effects replicate safely.
const MATCH_SCRIPT: &str = r##"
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
"##;

// KEYS[1] skill sorted set, KEYS[2] join-time sorted set, KEYS[3] players hash
// ARGV[1] player id
const LEAVE_SCRIPT: &str = r##"
local removed = redis.call('ZREM', KEYS[1], ARGV[1])
redis.call('ZREM', KEYS[2], ARGV[1])
if removed == 1 then redis.call('HDEL', KEYS[3], ARGV[1]) end
return removed
"##;

/// Errors returned by the helper.
#[derive(Debug)]
pub enum MatchmakerError {
    /// An argument failed validation before any command was sent.
    Invalid(String),
    /// Redis returned an error, or the reply was malformed.
    Redis(RedisError),
}

impl fmt::Display for MatchmakerError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            MatchmakerError::Invalid(m) => write!(f, "{}", m),
            MatchmakerError::Redis(e) => write!(f, "{}", e),
        }
    }
}

impl std::error::Error for MatchmakerError {}

impl From<RedisError> for MatchmakerError {
    fn from(e: RedisError) -> Self {
        MatchmakerError::Redis(e)
    }
}

/// Tuning options for a [`Matchmaker`].
#[derive(Clone, Debug)]
pub struct MatchmakerOptions {
    pub prefix: String,
    pub team_size: u32,
    pub base_range: f64,
    pub widen_per_second: f64,
    pub max_range: f64,
    pub session_ttl: u64,
    pub player_ttl: u64,
}

impl Default for MatchmakerOptions {
    fn default() -> Self {
        Self {
            prefix: "mm".to_string(),
            team_size: 2,
            base_range: 100.0,
            widen_per_second: 10.0,
            max_range: 1000.0,
            session_ttl: 600,
            player_ttl: 300,
        }
    }
}

/// A session returned by [`Matchmaker::try_match`].
#[derive(Clone, Debug, Serialize)]
pub struct MatchedSession {
    pub session_id: String,
    pub mode: String,
    pub players: Vec<String>,
    pub created_at: f64,
}

/// A session read back by [`Matchmaker::get_session`].
#[derive(Clone, Debug, Serialize)]
pub struct Session {
    pub session_id: String,
    pub mode: String,
    pub players: Vec<String>,
    pub names: Vec<String>,
    pub created_at: f64,
}

#[derive(Serialize)]
struct PlayerRecord<'a> {
    name: &'a str,
    skill: f64,
    joined_at: f64,
}

/// Format a float so it round-trips through text (the shortest representation,
/// like Python's `repr`).
fn num(value: f64) -> String {
    format!("{:?}", value)
}

fn unix_now() -> f64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs_f64())
        .unwrap_or(0.0)
}

fn random_hex() -> String {
    let mut bytes = [0u8; 16];
    rand::thread_rng().fill_bytes(&mut bytes);
    bytes.iter().map(|b| format!("{:02x}", b)).collect()
}

/// Queue players by mode and skill, and allocate them to sessions.
#[derive(Clone)]
pub struct Matchmaker {
    conn: ConnectionManager,
    opts: MatchmakerOptions,
    match_script: Script,
    leave_script: Script,
}

impl Matchmaker {
    pub fn new(conn: ConnectionManager, opts: MatchmakerOptions) -> Result<Self, MatchmakerError> {
        if opts.team_size < 1 {
            return Err(MatchmakerError::Invalid("team_size must be at least 1".into()));
        }
        let range_ok = |v: f64| v.is_finite() && v >= 0.0;
        if !(range_ok(opts.base_range) && range_ok(opts.widen_per_second) && range_ok(opts.max_range)) {
            return Err(MatchmakerError::Invalid("ranges must be finite and not negative".into()));
        }
        // The TTL fields are integers, so only the lower bound needs a check.
        if opts.session_ttl < 1 || opts.player_ttl < 1 {
            return Err(MatchmakerError::Invalid(
                "TTLs must be whole numbers of at least 1 second".into(),
            ));
        }
        Ok(Self {
            conn,
            opts,
            match_script: Script::new(MATCH_SCRIPT),
            leave_script: Script::new(LEAVE_SCRIPT),
        })
    }

    /// The options this matchmaker was built with.
    pub fn options(&self) -> &MatchmakerOptions {
        &self.opts
    }

    /// A handle to the underlying connection, for callers that need other commands.
    pub fn connection(&self) -> ConnectionManager {
        self.conn.clone()
    }

    // Key names. Every key starts with the prefix. To use Redis Cluster, give
    // the prefix a hash tag, such as "{mm}", so all keys share one slot.
    pub fn skill_key(&self, mode: &str) -> String {
        format!("{}:queue:{}:skill", self.opts.prefix, mode)
    }

    pub fn time_key(&self, mode: &str) -> String {
        format!("{}:queue:{}:time", self.opts.prefix, mode)
    }

    pub fn players_key(&self, mode: &str) -> String {
        format!("{}:players:{}", self.opts.prefix, mode)
    }

    pub fn session_key(&self, session_id: &str) -> String {
        format!("{}:session:{}", self.opts.prefix, session_id)
    }

    /// Add a player to the queue. Joining again resets the wait. `now` is Unix
    /// seconds; `None` means the current time.
    pub async fn join(
        &self,
        player_id: &str,
        mode: &str,
        skill: f64,
        name: Option<&str>,
        now: Option<f64>,
    ) -> Result<(), MatchmakerError> {
        if !skill.is_finite() {
            return Err(MatchmakerError::Invalid("skill must be a finite number".into()));
        }
        let now = now.unwrap_or_else(unix_now);
        if !now.is_finite() {
            return Err(MatchmakerError::Invalid("now must be a finite number".into()));
        }
        let record = serde_json::to_string(&PlayerRecord {
            name: name.unwrap_or(player_id),
            skill,
            joined_at: now,
        })
        .expect("a player record always serializes");
        let mut conn = self.conn.clone();
        redis::pipe()
            .atomic()
            .hset(self.players_key(mode), player_id, record)
            .ignore()
            .zadd(self.skill_key(mode), player_id, skill)
            .ignore()
            .zadd(self.time_key(mode), player_id, now)
            .ignore()
            .query_async::<()>(&mut conn)
            .await?;
        Ok(())
    }

    /// Remove a waiting player. Returns true if the player was waiting.
    pub async fn leave(&self, player_id: &str, mode: &str) -> Result<bool, MatchmakerError> {
        let mut conn = self.conn.clone();
        let removed: i64 = self
            .leave_script
            .key(self.skill_key(mode))
            .key(self.time_key(mode))
            .key(self.players_key(mode))
            .arg(player_id)
            .invoke_async(&mut conn)
            .await?;
        Ok(removed != 0)
    }

    /// Form one session if the longest-waiting player can be matched.
    pub async fn try_match(
        &self,
        mode: &str,
        now: Option<f64>,
    ) -> Result<Option<MatchedSession>, MatchmakerError> {
        let now = now.unwrap_or_else(unix_now);
        if !now.is_finite() {
            return Err(MatchmakerError::Invalid("now must be a finite number".into()));
        }
        let session_id = random_hex();
        let mut conn = self.conn.clone();
        let members: Option<Vec<String>> = self
            .match_script
            .key(self.skill_key(mode))
            .key(self.time_key(mode))
            .key(self.players_key(mode))
            .key(self.session_key(&session_id))
            .arg(num(now))
            .arg(self.opts.team_size)
            .arg(num(self.opts.base_range))
            .arg(num(self.opts.widen_per_second))
            .arg(num(self.opts.max_range))
            .arg(self.opts.session_ttl)
            .arg(self.opts.player_ttl)
            .arg(mode)
            .arg(&session_id)
            .invoke_async(&mut conn)
            .await?;
        Ok(match members {
            Some(players) if !players.is_empty() => Some(MatchedSession {
                session_id,
                mode: mode.to_string(),
                players,
                created_at: now,
            }),
            _ => None,
        })
    }

    /// Read a session. Returns `None` if it has ended or expired.
    pub async fn get_session(&self, session_id: &str) -> Result<Option<Session>, MatchmakerError> {
        let mut conn = self.conn.clone();
        let fields: HashMap<String, String> = conn.hgetall(self.session_key(session_id)).await?;
        if fields.is_empty() {
            return Ok(None);
        }
        let malformed = |what: &str| {
            MatchmakerError::Invalid(format!("session {} has a malformed {} field", session_id, what))
        };
        let get = |k: &str| fields.get(k).ok_or_else(|| malformed(k));
        Ok(Some(Session {
            session_id: get("session_id")?.clone(),
            mode: get("mode")?.clone(),
            players: serde_json::from_str(get("players")?).map_err(|_| malformed("players"))?,
            names: serde_json::from_str(get("names")?).map_err(|_| malformed("names"))?,
            created_at: get("created_at")?.parse().map_err(|_| malformed("created_at"))?,
        }))
    }

    /// The number of players waiting in a mode.
    pub async fn queue_size(&self, mode: &str) -> Result<i64, MatchmakerError> {
        let mut conn = self.conn.clone();
        Ok(conn.zcard(self.skill_key(mode)).await?)
    }

    /// Delete a session. Returns true if it existed.
    pub async fn end_session(&self, session_id: &str) -> Result<bool, MatchmakerError> {
        let mut conn = self.conn.clone();
        let removed: i64 = conn.del(self.session_key(session_id)).await?;
        Ok(removed > 0)
    }
}
