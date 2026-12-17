---
categories:
- docs
- develop
- stack
- oss
- rs
- rc
description: Build ranked leaderboards with Redis sorted sets and user metadata
hideListLinks: true
linkTitle: Leaderboard
title: Redis leaderboard
weight: 3
---

## When to use a Redis leaderboard

Use a Redis leaderboard when you need to rank entities — players, products, sellers, stocks — by a score that changes continuously and serve those rankings to users in real time.

## Why the problem is hard

Computing a single entity's rank in a relational database requires an `ORDER BY` across the full table — O(N) at best — and at millions of rows this pushes query time into seconds. Caching the result doesn't help because scores change on every user action, so any TTL-based cache is immediately stale or triggers thundering-herd refreshes on expiry.

Local in-process data structures break behind load balancers because no single instance holds the complete ranking. A dedicated OLAP or leaderboard service could solve the ranking problem but adds operational overhead for what is fundamentally a single sorted data structure.

This use case is also distinct from [Redis Streams](/content/develop/data-types/streams/_index.md) (which record event history but don't maintain ranked state) and from the probabilistic [Top-K](/content/develop/data-types/probabilistic/top-k.md) data structure (which approximates heavy hitters but cannot return exact ranks or neighborhood queries).

## What you can expect from a Redis solution

You can:

-   Show any user their exact global rank and the neighbors immediately above and below them, updated on every score change.
-   Serve top-N pages to thousands of concurrent readers without degrading write performance.
-   Run daily, weekly, and monthly boards that create and expire themselves automatically.
-   Aggregate time-windowed boards into composite rankings without application-side sorting.
-   Support millions of ranked members in roughly 500 MB of RAM.
-   Add leaderboard functionality to an existing deployment without provisioning new infrastructure.

## How Redis supports the solution

In practice, the leaderboard is stored as a Redis sorted set — one key per board — with members keyed by entity ID and scored by the value you want to rank on. A companion hash per entity holds metadata (name, avatar, tier) so the sorted set stays lightweight.

{{< use-case-animation name="leaderboard" >}}

Redis provides the following features that make it a good fit for leaderboards:

-   [Sorted sets](/content/develop/data-types/sorted-sets.md) maintain rank order automatically, with
    [`ZADD`](/content/commands/zadd.md), [`ZRANGE`](/content/commands/zrange.md), and
    [`ZREVRANK`](/content/commands/zrevrank.md) all running in O(log N) regardless of set size.
-   [`ZINCRBY`](/content/commands/zincrby.md) updates scores atomically in place — no
    read-modify-write cycle and no cache invalidation.
-   [`ZRANGE`](/content/commands/zrange.md) with `REV` and `LIMIT` serves both top-N and
    "around me" neighborhood queries in a single command.
-   [`EXPIRE`](/content/commands/expire.md) on a per-window key cleans up daily, weekly,
    and monthly boards automatically, and
    [`ZUNIONSTORE`](/content/commands/zunionstore.md) aggregates windows without
    application-level coordination.
-   [Hashes](/content/develop/data-types/hashes.md) store entity metadata so the sorted set
    stays small and fast.
-   Sub-millisecond latency on reads and writes means the leaderboard sits on the request path
    without adding meaningful delay. If Redis is already in the stack, the leaderboard adds zero
    marginal infrastructure.

## Ecosystem

The following libraries and frameworks provide Redis sorted set integrations suitable for leaderboards:

-   **Java**:
    [Spring Data Redis (`ZSetOperations`)](/content/integrate/spring-framework-cache/data-structures.md)
-   **Python**: [redis-py](https://redis.readthedocs.io/),
    [redis-om-python](https://github.com/redis/redis-om-python)
-   **Node.js**: [ioredis](https://github.com/redis/ioredis),
    [node-redis](https://github.com/redis/node-redis)
-   **Infrastructure**: [Redis Cloud](/content/operate/rc/_index.md)
    (Active-Active for multi-region with conflict-free replicated sorted sets)
-   **Java**: [Redisson](https://redisson.pro/docs/data-and-services/collections/#scoredsortedset)
    (`RScoredSortedSet`).

## Code examples to build your own Redis leaderboard

The following guides show how to build a simple Redis-backed leaderboard.
Each guide includes a runnable interactive demo for each of the following client libraries:

* [redis-py (Python)](/content/develop/use-cases/leaderboard/redis-py/_index.md)
* [node-redis (Node.js)](/content/develop/use-cases/leaderboard/nodejs/_index.md)
* [go-redis (Go)](/content/develop/use-cases/leaderboard/go/_index.md)
* [Jedis (Java)](/content/develop/use-cases/leaderboard/java-jedis/_index.md)
* [Lettuce (Java)](/content/develop/use-cases/leaderboard/java-lettuce/_index.md)
* [StackExchange.Redis (C#)](/content/develop/use-cases/leaderboard/dotnet/_index.md)
* [Predis (PHP)](/content/develop/use-cases/leaderboard/php/_index.md)
* [redis-rb (Ruby)](/content/develop/use-cases/leaderboard/ruby/_index.md)
* [redis-rs (Rust)](/content/develop/use-cases/leaderboard/rust/_index.md)
* [ioredis (Node.js)](/content/develop/use-cases/leaderboard/ioredis/_index.md)
