---
categories:
- docs
- develop
- stack
- oss
- rs
- rc
description: Allocate waiting players to game sessions by skill and wait time with Redis.
hideListLinks: true
linkTitle: Matchmaking
title: Redis matchmaking
weight: 9
---

## When to use Redis matchmaking

Use Redis matchmaking when you need to hold players in a waiting queue, allocate compatible players to a game session as soon as enough of them are waiting, and track the state of each session until it ends.

## Why the problem is hard

Matchmaking looks like a queue, but the hard part is concurrency. Many players join at the same moment, and each player must end up in exactly one session. A read-then-write approach fails here: two requests both see a full queue, and both try to build a session from the same players. Players then appear in two sessions, or a session starts short.

Two other things make the problem harder than a plain queue:

-   **Players leave.** A player can cancel, disconnect, or close the client while waiting. If the queue keeps the stale entry, the next match includes a player who isn't there.
-   **Compatibility has a cost.** A strict skill match gives fair games but long waits at the edges of the skill range. Loose matching is fast but unfair. You need to tune the trade-off, and ideally widen the acceptable range the longer a player waits.

The usual alternatives each cost something:

-   **A relational database** can protect the queue with row locks or serializable transactions. Every join then becomes a locked read-modify-write, and the contention grows with the number of players who are waiting at once.
-   **An in-process queue** works on one server. Behind a load balancer, each server sees only its own players, so matches are smaller or slower to form.
-   **A message broker** moves messages well, but a broker queue doesn't let you inspect the waiting players, find them by skill, remove one who leaves, or take a group of them in one atomic step.

Session records add one more problem. Players abandon sessions, servers crash, and games end without a final update. Without automatic cleanup, stale session records accumulate.

## What you can expect from a Redis solution

You can:

-   Match players by game mode and skill, with the player who has waited longest matched first.
-   Start a session as soon as enough compatible players are waiting, with every player in exactly one session, even when many matchers run at once.
-   Let players cancel or disconnect without leaving stale entries that distort the next match.
-   Clean up abandoned sessions and stale player records automatically, with no sweeper job.
-   Tune the trade-off between match quality and wait time by widening the acceptable skill range the longer a player waits.
-   Add matchmaking to the Redis deployment that already serves your player sessions or leaderboards, with no extra broker or lock service.

Queue and session data is short-lived. After a failover, the worst case is that some players re-queue, so matchmaking usually needs less durability than data like orders or payments.

## How Redis supports the solution

Each game mode has two [sorted sets](/content/develop/data-types/sorted-sets.md) that hold the IDs of waiting players. One is scored by skill, so you can select the players inside a skill range. The other is scored by join time, so the first member is the player who has waited longest. One [hash](/content/develop/data-types/hashes.md) per mode holds the details of each waiting player, such as the display name, and each session is a hash too. A session has a time to live (TTL), so Redis deletes it automatically. A player expires after waiting longer than a set time, and the claim script removes the expired player the next time it runs.

The step that must be atomic is "check the queue, take a compatible group, and remove it." A [Lua script](/content/develop/programmability/_index.md) runs that whole sequence as one unit on the server:

1.  Take the longest-waiting player, the *anchor*.
2.  Compute the anchor's acceptable skill range from how long the anchor has waited. The range starts at a base value, grows each second, and stops at a maximum.
3.  Look for the other players you need whose skill is inside that range.
4.  If enough players are waiting, remove them from both sorted sets and create the session hash. If not, no session is formed.

Because the script is atomic, a second matcher can't take the same players, and no client-side retries are needed. The alternative is optimistic locking with [`WATCH`](/content/commands/watch.md), [`MULTI`](/content/commands/multi.md), and [`EXEC`](/content/commands/exec.md), which retries when another client changes the watched queue. See [Transactions](/content/develop/using-commands/transactions.md).

Redis provides the following features that make it a good fit for matchmaking:

-   [Sorted sets](/content/develop/data-types/sorted-sets.md) keep the queue ordered twice.
    [`ZADD`](/content/commands/zadd.md) adds a player,
    [`ZCARD`](/content/commands/zcard.md) reports how many are waiting,
    [`ZRANGE`](/content/commands/zrange.md) reads the longest-waiting player,
    [`ZRANGEBYSCORE`](/content/commands/zrangebyscore.md) selects a skill window, and
    [`ZREM`](/content/commands/zrem.md) removes players who are matched or leave.
-   [Hashes](/content/develop/data-types/hashes.md) hold per-player and per-session details, so the queue entries stay small.
    [`EXPIRE`](/content/commands/expire.md) bounds how long a session record lives.
-   [Lua scripting](/content/develop/programmability/eval-intro.md) makes the claim step atomic.

> [!NOTE]
> A script that touches a queue, the players hash, and a session must run on keys in the same hash slot when you use Redis Cluster. See [Multi-key operations](/content/develop/using-commands/multi-key-operations.md) for how to design key names so that related keys share a slot.

## Ecosystem

The following projects are related to matchmaking:

-   **Any language (Kubernetes)**: [Open Match](https://open-match.dev/) is an open source matchmaking framework for games. [Open Match 2](https://open-match.dev/site/v2/overview/), which is in public preview, stores tickets in Redis in production and uses Redis to replicate them between its core instances.
-   **Node.js**: [Colyseus](https://docs.colyseus.io/server/presence) is a multiplayer game server framework with Redis presence and driver packages (`@colyseus/redis-presence` and `@colyseus/redis-driver`) that let several server processes share room data.

## Code examples to build your own Redis matchmaking

The following guides show how to build a simple Redis-backed matchmaker.
Each guide includes a runnable interactive demo for each of the following client libraries:

* [redis-py (Python)](/content/develop/use-cases/matchmaking/redis-py/_index.md)
* [node-redis (Node.js)](/content/develop/use-cases/matchmaking/nodejs/_index.md)
* [go-redis (Go)](/content/develop/use-cases/matchmaking/go/_index.md)
* [Jedis (Java)](/content/develop/use-cases/matchmaking/java-jedis/_index.md)
* [Lettuce (Java)](/content/develop/use-cases/matchmaking/java-lettuce/_index.md)
* [StackExchange.Redis (C#)](/content/develop/use-cases/matchmaking/dotnet/_index.md)
* [Predis (PHP)](/content/develop/use-cases/matchmaking/php/_index.md)
* [redis-rb (Ruby)](/content/develop/use-cases/matchmaking/ruby/_index.md)
* [redis-rs (Rust)](/content/develop/use-cases/matchmaking/rust/_index.md)
