---
aliases:
- /develop/use-cases/matchmaking/go-redis
categories:
- docs
- develop
- stack
- oss
- rs
- rc
description: Implement Redis matchmaking in Go with go-redis
linkTitle: go-redis example (Go)
title: Redis matchmaking with go-redis
weight: 3
---

This guide shows you how to implement a Redis-backed matchmaker in Go with [`go-redis`](/content/develop/clients/go/_index.md). It includes a small local web server built with the Go standard library and a matcher that runs as its own process. You can add players, watch sessions form, and let a player leave the queue.

## Overview

Players join a queue for a game mode. A matcher repeatedly asks Redis for a group of compatible players. When it gets one, Redis has already removed those players from the queue and created the session.

In this example:

* Each mode has two sorted sets: one scored by skill and one scored by join time.
* Each mode has one hash that holds its waiting players' details. Each session is a hash with a time to live (TTL).
* The queue sorted sets and the players hash have no TTL. The claim script removes a player who has waited longer than the player time-to-live option (`WithPlayerTTL`). Session hashes expire.

## How it works

1. The application calls `mm.Join(ctx, playerID, mode, skill, WithName(...))`.
2. The helper writes the player's record to the mode's players hash and adds the player to both sorted sets in one transaction.
3. A matcher calls `mm.TryMatch(ctx, mode)`.
4. A Lua script takes the longest-waiting player (the *anchor*) from the join-time set.
5. The script computes the anchor's acceptable range: the base range plus the widening rate times the seconds waited, capped at the maximum range.
6. The script selects the players in the skill set whose skill is within that range of the anchor's skill, and takes the team size minus one who have waited longest.
7. If it finds enough, the script removes the group from both sorted sets and creates the session hash with a TTL. If it doesn't, nothing matches in that call.
8. The application calls `mm.EndSession(ctx, sessionID)` when the game ends, or lets the TTL remove the session.

If the anchor can't be matched, the call returns without trying a different anchor. This keeps the longest-waiting player at the front, and it means the range for that player keeps widening until a match is possible.

## The matchmaking helper

The `Matchmaker` type wraps the queue operations
([source](https://github.com/redis/docs/blob/main/content/develop/use-cases/matchmaking/go/matchmaking.go)):

```go
rdb := redis.NewClient(&redis.Options{Addr: "localhost:6379"})
mm, err := NewMatchmaker(rdb,
    WithTeamSize(2), WithBaseRange(100), WithWidenPerSecond(10), WithMaxRange(1000))
if err != nil {
    log.Fatal(err)
}

mm.Join(ctx, "p1", "ranked", 1500, WithName("Ann"))
mm.Join(ctx, "p2", "ranked", 1560, WithName("Bob"))

session, _ := mm.TryMatch(ctx, "ranked")
// &Match{SessionID: "...", Mode: "ranked", Players: []string{"p1", "p2"}, CreatedAt: 1760000000.0}
// session is nil if no group formed

mm.GetSession(ctx, session.SessionID)
mm.EndSession(ctx, session.SessionID)

mm.Leave(ctx, "p3", "ranked")      // true if p3 was waiting
mm.QueueSize(ctx, "ranked")
```

`Join` and `TryMatch` accept an optional `AtUnix(now)` (Unix seconds) so you can test the widening range without waiting. If you leave it out, the helper uses the current time. The helper passes `now` to the script, and the script never reads the server clock.

The settings are the `WithTeamSize`, `WithBaseRange`, `WithWidenPerSecond`, `WithMaxRange`, `WithSessionTTL`, and `WithPlayerTTL` options. The TTL options must be whole numbers of at least 1 second. The range options must be finite and not negative. `NewMatchmaker` returns an error otherwise. The Lua excerpt below uses the script's own variable names.

### Data model

```text
mm:queue:{mode}:skill        (sorted set)  player ID -> skill
mm:queue:{mode}:time         (sorted set)  player ID -> join time (Unix seconds)
mm:players:{mode}            (hash)        player ID -> JSON record: name, skill, joined_at
mm:session:{session_id}      (hash, TTL)   mode, players (JSON list), names (JSON list), created_at
```

The helper builds every key from the prefix option, `WithPrefix` (default `mm`). Player records, and the `players` and `names` fields of a session, hold JavaScript Object Notation (JSON).

The implementation uses:

* [`ZADD`](/content/commands/zadd.md), [`ZREM`](/content/commands/zrem.md), and [`ZCARD`](/content/commands/zcard.md) to manage the queues
* [`ZRANGE`](/content/commands/zrange.md) to read the longest-waiting player
* [`ZRANGEBYSCORE`](/content/commands/zrangebyscore.md) to select players inside the anchor's skill range
* [`HSET`](/content/commands/hset.md), [`HGET`](/content/commands/hget.md), [`HDEL`](/content/commands/hdel.md), and [`HGETALL`](/content/commands/hgetall.md) for player and session records
* [`EXPIRE`](/content/commands/expire.md) on every session hash
* [Lua scripting](/content/develop/programmability/eval-intro.md) ([`EVALSHA`](/content/commands/evalsha.md)) for the claim and leave steps

## Joining the queue

`Join` writes everything in one `MULTI`/`EXEC` transaction, so the queue never holds a player whose record is missing:

```go
_, err := m.client.TxPipelined(ctx, func(pipe redis.Pipeliner) error {
    pipe.HSet(ctx, m.playersKey(mode), playerID, record)
    pipe.ZAdd(ctx, m.skillKey(mode), redis.Z{Score: skill, Member: playerID})
    pipe.ZAdd(ctx, m.timeKey(mode), redis.Z{Score: now, Member: playerID})
    return nil
})
```

Joining again replaces the earlier entry and resets the player's wait.

## Claiming a group atomically

The core of the helper is the Lua script that `TryMatch` runs. This excerpt shows the anchor's range and the skill window
([full script](https://github.com/redis/docs/blob/main/content/develop/use-cases/matchmaking/go/matchmaking.go)):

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

`Leave` is also a script, so removing a player and deleting the player's record can't interleave with a match:

```go
removed, err := leaveScript.Run(ctx, m.client,
    []string{m.skillKey(mode), m.timeKey(mode), m.playersKey(mode)}, playerID).Int64()
if err != nil {
    return false, err
}
return removed == 1, nil
```

It returns `true` only if the player was still waiting. A player who was already matched returns `false`, and the session is unaffected.

## Stale entries

A player expires after waiting the number of seconds set with `WithPlayerTTL`. At the start of every call, the claim script removes each player who has waited that long, along with their record, so a player who disappeared can't be matched. It does this on a call that returns no match too. It also removes a queue entry that it meets and that is missing from one of the sorted sets or from the players hash.

## Prerequisites

* Redis. The go-redis port was tested on Redis 8.12 only. The shared Lua scripts pass the [redis-py example](/content/develop/use-cases/matchmaking/redis-py/_index.md)'s tests on Redis 5.0 through 8.12.
* Go 1.26. The port was tested with Go 1.27.2, and `go-redis` v9.24.1 declares `go 1.26.0` in its own `go.mod`.
* The `go-redis` client. The included `go.mod` pins:

  ```text
  require github.com/redis/go-redis/v9 v9.24.1
  ```

  The helper also built and passed its tests with `go-redis` v9.12.0. Other versions weren't tested.

The helper expects a client with default settings and returns IDs as `string`.

## Running the demo

### Get the source files

The demo consists of six files. Download them from the [`go` source folder](https://github.com/redis/docs/tree/main/content/develop/use-cases/matchmaking/go) on GitHub, or grab them with `curl`:

```bash
mkdir matchmaking-demo && cd matchmaking-demo
BASE=https://raw.githubusercontent.com/redis/docs/main/content/develop/use-cases/matchmaking/go
curl -O $BASE/matchmaking.go
curl -O $BASE/demo_server.go
curl -O $BASE/go.mod
curl -O $BASE/go.sum
mkdir -p cmd/demo
curl -o cmd/demo/main.go $BASE/cmd/demo/main.go
```

The helper and the demo server are the `matchmaking` package. `cmd/demo/main.go` is a one-line `main` that calls `matchmaking.RunDemoServer()`, because a `main` package can't share a directory with another package.

### Start the demo server

From that directory:

```bash
go run ./cmd/demo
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

`--no-matcher` starts only the web server, and `--role matcher` starts only a matcher. You can run several matchers at once. They all call `TryMatch`, and the script makes sure each player lands in one session.

```bash
go run ./cmd/demo --no-matcher
go run ./cmd/demo --role matcher
```

Give the matcher the same Redis and `Matchmaker` options as the web server. To start several processes, run `go build -o matchmaking-demo ./cmd/demo` once and start `./matchmaking-demo` with the flags you need.

## Production usage

### Run matchers as their own processes

The demo matcher loops over the modes, calls `TryMatch` until it returns `nil`, and sleeps briefly when nothing matches. In production, run one or more matchers per mode. Because the claim is atomic, extra matchers add throughput but never duplicate a session.

### Set `WithPlayerTTL` above your longest wait

A player who has waited the `WithPlayerTTL` number of seconds is dropped from the queue the next time a matcher runs. Set `WithPlayerTTL` above the longest time you expect a player to wait. Calling `Join` again resets the wait, so it also refreshes a player you want to keep. Nothing removes expired players while no matcher runs.

### Queue each player in one mode at a time

The claim script makes sure a queue entry is claimed once. It does not stop your application from queuing the same player ID in two modes, or from calling `Join(...)` again after the player was matched. Either one can put the same player in two sessions, so check that a player is not already queued or in a session before you call `Join(...)`.

### Watch the cost of a wide range

The script reads every player inside the anchor's range. Cap that with `WithMaxRange` so a long-waiting player doesn't make each call scan a large part of the queue.

### Use a hash tag in the prefix on Redis Cluster

Every script receives all the keys it touches in `KEYS`, but a script and a transaction still need those keys in one slot on Redis Cluster. Set the prefix to include a hash tag, such as `WithPrefix("{mm}")`, so every key lands in the same slot. All matchmaking keys then live on one shard. Without the tag, `Join` fails with a cross-slot error. This example wasn't tested on Redis Cluster with go-redis.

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

See the [`go-redis` documentation](/content/develop/clients/go/_index.md) for full client reference.
