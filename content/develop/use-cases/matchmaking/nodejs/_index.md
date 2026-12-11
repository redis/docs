---
aliases:
- /develop/use-cases/matchmaking/node-redis
categories:
- docs
- develop
- stack
- oss
- rs
- rc
description: Implement Redis matchmaking in Node.js with node-redis
linkTitle: node-redis example (Node.js)
title: Redis matchmaking with node-redis
weight: 2
---

This guide shows you how to implement a Redis-backed matchmaker in Node.js with [`node-redis`](/content/develop/clients/nodejs/_index.md). It includes a small local Hypertext Transfer Protocol (HTTP) server built with Node's standard `http` module and a matcher that runs as its own process. You can add players, watch sessions form, and let a player leave the queue.

## Overview

Players join a queue for a game mode. A matcher repeatedly asks Redis for a group of compatible players. When it gets one, Redis has already removed those players from the queue and created the session.

In this example:

* Each mode has two sorted sets: one scored by skill and one scored by join time.
* Each mode has one hash that holds its waiting players' details. Each session is a hash with a time to live (TTL).
* The queue sorted sets and the players hash have no TTL. The claim script removes a player who has waited longer than the player time-to-live option, `playerTtl`. Session hashes expire.

## How it works

1. The application calls `mm.join(playerId, mode, skill, { name })`.
2. The helper writes the player's record to the mode's players hash and adds the player to both sorted sets in one transaction.
3. A matcher calls `mm.tryMatch(mode)`.
4. A Lua script takes the longest-waiting player (the *anchor*) from the join-time set.
5. The script computes the anchor's acceptable range: `min(maxRange, baseRange + widenPerSecond * secondsWaited)`.
6. The script selects the players in the skill set whose skill is within that range of the anchor's skill, and takes the `teamSize - 1` who have waited longest.
7. If it finds enough, the script removes the group from both sorted sets and creates the session hash with a TTL. If it doesn't, nothing matches in that call.
8. The application calls `mm.endSession(sessionId)` when the game ends, or lets the TTL remove the session.

If the anchor can't be matched, the call returns without trying a different anchor. This keeps the longest-waiting player at the front, and it means the range for that player keeps widening until a match is possible.

## The matchmaking helper

The `Matchmaker` class wraps the queue operations
([source](https://github.com/redis/docs/blob/main/content/develop/use-cases/matchmaking/nodejs/matchmaking.js)):

```javascript
const { createClient } = require("redis");
const { Matchmaker } = require("./matchmaking");

async function main() {
  const r = createClient({ url: "redis://localhost:6379" });
  await r.connect();
  const mm = new Matchmaker(r, { teamSize: 2, baseRange: 100, widenPerSecond: 10, maxRange: 1000 });

  await mm.join("p1", "ranked", 1500, { name: "Ann" });
  await mm.join("p2", "ranked", 1560, { name: "Bob" });

  const session = await mm.tryMatch("ranked");
  // { session_id: "...", mode: "ranked", players: ["p1", "p2"], created_at: 1760000000.123 }

  await mm.getSession(session.session_id);
  await mm.endSession(session.session_id);

  await mm.leave("p3", "ranked");      // true if p3 was waiting
  await mm.queueSize("ranked");
  await r.quit();
}

main();
```

The methods that take a time accept an optional `now` option (Unix seconds) so you can test the widening range without waiting. If you leave it out, the helper uses the current time. The helper passes `now` to the script, and the script never reads the server clock.

### Data model

```text
mm:queue:{mode}:skill        (sorted set)  player ID -> skill
mm:queue:{mode}:time         (sorted set)  player ID -> join time (Unix seconds)
mm:players:{mode}            (hash)        player ID -> JSON record: name, skill, joined_at
mm:session:{session_id}      (hash, TTL)   mode, players (JSON list), names (JSON list), created_at
```

The helper builds every key from the `prefix` option (default `mm`). The player record and the session lists are stored as JSON (JavaScript Object Notation) text.

The implementation uses:

* [`ZADD`](/content/commands/zadd.md), [`ZREM`](/content/commands/zrem.md), and [`ZCARD`](/content/commands/zcard.md) to manage the queues
* [`ZRANGE`](/content/commands/zrange.md) to read the longest-waiting player
* [`ZRANGEBYSCORE`](/content/commands/zrangebyscore.md) to select players inside the anchor's skill range
* [`HSET`](/content/commands/hset.md), [`HGET`](/content/commands/hget.md), [`HDEL`](/content/commands/hdel.md), and [`HGETALL`](/content/commands/hgetall.md) for player and session records
* [`EXPIRE`](/content/commands/expire.md) on every session hash
* [Lua scripting](/content/develop/programmability/eval-intro.md) ([`EVALSHA`](/content/commands/evalsha.md)) for the claim and leave steps

## Joining the queue

`join()` writes everything in one `MULTI`/`EXEC` transaction, so the queue never holds a player whose record is missing:

```javascript
await this.redis
  .multi()
  .hSet(this.playersKey(mode), playerId, record)
  .zAdd(this.skillKey(mode), { score: skill, value: playerId })
  .zAdd(this.timeKey(mode), { score: now, value: playerId })
  .exec();
```

Joining again replaces the earlier entry and resets the player's wait.

## Claiming a group atomically

The core of the helper is the Lua script that `tryMatch()` runs. This excerpt shows the anchor's range and the skill window
([full script](https://github.com/redis/docs/blob/main/content/develop/use-cases/matchmaking/nodejs/matchmaking.js)):

```lua
local waited = now - joined
if waited < 0 then waited = 0 end
local range = base_range + widen * waited
if range > max_range then range = max_range end

local lo = string.format('%.17g', anchor_skill - range)
local hi = string.format('%.17g', anchor_skill + range)
for _, id in ipairs(redis.call('ZRANGEBYSCORE', skill_key, lo, hi)) do
  ...
end
```

Redis runs the script as a single unit, so two matchers can't claim the same player. The session ID is generated by the client and passed in, so the session key is a declared key.

## Leaving the queue

`leave()` is also a script, so removing a player and deleting the player's record can't interleave with a match:

```javascript
const removed = await this._run(
  LEAVE_SCRIPT,
  [this.skillKey(mode), this.timeKey(mode), this.playersKey(mode)],
  [String(playerId)]
);
return Boolean(removed);
```

It returns `true` only if the player was still waiting. A player who was already matched returns `false`, and the session is unaffected.

## Stale entries

A player expires after waiting `playerTtl` seconds. At the start of every call, the claim script removes each player who has waited that long, along with their record, so a player who disappeared can't be matched. It does this on a call that returns no match too. It also removes a queue entry that it meets and that is missing from one of the sorted sets or from the players hash.

## Prerequisites

* Redis. This example was tested on Redis 8.12 only. The Lua scripts are the same ones the [redis-py example](/content/develop/use-cases/matchmaking/redis-py/_index.md) uses, and its tests pass on Redis 5.0, 6.0, 6.2, 7.0, 7.2, 7.4, and 8.12.
* Node.js. The example was tested with Node.js 23.7.0. It uses `async`/`await`, the `crypto` module, and `crypto.randomUUID()`.
* The `node-redis` client. The example was tested with version 6.4.0, which `package.json` and the install step in [Get the source files](#get-the-source-files) use.

The helper expects a client with default settings and returns IDs as strings.

## Running the demo

### Get the source files

The demo consists of three files. Download them from the [`nodejs` source folder](https://github.com/redis/docs/tree/main/content/develop/use-cases/matchmaking/nodejs) on GitHub, or grab them with `curl`:

```bash
mkdir matchmaking-demo && cd matchmaking-demo
BASE=https://raw.githubusercontent.com/redis/docs/main/content/develop/use-cases/matchmaking/nodejs
curl -O $BASE/matchmaking.js
curl -O $BASE/demoServer.js
curl -O $BASE/package.json
```

Then install dependencies:

```bash
npm install
```

### Start the demo server

From that directory:

```bash
node demoServer.js
```

The server starts the matcher as a separate process. You should see output like this:

```text
Redis matchmaking demo server listening on http://127.0.0.1:8095
Using Redis at localhost:6379
Matcher process: pid 12345
```

Open [http://127.0.0.1:8095](http://127.0.0.1:8095) in a browser. You can:

* Add a player with a name, skill, and mode.
* Add a batch of random players to fill the queues.
* Select **Leave** to remove a waiting player.
* Watch each waiting player's wait time and acceptable range grow, and see sessions appear when the matcher forms them.
* Select **End** to delete a session.

If your Redis server is running elsewhere, use `--redis-host` and `--redis-port`. The `--team-size`, `--base-range`, `--widen-per-second`, `--max-range`, `--session-ttl`, and `--player-ttl` options set the matching `Matchmaker` options.

### Run the matcher separately

`--no-matcher` starts only the web server, and `--role matcher` starts only a matcher. You can run several matchers at once. They all call `tryMatch()`, and the script makes sure each player lands in one session.

```bash
node demoServer.js --no-matcher
node demoServer.js --role matcher
```

Give the matcher the same Redis and `Matchmaker` options as the web server.

## Production usage

### Run matchers as their own processes

The demo matcher loops over the modes, calls `tryMatch()` until it returns `null`, and sleeps briefly when nothing matches. In production, run one or more matchers per mode. Because the claim is atomic, extra matchers add throughput but never duplicate a session.

### Set `playerTtl` above your longest wait

A player who has waited `playerTtl` seconds is dropped from the queue the next time a matcher runs. Set `playerTtl` above the longest time you expect a player to wait. Calling `join()` again resets the wait, so it also refreshes a player you want to keep. Nothing removes expired players while no matcher runs.

### Queue each player in one mode at a time

The claim script makes sure a queue entry is claimed once. It does not stop your application from queuing the same player ID in two modes, or from calling `join()` again after the player was matched. Either one can put the same player in two sessions, so check that a player is not already queued or in a session before you call `join()`.

### Watch the cost of a wide range

The script reads every player inside the anchor's range. Cap that with `maxRange` so a long-waiting player doesn't make each call scan a large part of the queue.

### Use a hash tag in the prefix on Redis Cluster

Every script receives all the keys it touches in `KEYS`, but a script and a transaction still need those keys in one slot on Redis Cluster. Set the prefix to include a hash tag, such as `new Matchmaker(client, { prefix: "{mm}" })`, so every key lands in the same slot. All matchmaking keys then live on one shard. Without the tag, `join()` fails with a cross-slot error. This example was not tested on Redis Cluster with `node-redis`.

### Inspect the queue directly in Redis

```bash
redis-cli ZCARD mm:queue:ranked:time
redis-cli ZRANGE mm:queue:ranked:time 0 4 WITHSCORES
redis-cli HGETALL mm:session:<session-id>
```

## Learn more

This example uses the following Redis commands:

* [`ZADD`](/content/commands/zadd.md), [`ZREM`](/content/commands/zrem.md), [`ZCARD`](/content/commands/zcard.md), [`ZRANGE`](/content/commands/zrange.md), and [`ZRANGEBYSCORE`](/content/commands/zrangebyscore.md) for the queues.
* [`HSET`](/content/commands/hset.md), [`HGETALL`](/content/commands/hgetall.md), and [`DEL`](/content/commands/del.md) for player and session records.
* [`EXPIRE`](/content/commands/expire.md) for automatic cleanup.
* [`EVALSHA`](/content/commands/evalsha.md) for the atomic claim and leave steps.

See the [`node-redis` documentation](/content/develop/clients/nodejs/_index.md) for full client reference.
