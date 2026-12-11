#!/usr/bin/env ruby
# frozen_string_literal: true

# Redis matchmaking demo server.
#
# Run this file and visit http://localhost:8095 to add players, watch sessions
# form, and let a player leave the queue. The server starts the matcher as a
# separate process, so the web server never forms a session itself.
#
#     ruby demo_server.rb                  # web server + matcher process
#     ruby demo_server.rb --no-matcher     # web server only
#     ruby demo_server.rb --role matcher   # matcher only (run several if you like)

require 'json'
require 'optparse'
require 'rbconfig'
require 'redis'
require 'securerandom'
require 'uri'
require 'webrick'

require_relative 'matchmaking'

MODES = %w[ranked casual].freeze
PREFIX = 'mm-demo'
BOT_NAMES = %w[Ash Birch Cedar Dune Ember Flint Gale Haze Iris Jade
               Kite Lark Moss Nova Onyx Pine Quill Reed Sage Thorn].freeze

def heartbeat_key = "#{PREFIX}:matcher-heartbeat"

def parse_args(argv)
  opts = {
    role: 'web', no_matcher: false, host: '127.0.0.1', port: 8095,
    redis_host: 'localhost', redis_port: 6379, team_size: 2,
    base_range: 100.0, widen_per_second: 10.0, max_range: 1000.0,
    session_ttl: 600, player_ttl: 300
  }
  OptionParser.new do |o|
    o.banner = 'Usage: demo_server.rb [options]'
    o.on('--role ROLE', %w[web matcher],
         "'web' serves the UI (and starts a matcher); 'matcher' runs only the matcher") { |v| opts[:role] = v }
    o.on('--no-matcher', 'Do not start the matcher process') { opts[:no_matcher] = true }
    o.on('--host HOST', 'HTTP bind host') { |v| opts[:host] = v }
    o.on('--port PORT', Integer, 'HTTP bind port') { |v| opts[:port] = v }
    o.on('--redis-host HOST', 'Redis host') { |v| opts[:redis_host] = v }
    o.on('--redis-port PORT', Integer, 'Redis port') { |v| opts[:redis_port] = v }
    o.on('--team-size N', Integer) { |v| opts[:team_size] = v }
    o.on('--base-range X', Float) { |v| opts[:base_range] = v }
    o.on('--widen-per-second X', Float) { |v| opts[:widen_per_second] = v }
    o.on('--max-range X', Float) { |v| opts[:max_range] = v }
    o.on('--session-ttl N', Integer) { |v| opts[:session_ttl] = v }
    o.on('--player-ttl N', Integer) { |v| opts[:player_ttl] = v }
  end.parse!(argv)
  opts
end

def build_matchmaker(opts)
  client = Redis.new(host: opts[:redis_host], port: opts[:redis_port], db: 0)
  Matchmaker.new(
    client,
    prefix: PREFIX,
    team_size: opts[:team_size],
    base_range: opts[:base_range],
    widen_per_second: opts[:widen_per_second],
    max_range: opts[:max_range],
    session_ttl: opts[:session_ttl],
    player_ttl: opts[:player_ttl]
  )
end

# Parse an application/x-www-form-urlencoded body into a Hash. CGI.parse was
# removed from Ruby's standard library in Ruby 4. Blank values count as
# missing, and the first value of a repeated field wins.
def parse_form(body)
  out = {}
  URI.decode_www_form(body.to_s).each do |k, v|
    next if v.empty? || out.key?(k)

    raise ArgumentError, "invalid text in #{k}" unless v.valid_encoding?

    out[k] = v
  end
  out
rescue ArgumentError
  {}
end

# Strict number parsing: decimal digits only (no octal, hex or underscores),
# and finite values only.
def parse_int(text)
  s = text.to_s.strip
  raise ArgumentError, "invalid integer: #{text.inspect}" unless s.match?(/\A[+-]?\d+\z/)

  Integer(s, 10)
end

def parse_float(text)
  s = text.to_s.strip
  unless s.match?(/\A[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?\z/)
    raise ArgumentError, "invalid number: #{text.inspect}"
  end

  f = Float(s)
  raise ArgumentError, "number must be finite: #{text.inspect}" unless f.finite?

  f
end

# An optional field: missing, blank and whitespace-only values return nil.
def optional_field(form, key)
  v = form[key].to_s.strip
  v.empty? ? nil : v
end

# ---------------------------------------------------------------- matcher --

# Poll every mode and form sessions until killed.
#
# Several matchers can run at once: the Lua script claims each group
# atomically, so no player lands in two sessions.
def run_matcher(mm)
  pid = SecureRandom.uuid[0, 8]
  matched = 0
  puts "Matcher #{pid} started for modes #{MODES.join(', ')}"
  $stdout.flush
  loop do
    formed_any = false
    MODES.each do |mode|
      while (session = mm.try_match(mode))
        formed_any = true
        matched += 1
        puts "Matcher #{pid}: session #{session[:session_id][0, 8]} (#{mode}) players=#{session[:players]}"
        $stdout.flush
      end
    end
    mm.redis.set(heartbeat_key, JSON.generate('id' => pid, 'sessions_formed' => matched), ex: 5)
    sleep 0.25 unless formed_any
  end
end

# -------------------------------------------------------------- web server --

def state(mm)
  r = mm.redis
  now = Time.now.to_f
  queues = {}
  MODES.each do |mode|
    ids = r.zrange(mm.time_key(mode), 0, 49)
    records = ids.empty? ? [] : r.hmget(mm.players_key(mode), *ids)
    players = ids.zip(records).map do |pid, record|
      f = record ? JSON.parse(record) : {}
      waited = [0.0, now - Float(f.fetch('joined_at', now))].max
      {
        'player_id' => pid, 'name' => f.fetch('name', pid),
        'skill' => Float(f.fetch('skill', 0)), 'waited' => waited.round(1),
        'range' => [mm.max_range, mm.base_range + mm.widen_per_second * waited].min
      }
    end
    queues[mode] = { 'size' => mm.queue_size(mode), 'players' => players }
  end

  sessions = []
  r.scan_each(match: "#{PREFIX}:session:*", count: 200) do |key|
    session = mm.get_session(key.split(':').last)
    next if session.nil?

    session[:ttl] = r.ttl(key)
    sessions << session
  end
  sessions.sort_by! { |s| -s[:created_at] }

  beat = r.get(heartbeat_key)
  {
    'queues' => queues,
    'sessions' => sessions.first(30).map { |s| s.transform_keys(&:to_s) },
    'matcher' => beat ? JSON.parse(beat) : nil,
    'config' => {
      'team_size' => mm.team_size, 'base_range' => mm.base_range,
      'widen_per_second' => mm.widen_per_second, 'max_range' => mm.max_range,
      'session_ttl' => mm.session_ttl, 'player_ttl' => mm.player_ttl
    }
  }
end

def json_response(res, payload, status = 200)
  res.status = status
  res['Content-Type'] = 'application/json'
  res.body = JSON.generate(payload)
end

def require_field(form, key)
  form.fetch(key) { raise KeyError, "missing #{key}" }
end

def handle_post(mm, path, form, res)
  case path
  when '/join'
    player_id = SecureRandom.hex(4)
    # String#[] counts code points, so the cut never splits a character.
    name = form['name'].to_s.strip[0, 30]
    name = "Player-#{player_id}" if name.empty?
    mm.join(player_id, require_field(form, 'mode'), parse_float(require_field(form, 'skill')), name: name)
    json_response(res, 'player_id' => player_id)
  when '/bots'
    count = [parse_int(optional_field(form, 'count') || 6), 50].min
    low = parse_float(optional_field(form, 'low') || 800)
    high = parse_float(optional_field(form, 'high') || 2400)
    mode = require_field(form, 'mode')
    raise ArgumentError, 'low and high are too far apart' unless (high - low).finite?

    count.times do
      pid = SecureRandom.hex(4)
      mm.join(pid, mode, (low + rand * (high - low)).round,
              name: "#{BOT_NAMES.sample}-#{pid[0, 3]}")
    end
    json_response(res, 'added' => [count, 0].max)
  when '/leave'
    json_response(res, 'left' => mm.leave(require_field(form, 'player_id'), require_field(form, 'mode')))
  when '/end'
    json_response(res, 'ended' => mm.end_session(require_field(form, 'session_id')))
  else
    res.status = 404
  end
rescue KeyError, ArgumentError, TypeError => e
  json_response(res, { 'error' => "bad request: #{e.message}" }, 400)
end

HTML_PAGE = <<~'HTML'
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
HTML

def run_web(mm, opts)
  # Bind the port before starting the matcher, so a failed bind leaves no child.
  server = WEBrick::HTTPServer.new(
    BindAddress: opts[:host], Port: opts[:port],
    Logger: WEBrick::Log.new(File::NULL), AccessLog: []
  )
  matcher_pid = nil
  begin
    unless opts[:no_matcher]
      passthrough = ARGV_ORIGINAL.reject { |a| a == '--no-matcher' }
      matcher_pid = Process.spawn(RbConfig.ruby, __FILE__, *passthrough, '--role', 'matcher')
    end

    server.mount_proc('/') do |req, res|
      if req.request_method == 'GET' && ['/', '/index.html'].include?(req.path)
        res['Content-Type'] = 'text/html; charset=utf-8'
        res.body = HTML_PAGE
      elsif req.request_method == 'GET' && req.path == '/state'
        json_response(res, state(mm))
      elsif req.request_method == 'POST'
        handle_post(mm, req.path, parse_form(req.body), res)
      else
        res.status = 404
      end
    end

    puts "Redis matchmaking demo server listening on http://#{opts[:host]}:#{opts[:port]}"
    puts "Using Redis at #{opts[:redis_host]}:#{opts[:redis_port]}"
    puts "Matcher process: #{matcher_pid ? "pid #{matcher_pid}" : 'not started'}"
    $stdout.flush
    %w[INT TERM].each { |sig| trap(sig) { server.shutdown } }
    server.start
  ensure
    stop_child(matcher_pid)
  end
end

def stop_child(pid)
  return unless pid

  begin
    Process.kill('TERM', pid)
  rescue Errno::ESRCH
    nil
  end
  begin
    Process.wait(pid)
  rescue Errno::ECHILD
    nil
  end
end

ARGV_ORIGINAL = ARGV.dup.freeze

def main
  opts = parse_args(ARGV)
  mm = build_matchmaker(opts)
  begin
    mm.redis.ping
  rescue Redis::BaseConnectionError => e
    puts "Cannot reach Redis at #{opts[:redis_host]}:#{opts[:redis_port]}: #{e.message}"
    exit 1
  end

  if opts[:role] == 'matcher'
    begin
      run_matcher(mm)
    rescue Interrupt
      nil
    end
  else
    begin
      run_web(mm, opts)
    rescue Errno::EADDRINUSE, Errno::EACCES => e
      puts "Cannot listen on #{opts[:host]}:#{opts[:port]}: #{e.message}"
      exit 1
    end
  end
end

main if $PROGRAM_NAME == __FILE__
