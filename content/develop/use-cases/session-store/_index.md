---
categories:
- docs
- develop
- stack
- oss
- rs
- rc
description: Store web sessions in Redis.
hideListLinks: true
linkTitle: Session store
title: Redis session store
weight: 2
---

## When to use a session store

Use a Redis session store when you need to share per-user session state (login context, shopping carts, preferences) across stateless application servers without sticky sessions or database round-trips.

## Why the problem is hard

HTTP is stateless, so you must rely on external state to recognize a returning user between requests.
Some of the obvious approaches have significant drawbacks:

-   **Storing sessions on individual app servers**: this requires
    [sticky routing](https://en.wikipedia.org/wiki/Load_balancing_(computing)#Persistence), which creates
    hot spots and precludes [failover](https://en.wikipedia.org/wiki/Failover).
-   **Moving session reads to a relational database**: this adds 5–20 ms per request. If you have
    thousands of concurrent users then session reads dominate connection pools. This turns every page load
    into a contention point that degrades the primary database for all other workloads.

Sessions need automatic cleanup without external sweep jobs. You will incur
direct business costs (abandoned carts, forced re-authentication, interrupted checkouts) if
you lose sessions, so durability matters more than it does with pure caching.

At operational scale, you also need to run queries against multiple sessions (for example, find all
carts containing a recalled product, count sessions per tenant), which is more complicated than just reading individual sessions.

## What you can expect from a Redis solution

You can:

-   Eliminate sticky sessions so any instance can serve any user behind a load balancer.
-   Expire inactive sessions automatically without cleanup jobs or database sweeps.
-   Update individual session fields without re-serializing the full session.
-   Track sessions across multiple devices per user, including logout-all.
-   Query across active sessions for operational and security tasks without key scanning.
-   Retain session data across deployments and node restarts with configurable durability.

## How Redis supports the solution

In practice, each session is stored as a Redis hash — one hash per session ID — and the key is set to expire automatically so inactive sessions are cleaned up without any external job.

The animation shows a user, Andrew, who logs in to a web app from a browser. The app runs on two
servers, and each request can go to either one. Both servers store sessions in the same Redis database.

{{< use-case-animation name="session-store" >}}

Redis provides the following features that make it a good fit for session storage:

-   [Hashes](/content/develop/data-types/hashes.md) for field-level session access without 
    deserializing an entire session blob.
-   [`EXPIRE`](/content/commands/expire.md) with sliding TTL resets on each request so active 
    sessions stay alive while inactive ones are cleaned up automatically.
-   [Sets](/content/develop/data-types/sets.md) ([`SADD`](/content/commands/sadd.md), 
    [`SMEMBERS`](/content/commands/smembers.md)) to track all sessions per user for multi-device 
    management ([`DEL`](/content/commands/del.md) plus [`SREM`](/content/commands/srem.md) 
    handle explicit logout or logout-all).
-   AOF and RDB [persistence](/content/operate/oss_and_stack/management/persistence.md) to let 
    sessions survive process and node restarts within their expiration window. 
-   Secondary indexing (querying by field values rather than by key) via
    [Redis Search](/content/develop/ai/search-and-query/_index.md) to support
    cross-session queries at runtime (finding affected carts, counting sessions by tenant)
    without key scanning.
-   Sub-millisecond latency on the request path, which is already on the same Redis instance
    in most stacks.

## Ecosystem

The following libraries and frameworks provide Redis session store integrations:

-   **Java**:
    [Spring Session Data Redis](/content/integrate/spring-framework-cache/session.md)
-   **Node.js**: [`connect-redis`](https://www.npmjs.com/package/connect-redis)
    ([express-session](https://www.npmjs.com/package/express-session) store)
-   **Python**: [Flask-Session](/content/integrate/flask/_index.md#store-sessions),
    [django-redis](/content/integrate/django/_index.md#store-sessions)
-   **API gateways**: [Apache APISIX](/content/integrate/apisix/_index.md#other-plugins)
    (the `openid-connect` plugin can store sessions in Redis)

## Code examples to build your own Redis session store

The following guides show how to build a simple Redis-backed session store.
Each guide includes a runnable example to illustrate using the session store with a basic local
web server for each of the following client libraries:

* [redis-py (Python)](/content/develop/use-cases/session-store/redis-py/_index.md)
* [node-redis (Node.js)](/content/develop/use-cases/session-store/nodejs/_index.md)
* [go-redis (Go)](/content/develop/use-cases/session-store/go/_index.md)
* [Jedis (Java)](/content/develop/use-cases/session-store/java-jedis/_index.md)
* [Lettuce (Java)](/content/develop/use-cases/session-store/java-lettuce/_index.md)
* [StackExchange.Redis (C#)](/content/develop/use-cases/session-store/dotnet/_index.md)
* [Predis (PHP)](/content/develop/use-cases/session-store/php/_index.md)
* [redis-rb (Ruby)](/content/develop/use-cases/session-store/ruby/_index.md)
* [redis-rs (Rust)](/content/develop/use-cases/session-store/rust/_index.md)
* [ioredis (Node.js)](/content/develop/use-cases/session-store/ioredis/_index.md)
