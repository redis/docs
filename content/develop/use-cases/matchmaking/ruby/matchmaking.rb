# frozen_string_literal: true

# Redis matchmaking helper.
#
# Players wait in two sorted sets per game mode: one scored by skill and one
# scored by join time. A hash per mode holds each waiting player's details. A Lua
# script claims a whole group in one atomic step: it takes the longest-waiting
# player (the anchor), finds team_size - 1 other waiting players whose skill is
# within the anchor's acceptable range, removes them from the queue, and creates
# the session hash before any other client can see the queue again. Every key
# the scripts touch is passed in KEYS, so they are safe on Redis Cluster when the
# keys share a hash slot.

require 'digest'
require 'json'
require 'redis'
require 'securerandom'

# KEYS[1] skill sorted set, KEYS[2] join-time sorted set, KEYS[3] players hash,
# KEYS[4] session hash
# ARGV: now, team_size, base_range, widen_per_second, max_range, session_ttl,
#       player_ttl, mode, session id
#
# The script never reads the server clock. The caller passes `now`, so the
# result is deterministic and the effects replicate safely.
MATCH_SCRIPT = <<~'LUA'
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
LUA

# KEYS[1] skill sorted set, KEYS[2] join-time sorted set, KEYS[3] players hash
# ARGV[1] player id
LEAVE_SCRIPT = <<~'LUA'
local removed = redis.call('ZREM', KEYS[1], ARGV[1])
redis.call('ZREM', KEYS[2], ARGV[1])
if removed == 1 then redis.call('HDEL', KEYS[3], ARGV[1]) end
return removed
LUA

# Queue players by mode and skill, and allocate them to sessions.
class Matchmaker
  attr_reader :redis, :prefix, :team_size, :base_range, :widen_per_second,
              :max_range, :session_ttl, :player_ttl

  def initialize(redis, prefix: 'mm', team_size: 2, base_range: 100.0,
                 widen_per_second: 10.0, max_range: 1000.0,
                 session_ttl: 600, player_ttl: 300)
    raise ArgumentError, 'team_size must be at least 1' if team_size < 1
    unless [base_range, widen_per_second, max_range].all? { |v| v.is_a?(Numeric) && v.real? && v.to_f.finite? && v >= 0 }
      raise ArgumentError, 'ranges must be finite and not negative'
    end
    unless [session_ttl, player_ttl].all? { |v| v.is_a?(Integer) && v >= 1 }
      raise ArgumentError, 'TTLs must be whole numbers of at least 1 second'
    end

    @redis = redis
    @prefix = prefix
    @team_size = team_size
    @base_range = base_range.to_f
    @widen_per_second = widen_per_second.to_f
    @max_range = max_range.to_f
    @session_ttl = session_ttl
    @player_ttl = player_ttl
    @match_sha = Digest::SHA1.hexdigest(MATCH_SCRIPT)
    @leave_sha = Digest::SHA1.hexdigest(LEAVE_SCRIPT)
  end

  # Key names. Every key starts with the prefix. To use Redis Cluster, give
  # the prefix a hash tag, such as "{mm}", so all keys share one slot.
  def skill_key(mode) = "#{@prefix}:queue:#{mode}:skill"
  def time_key(mode) = "#{@prefix}:queue:#{mode}:time"
  def players_key(mode) = "#{@prefix}:players:#{mode}"
  def session_key(session_id) = "#{@prefix}:session:#{session_id}"

  # Add a player to the queue. Joining again resets the wait.
  def join(player_id, mode, skill, name: nil, now: nil)
    player_id = player_id.to_s
    skill = Float(skill)
    raise ArgumentError, 'skill must be a finite number' unless skill.finite?

    now = check_now(now)
    record = JSON.generate('name' => name.nil? ? player_id : name, 'skill' => skill, 'joined_at' => now)
    @redis.multi do |tx|
      tx.hset(players_key(mode), player_id, record)
      tx.zadd(skill_key(mode), skill, player_id)
      tx.zadd(time_key(mode), now, player_id)
    end
    nil
  end

  # Remove a waiting player. Returns true if the player was waiting.
  def leave(player_id, mode)
    removed = run_script(LEAVE_SCRIPT, @leave_sha,
                         [skill_key(mode), time_key(mode), players_key(mode)],
                         [player_id.to_s])
    removed.to_i == 1
  end

  # Form one session if the longest-waiting player can be matched.
  def try_match(mode, now: nil)
    now = check_now(now)
    session_id = SecureRandom.hex(16)
    members = run_script(
      MATCH_SCRIPT, @match_sha,
      [skill_key(mode), time_key(mode), players_key(mode), session_key(session_id)],
      [now.to_s, @team_size.to_s, @base_range.to_s, @widen_per_second.to_s,
       @max_range.to_s, @session_ttl.to_s, @player_ttl.to_s, mode, session_id]
    )
    return nil if members.nil? || members.empty?

    { session_id: session_id, mode: mode, players: members.map(&:to_s), created_at: now }
  end

  def get_session(session_id)
    fields = @redis.hgetall(session_key(session_id))
    return nil if fields.empty?

    {
      session_id: fields['session_id'],
      mode: fields['mode'],
      players: JSON.parse(fields['players']).map(&:to_s),
      names: JSON.parse(fields['names']).map(&:to_s),
      created_at: Float(fields['created_at'])
    }
  end

  def queue_size(mode)
    @redis.zcard(skill_key(mode)).to_i
  end

  def end_session(session_id)
    @redis.del(session_key(session_id)).to_i.positive?
  end

  private

  # `now` is Unix seconds. Absent means the current time. It must be finite.
  def check_now(now)
    return Time.now.to_f if now.nil?
    raise ArgumentError, 'now must be a finite number' unless now.is_a?(Numeric) && now.real? && now.to_f.finite?

    now.to_f
  end

  # EVALSHA first; load the script with EVAL if the server doesn't have it yet.
  def run_script(script, sha, keys, argv)
    @redis.evalsha(sha, keys: keys, argv: argv)
  rescue Redis::CommandError => e
    raise unless e.message.start_with?('NOSCRIPT')

    @redis.eval(script, keys: keys, argv: argv)
  end
end
