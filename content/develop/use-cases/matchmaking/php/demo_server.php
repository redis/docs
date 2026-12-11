<?php
/**
 * Redis matchmaking demo server.
 *
 * Run this file and visit http://127.0.0.1:8095 to add players, watch sessions
 * form, and let a player leave the queue. The server starts the matcher as a
 * separate process, so the web server never forms a session itself.
 *
 *     php demo_server.php                  # web server + matcher process
 *     php demo_server.php --no-matcher     # web server only
 *     php demo_server.php --role matcher   # matcher only (run several if you like)
 *
 * The web role is a small single-threaded HTTP server built on PHP stream
 * sockets, so one program can take the same command-line flags in both roles.
 * It handles one request at a time, which is enough for the demo.
 */

declare(strict_types=1);

require_once __DIR__ . '/vendor/autoload.php';
require_once __DIR__ . '/Matchmaker.php';

use Predis\Client as PredisClient;

const MODES = ['ranked', 'casual'];
const PREFIX = 'mm-demo';
const BOT_NAMES = ['Ash', 'Birch', 'Cedar', 'Dune', 'Ember', 'Flint', 'Gale', 'Haze', 'Iris', 'Jade',
                   'Kite', 'Lark', 'Moss', 'Nova', 'Onyx', 'Pine', 'Quill', 'Reed', 'Sage', 'Thorn'];
const MAX_BODY_BYTES = 65536;

function heartbeatKey(): string
{
    return PREFIX . ':matcher-heartbeat';
}

/**
 * Parse the command line. A later flag wins over an earlier one, so the web
 * role can append "--role matcher" when it starts the matcher.
 *
 * @param string[] $argv
 * @return array<string, mixed>
 */
function parseArgs(array $argv): array
{
    $args = [
        'role' => 'web', 'no-matcher' => false, 'host' => '127.0.0.1', 'port' => 8095,
        'redis-host' => 'localhost', 'redis-port' => 6379, 'team-size' => 2,
        'base-range' => 100.0, 'widen-per-second' => 10.0, 'max-range' => 1000.0,
        'session-ttl' => 600, 'player-ttl' => 300,
    ];
    $casts = [
        'role' => 'string', 'host' => 'string', 'redis-host' => 'string',
        'port' => 'int', 'redis-port' => 'int', 'team-size' => 'int',
        'session-ttl' => 'int', 'player-ttl' => 'int',
        'base-range' => 'float', 'widen-per-second' => 'float', 'max-range' => 'float',
    ];
    for ($i = 1; $i < count($argv); $i++) {
        $arg = $argv[$i];
        if (!str_starts_with($arg, '--')) {
            usageError("unexpected argument: {$arg}");
        }
        $name = substr($arg, 2);
        $value = null;
        if (str_contains($name, '=')) {
            [$name, $value] = explode('=', $name, 2);
        }
        if ($name === 'no-matcher') {
            $args['no-matcher'] = true;
            continue;
        }
        if (!isset($casts[$name])) {
            usageError("unknown option: --{$name}");
        }
        if ($value === null) {
            if ($i + 1 >= count($argv)) {
                usageError("--{$name} needs a value");
            }
            $value = $argv[++$i];
        }
        if ($casts[$name] === 'int' && filter_var($value, FILTER_VALIDATE_INT) === false) {
            usageError("--{$name} needs a whole number, got '{$value}'");
        }
        if ($casts[$name] === 'float' && !is_numeric($value)) {
            usageError("--{$name} needs a number, got '{$value}'");
        }
        $args[$name] = match ($casts[$name]) {
            'int' => (int) $value,
            'float' => (float) $value,
            default => $value,
        };
    }
    if (!in_array($args['role'], ['web', 'matcher'], true)) {
        usageError("--role must be 'web' or 'matcher'");
    }
    return $args;
}

function usageError(string $message): never
{
    fwrite(STDERR, "Error: {$message}\n");
    fwrite(STDERR, "Options: --role web|matcher, --no-matcher, --host, --port, --redis-host, --redis-port,\n");
    fwrite(STDERR, "         --team-size, --base-range, --widen-per-second, --max-range, --session-ttl, --player-ttl\n");
    exit(2);
}

/**
 * @param array<string, mixed> $args
 */
function buildMatchmaker(array $args): Matchmaker
{
    $client = new PredisClient(['host' => $args['redis-host'], 'port' => $args['redis-port'], 'database' => 0]);
    return new Matchmaker(
        $client,
        prefix: PREFIX,
        teamSize: $args['team-size'],
        baseRange: $args['base-range'],
        widenPerSecond: $args['widen-per-second'],
        maxRange: $args['max-range'],
        sessionTtl: $args['session-ttl'],
        playerTtl: $args['player-ttl'],
    );
}

// ---------------------------------------------------------------- matcher --

/**
 * Poll every mode and form sessions until killed.
 *
 * Several matchers can run at once: the Lua script claims each group
 * atomically, so no player lands in two sessions.
 */
function runMatcher(Matchmaker $mm): never
{
    $pid = bin2hex(random_bytes(4));
    $matched = 0;
    echo "Matcher {$pid} started for modes " . implode(', ', MODES) . "\n";
    while (true) {
        $formedAny = false;
        foreach (MODES as $mode) {
            while (($session = $mm->tryMatch($mode)) !== null) {
                $formedAny = true;
                $matched++;
                echo "Matcher {$pid}: session " . substr($session['session_id'], 0, 8)
                    . " ({$mode}) players=[" . implode(', ', $session['players']) . "]\n";
            }
        }
        $mm->redis->set(heartbeatKey(), json_encode(['id' => $pid, 'sessions_formed' => $matched]), 'EX', 5);
        if (!$formedAny) {
            usleep(250000);
        }
    }
}

// -------------------------------------------------------------- web server --

/**
 * @return array<string, mixed>
 */
function buildState(Matchmaker $mm): array
{
    $r = $mm->redis;
    $now = microtime(true);
    $queues = [];
    foreach (MODES as $mode) {
        $ids = array_map('strval', $r->zrange($mm->timeKey($mode), 0, 49));
        $records = $ids ? $r->hmget($mm->playersKey($mode), $ids) : [];
        $players = [];
        foreach ($ids as $i => $pid) {
            $f = isset($records[$i]) ? (json_decode($records[$i], true) ?: []) : [];
            $waited = max(0.0, $now - (float) ($f['joined_at'] ?? $now));
            $players[] = [
                'player_id' => $pid,
                'name' => $f['name'] ?? $pid,
                'skill' => (float) ($f['skill'] ?? 0),
                'waited' => round($waited, 1),
                'range' => min($mm->maxRange, $mm->baseRange + $mm->widenPerSecond * $waited),
            ];
        }
        $queues[$mode] = ['size' => $mm->queueSize($mode), 'players' => $players];
    }

    $sessions = [];
    $seen = [];
    $cursor = '0';
    do {
        [$cursor, $keys] = $r->scan($cursor, ['MATCH' => PREFIX . ':session:*', 'COUNT' => 200]);
        foreach ($keys as $key) {
            if (isset($seen[$key])) {
                continue;
            }
            $seen[$key] = true;
            $sid = substr($key, strrpos($key, ':') + 1);
            $session = $mm->getSession($sid);
            if ($session === null) {
                continue;
            }
            $session['ttl'] = (int) $r->ttl($key);
            $sessions[] = $session;
        }
    } while ((string) $cursor !== '0');
    usort($sessions, fn ($a, $b) => $b['created_at'] <=> $a['created_at']);

    $beat = $r->get(heartbeatKey());
    return [
        'queues' => $queues,
        'sessions' => array_slice($sessions, 0, 30),
        'matcher' => $beat ? json_decode($beat, true) : null,
        'config' => [
            'team_size' => $mm->teamSize, 'base_range' => $mm->baseRange,
            'widen_per_second' => $mm->widenPerSecond, 'max_range' => $mm->maxRange,
            'session_ttl' => $mm->sessionTtl, 'player_ttl' => $mm->playerTtl,
        ],
    ];
}

/**
 * Return a required, non-empty form field or throw a 400.
 *
 * @param array<string, string> $form
 */
function requiredField(array $form, string $name): string
{
    if (!isset($form[$name]) || $form[$name] === '') {
        throw new InvalidArgumentException("missing field '{$name}'");
    }
    return $form[$name];
}

/**
 * Keep the first $limit Unicode code points of a UTF-8 string. This uses PCRE,
 * so it doesn't need the mbstring extension, and it rejects invalid UTF-8.
 */
function cutCodePoints(string $text, int $limit): string
{
    $chars = preg_split('//u', $text, -1, PREG_SPLIT_NO_EMPTY);
    if ($chars === false) {
        throw new InvalidArgumentException('name must be valid UTF-8');
    }
    return implode('', array_slice($chars, 0, $limit));
}

function numberField(array $form, string $name, float $default = 0.0, bool $required = true): float
{
    if (!$required && (!isset($form[$name]) || trim($form[$name]) === '')) {
        return $default;
    }
    $value = requiredField($form, $name);
    if (!is_numeric(trim($value))) {
        throw new InvalidArgumentException("'{$name}' must be a number");
    }
    return (float) $value;
}

/**
 * @param array<string, string> $form
 * @return array{0: int, 1: string, 2: string}  status, content type, body
 */
function handleRequest(Matchmaker $mm, string $method, string $path, array $form): array
{
    try {
        return routeRequest($mm, $method, $path, $form);
    } catch (Throwable $e) {
        return [500, 'application/json', '{"error":"server error"}'];
    }
}

/**
 * @param array<string, string> $form
 * @return array{0: int, 1: string, 2: string}
 */
function routeRequest(Matchmaker $mm, string $method, string $path, array $form): array
{
    $json = fn (array $payload, int $status = 200): array =>
        [$status, 'application/json', json_encode($payload, JSON_PRESERVE_ZERO_FRACTION | JSON_PARTIAL_OUTPUT_ON_ERROR)];

    if ($method === 'GET') {
        if ($path === '/' || $path === '/index.html') {
            return [200, 'text/html; charset=utf-8', HTML_PAGE];
        }
        if ($path === '/state') {
            return $json(buildState($mm));
        }
        return [404, 'text/plain; charset=utf-8', 'Not found'];
    }
    if ($method !== 'POST') {
        return [405, 'text/plain; charset=utf-8', 'Method not allowed'];
    }

    try {
        switch ($path) {
            case '/join':
                $mode = requiredField($form, 'mode');
                $skill = numberField($form, 'skill');
                $playerId = substr(bin2hex(random_bytes(8)), 0, 8);
                $name = cutCodePoints(trim($form['name'] ?? ''), 30);
                $mm->join($playerId, $mode, $skill, $name !== '' ? $name : "Player-{$playerId}");
                return $json(['player_id' => $playerId]);
            case '/bots':
                $mode = requiredField($form, 'mode');
                $countText = trim($form['count'] ?? '');
                if ($countText !== '' && !preg_match('/^[+-]?[0-9]+$/', $countText)) {
                    throw new InvalidArgumentException("'count' must be a whole number");
                }
                $count = min($countText === '' ? 6 : (int) $countText, 50);
                $low = numberField($form, 'low', 800.0, false);
                $high = numberField($form, 'high', 2400.0, false);
                for ($i = 0; $i < $count; $i++) {
                    $pid = substr(bin2hex(random_bytes(8)), 0, 8);
                    $mm->join($pid, $mode, round($low + (mt_rand() / mt_getrandmax()) * ($high - $low)),
                        BOT_NAMES[array_rand(BOT_NAMES)] . '-' . substr($pid, 0, 3));
                }
                return $json(['added' => $count]);
            case '/leave':
                return $json(['left' => $mm->leave(requiredField($form, 'player_id'), requiredField($form, 'mode'))]);
            case '/end':
                return $json(['ended' => $mm->endSession(requiredField($form, 'session_id'))]);
            default:
                return [404, 'text/plain; charset=utf-8', 'Not found'];
        }
    } catch (InvalidArgumentException $e) {
        return $json(['error' => 'bad request: ' . $e->getMessage()], 400);
    } catch (Throwable $e) {
        return $json(['error' => 'server error: ' . $e->getMessage()], 500);
    }
}

/**
 * Read one HTTP request from a client socket.
 *
 * @param resource $conn
 * @return array{0: string, 1: string, 2: array<string, string>}|null  method, path, form fields
 */
function readRequest($conn): ?array
{
    $requestLine = fgets($conn, 8192);
    if ($requestLine === false) {
        return null;
    }
    $parts = explode(' ', trim($requestLine));
    if (count($parts) < 2) {
        return null;
    }
    $length = 0;
    $badLength = false;
    while (($line = fgets($conn, 8192)) !== false && trim($line) !== '') {
        if (stripos($line, 'content-length:') === 0) {
            $value = trim(substr($line, 15));
            if (!ctype_digit($value) || strlen($value) > 9) {
                $badLength = true;
            } else {
                $length = (int) $value;
            }
        }
    }
    if ($badLength) {
        return [$parts[0], '#bad-request', []];
    }
    if ($length > MAX_BODY_BYTES) {
        return [$parts[0], '#too-large', []];
    }
    $body = '';
    while (strlen($body) < $length) {
        $chunk = fread($conn, $length - strlen($body));
        if ($chunk === false || $chunk === '') {
            break;
        }
        $body .= $chunk;
    }
    if (strlen($body) < $length) {
        // The client closed the connection or timed out before sending the declared body.
        return [$parts[0], '#bad-request', []];
    }
    // The first value of a repeated field wins. parse_str() would keep the last.
    $form = [];
    foreach (explode('&', $body) as $pair) {
        if ($pair === '') {
            continue;
        }
        [$key, $value] = array_pad(explode('=', $pair, 2), 2, '');
        $key = urldecode($key);
        if (!array_key_exists($key, $form)) {
            $form[$key] = urldecode($value);
        }
    }
    return [$parts[0], parse_url($parts[1], PHP_URL_PATH) ?: '/', $form];
}

/**
 * @param resource $conn
 */
function writeResponse($conn, int $status, string $type, string $body): void
{
    $reasons = [200 => 'OK', 400 => 'Bad Request', 404 => 'Not Found', 405 => 'Method Not Allowed',
                413 => 'Payload Too Large', 500 => 'Internal Server Error'];
    $head = "HTTP/1.1 {$status} " . ($reasons[$status] ?? 'OK') . "\r\n"
        . "Content-Type: {$type}\r\nContent-Length: " . strlen($body) . "\r\nConnection: close\r\n\r\n";
    fwrite($conn, $head . $body);
}

/**
 * @param array<string, mixed> $args
 * @param resource $server
 * @param resource|null $matcher
 */
function runWebServer(Matchmaker $mm, array $args, $server, $matcher): void
{
    echo "Redis matchmaking demo server listening on http://{$args['host']}:{$args['port']}\n";
    echo "Using Redis at {$args['redis-host']}:{$args['redis-port']}\n";
    $matcherPid = $matcher ? (proc_get_status($matcher)['pid'] ?? '?') : null;
    echo 'Matcher process: ' . ($matcherPid !== null ? "pid {$matcherPid}" : 'not started') . "\n";

    while (true) {
        $conn = @stream_socket_accept($server, 60);
        if ($conn === false) {
            continue;
        }
        stream_set_timeout($conn, 2);
        try {
            $request = readRequest($conn);
            if ($request !== null) {
                [$method, $path, $form] = $request;
                if ($path === '#bad-request') {
                    writeResponse($conn, 400, 'application/json', '{"error":"bad request: incomplete or invalid request body"}');
                } elseif ($path === '#too-large') {
                    writeResponse($conn, 413, 'text/plain; charset=utf-8', 'Request body too large');
                } else {
                    writeResponse($conn, ...handleRequest($mm, $method, $path, $form));
                }
            }
        } catch (Throwable $e) {
            fwrite(STDERR, 'Request failed: ' . $e->getMessage() . "\n");
        }
        fclose($conn);
    }
}

function main(): void
{
    $args = parseArgs($_SERVER['argv']);
    try {
        $mm = buildMatchmaker($args);
    } catch (InvalidArgumentException $e) {
        usageError($e->getMessage());
    }
    try {
        $mm->redis->ping();
    } catch (Throwable $e) {
        echo "Cannot reach Redis at {$args['redis-host']}:{$args['redis-port']}: {$e->getMessage()}\n";
        exit(1);
    }

    if ($args['role'] === 'matcher') {
        runMatcher($mm);
    }

    // Bind first, so a port that is already in use fails before any matcher starts.
    $server = @stream_socket_server("tcp://{$args['host']}:{$args['port']}", $errno, $errstr);
    if ($server === false) {
        fwrite(STDERR, "Cannot listen on {$args['host']}:{$args['port']}: {$errstr}\n");
        exit(1);
    }

    $matcher = null;
    if (!$args['no-matcher']) {
        $passthrough = array_values(array_filter(array_slice($_SERVER['argv'], 1), fn ($a) => $a !== '--no-matcher'));
        $matcher = proc_open(
            [PHP_BINARY, __FILE__, ...$passthrough, '--role', 'matcher'],
            [0 => STDIN, 1 => STDOUT, 2 => STDERR],
            $pipes
        );
        if ($matcher === false) {
            fwrite(STDERR, "Cannot start the matcher process\n");
            exit(1);
        }
        // Stop the matcher when the web server exits, including on Ctrl+C or SIGTERM.
        register_shutdown_function(function () use ($matcher) {
            proc_terminate($matcher);
            proc_close($matcher);
        });
        if (function_exists('pcntl_async_signals')) {
            pcntl_async_signals(true);
            foreach ([SIGINT, SIGTERM] as $signal) {
                pcntl_signal($signal, function () {
                    echo "\nShutting down...\n";
                    exit(0);
                });
            }
        }
    }
    runWebServer($mm, $args, $server, $matcher);
}

const HTML_PAGE = <<<'HTML'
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
HTML;

main();
