---
categories:
- docs
- develop
- stack
- oss
- rs
- rc
description: Enforce request quotas across distributed services with Redis
hideListLinks: true
linkTitle: Rate limiter
title: Redis rate limiter
weight: 1
---

## When to use a Redis rate limiter

Use a Redis rate limiter when you need to enforce per-user, per-API, or per-tenant request quotas consistently across distributed service instances.

## Why the problem is hard

APIs and services get overloaded by traffic spikes, abusive clients, or misconfigured integrations. Without rate limiting, downstream systems — databases, third-party APIs, LLM providers, payment gateways — become unavailable or generate unbounded costs.

Local per-process counters break behind load balancers: the same client bypasses limits by hitting different instances. The rate limiter needs a centralized store fast enough to sit on the request path without adding meaningful latency.

## What you can expect from a Redis solution

You can:

-   Enforce quotas per user, IP, API key, tenant, or model across all instances.
-   Run fixed window, sliding window, and token bucket algorithms on a single Redis deployment.
-   Add a synchronous rate check to any gateway or service on the request path.
-   Protect downstream systems from overload without adding meaningful latency.

## How Redis supports the solution

In practice, a Redis rate limiter is a single shared store that every service instance queries on every request, returning an allow/deny decision in sub-millisecond time. Counters live behind keys scoped to the dimension you are limiting on (user, IP, API key, tenant, model), and time windows are cleaned up by Redis itself.

Redis provides the following features that make it a good fit for rate limiting:

-   [`INCR`](/content/commands/incr.md) and [`EXPIRE`](/content/commands/expire.md)
    give you atomic fixed-window counters with automatic time-window cleanup.
-   [Hashes](/content/develop/data-types/hashes.md),
    [sorted sets](/content/develop/data-types/sorted-sets.md), and
    [strings](/content/develop/data-types/strings/_index.md) cover the data shapes needed for
    sliding window and token bucket algorithms.
-   Hash field expiration in Redis 8
    ([`HEXPIRE`](/content/commands/hexpire.md)) further simplifies time-bound
    rate limiting at the field level.
-   [Lua scripting](/content/develop/programmability/eval-intro.md) with
    [`EVAL`](/content/commands/eval.md) keeps the read-decide-update cycle atomic, so
    concurrent requests cannot double-spend tokens or lose counter updates.
-   Sub-millisecond latency means the rate check sits on the synchronous request path
    without adding meaningful delay, even at millions of requests per second.
-   [Active-Active replication](/content/operate/rs/databases/active-active/_index.md)
    provides CRDT-based global consistency for rate limits enforced across regions.

## Ecosystem

The following libraries and frameworks provide Redis-backed rate limiting:

-   **Node.js**:
    [rate-limiter-flexible](https://github.com/animir/node-rate-limiter-flexible),
    [express-rate-limit](https://github.com/express-rate-limit/express-rate-limit)
    (with a Redis store)
-   **Python**: [limits](https://limits.readthedocs.io/),
    plus custom implementations on top of [redis-py](https://redis.readthedocs.io/)
-   **Go**: [go-redis/redis_rate](https://github.com/go-redis/redis_rate)
-   **API gateways**:
    [Apache APISIX](/content/integrate/apisix/_index.md),
    [Kong](/content/integrate/kong/_index.md), and
    [Envoy](/content/integrate/envoy/_index.md)
    use Redis for distributed rate limiting, and
    [OpenResty](/content/integrate/openresty/_index.md) (NGINX with Lua) can do the same
-   **LLM routing**: the [LiteLLM](/content/integrate/litellm/_index.md) router counts
    requests and tokens per model deployment in Redis, so several processes share one limit

## Code examples to build your own Redis rate limiter

The following guides show how to build a token bucket rate limiter with Redis and Lua scripts.
Each guide includes a runnable interactive demo for each of the following client libraries:

* [redis-py (Python)](/content/develop/use-cases/rate-limiter/redis-py/_index.md)
* [node-redis (Node.js)](/content/develop/use-cases/rate-limiter/nodejs/_index.md)
* [go-redis (Go)](/content/develop/use-cases/rate-limiter/go/_index.md)
* [Jedis (Java)](/content/develop/use-cases/rate-limiter/java-jedis/_index.md)
* [Lettuce (Java)](/content/develop/use-cases/rate-limiter/java-lettuce/_index.md)
* [StackExchange.Redis (C#)](/content/develop/use-cases/rate-limiter/dotnet/_index.md)
* [Predis (PHP)](/content/develop/use-cases/rate-limiter/php/_index.md)
* [redis-rb (Ruby)](/content/develop/use-cases/rate-limiter/ruby/_index.md)
* [redis-rs (Rust)](/content/develop/use-cases/rate-limiter/rust/_index.md)
* [ioredis (Node.js)](/content/develop/use-cases/rate-limiter/ioredis/_index.md)
