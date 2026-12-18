---
LinkTitle: FastAPI
Title: Redis with FastAPI
alwaysopen: false
categories:
- docs
- integrate
- oss
- rs
- rc
description: Add idiomatic Redis connection management, dependency-injection caching,
  rate limiting, and sessions to FastAPI apps.
group: framework
hideListLinks: false
stack: true
summary: The fastapi-redis-sdk provides automatic connection pooling, dependency-injection
  caching with HTTP-native ETag and Cache-Control support, rate limiting, and server-side
  sessions for FastAPI.
type: integration
weight: 9
---

[FastAPI](https://fastapi.tiangolo.com/) is a modern, high-performance web framework
for building APIs with Python. The official
[fastapi-redis-sdk](https://github.com/redis/fastapi-redis-sdk) integrates Redis with
FastAPI without any boilerplate. It manages connection pools through the application
lifespan and exposes caching as injectable dependencies, including HTTP-native
[`ETag`](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/ETag),
[`304 Not Modified`](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Status/304),
and [`Cache-Control`](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Cache-Control)
support. It also provides distributed [rate limiting](#rate-limiting) and
[server-side sessions](#sessions).

The SDK is built on the [redis-py](/content/develop/clients/redis-py/_index.md) client,
so anything redis-py can do is still available to you alongside the caching helpers.

## Requirements

| Dependency | Supported versions |
|------------|--------------------|
| Python | 3.10 to 3.14 |
| FastAPI | 0.115 or later |
| redis-py | 6.0 or later |
| Pydantic | 2.0 or later |
| Redis server | 7.4 or later |

Rate limiting uses the atomic `INCREX` command when the server supports it (Redis 8.8
or later). On earlier servers, it uses an equivalent Lua script with the same
guarantees, so you don't need to configure anything.

Listing, counting, and revoking [sessions](#sessions) by user, and searching sessions by
attribute, need [Redis Search](/content/develop/ai/search-and-query/_index.md), which is
part of Redis 8.0 and later. Everything else works on Redis 7.4.

You also need a running Redis server. You can run one locally with
[Redis Open Source](/content/operate/oss_and_stack/install/archive/install-redis/_index.md),
use [Docker](https://hub.docker.com/_/redis), or connect to
[Redis Cloud](https://redis.io/cloud/).

## Install and import

Use the following command to install `fastapi-redis-sdk`:

```bash
pip install fastapi-redis-sdk
```

Note that although you install the package as `fastapi-redis-sdk`, you import it as
`redis_fastapi`:

```python
from redis_fastapi import FastAPIRedis
```

## Quick start

Attach Redis to your app with the [fluent builder](https://en.wikipedia.org/wiki/Fluent_interface). The `lifespan()` call hooks into
the [FastAPI lifespan events](https://fastapi.tiangolo.com/advanced/events/) to open a
connection pool at startup and close it cleanly on shutdown. Inject `AsyncRedisDep`
into your `async` endpoints to get a ready-to-use client:

```python
from fastapi import FastAPI
from redis_fastapi import FastAPIRedis, AsyncRedisDep

app = FastAPI()
FastAPIRedis(app).lifespan()

@app.get("/items")
async def get_items(redis: AsyncRedisDep):
    return {"items": await redis.get("items")}
```

The builder wraps any existing lifespan, so multiple libraries can register their own
startup and shutdown logic without conflicting.

## Configuration

All settings are read from environment variables prefixed with `REDIS_`, or from a
`.env` file in your project root. The simplest setup is a single connection URL:

```bash
export REDIS_URL=redis://user:pass@host:6379/0
```

Alternatively, you can configure individual fields:

```bash
export REDIS_HOST=redis.example.com
export REDIS_PORT=6380
export REDIS_PASSWORD=secret
```

When `REDIS_URL` is set, it takes precedence over the individual connection fields.
The most commonly used variables are described in the table below:

| Variable | Default | Description |
|----------|---------|-------------|
| `REDIS_URL` | - | Full Redis URL (takes precedence over the fields below) |
| `REDIS_HOST` | `localhost` | Redis host |
| `REDIS_PORT` | `6379` | Redis port |
| `REDIS_PASSWORD` | - | Redis password (stored securely as a Pydantic `SecretStr`) |
| `REDIS_SSL` | `false` | Enable TLS (or use a `rediss://` URL) |
| `REDIS_CLUSTER` | `false` | Enable [OSS Cluster mode](#cluster-mode) |
| `REDIS_SENTINEL` | `false` | Enable [Sentinel mode](#sentinel-mode) |
| `REDIS_PREFIX` | `rf` | Global prefix applied to all keys |
| `REDIS_DEFAULT_TTL` | `0` | Default cache TTL in seconds (`0` = no expiry) |
| `REDIS_MAX_CONNECTIONS` | - | Maximum pooled connections |

Configuration is validated with [Pydantic Settings](https://docs.pydantic.dev/latest/concepts/pydantic_settings/),
so invalid values (for example, a port outside 1–65535) fail fast at startup. For the
full environment-variable reference, TLS options, and programmatic configuration, see
the [SDK configuration guide](https://redis.github.io/fastapi-redis-sdk/latest/guide/configuration/).

## Deploy to FastAPI Cloud

[FastAPI Cloud](https://fastapicloud.com/) has a built-in
[Redis Cloud integration](https://fastapicloud.com/docs/integrations/redis-integration/).
When you connect a Redis Cloud database to your app, FastAPI Cloud sets the connection
string as the `REDIS_URL` environment variable. The SDK reads that variable by default,
so you don't need any other configuration.

First, connect your Redis Cloud account to your FastAPI Cloud team. You only do this once:

1. In the FastAPI Cloud dashboard, open **Integrations** in your team sidebar and select
   **Connect** on the Redis Cloud integration.
1. Choose **Google** or **GitHub** as your identity provider, then authorize FastAPI Cloud
   on Redis Cloud.

Then connect a database to your app:

1. In your app's details, open the **Integrations** tab and select **Connect Integration**.
1. Select the Redis Cloud integration.
1. Choose a subscription, or create a free database. You can create a free database only
   if your Redis Cloud account has no Essentials subscription.
1. Choose a database. FastAPI Cloud skips this step for Essentials subscriptions. The
   database must be active.
1. Review the selection and connect. Select **Connect and Redeploy** to redeploy the app
   immediately.

> [!NOTE]
> FastAPI Cloud lets you change the variable name when you connect a database, for
> example to `REDIS_CLOUD_URL`. The SDK reads `REDIS_URL` by default, so keep the default
> name unless you configure the SDK differently.

To tune other settings, set them as environment variables with the
`fastapi cloud env` command:

```bash
fastapi cloud env set REDIS_PREFIX myapp
fastapi cloud env set REDIS_DEFAULT_TTL 600
```

For the other ways to set variables, see
[Environment variables](https://fastapicloud.com/docs/builds-and-deployments/environment-variables)
in the FastAPI Cloud docs.

## Caching

Enable caching by adding `.caching()` to the builder chain. The SDK then offers two
complementary approaches that share the same connection pool:

| Approach | Best for |
|----------|----------|
| `cache()`, `cache_evict()`, `cache_put()` | Most endpoints — read, invalidate, and write-through |
| `CacheBackend` | Complex invalidation, conditional or dynamic caching |

### Dependency-injection factories

`cache()`, `cache_evict()`, and `cache_put()` are
[dependency](https://fastapi.tiangolo.com/tutorial/dependencies/) factories you attach
to a route. Because all three share the same `key_builder`, a `GET`, `DELETE`, and
`PUT` on the same path target the exact same cache key:

```python
from fastapi import Depends, FastAPI
from redis_fastapi import FastAPIRedis, cache, cache_evict, cache_put, default_key_builder

app = FastAPI()
FastAPIRedis(app).lifespan().caching()

# READ - cache the GET response for 5 minutes
@app.get("/products/{product_id}", dependencies=[Depends(cache(ttl=300, eviction_group="products"))])
async def get_product(product_id: int):
    return await db.get_product(product_id)

# INVALIDATE - evict the cached entry when the product is deleted
@app.delete(
    "/products/{product_id}",
    dependencies=[Depends(cache_evict(eviction_group="products", key_builder=default_key_builder))],
)
async def delete_product(product_id: int):
    await db.delete(product_id)

# WRITE-THROUGH - refresh the cache so the next GET is a HIT
@app.put(
    "/products/{product_id}",
    dependencies=[Depends(cache_put(eviction_group="products", key_builder=default_key_builder, ttl=300))],
)
async def replace_product(product_id: int, body: Product):
    return await db.update(product_id, body)
```

Cached responses include an `X-Redis-Cache` header (`HIT`, `MISS`, or `BYPASS` when the
response was served but not stored) along with `Cache-Control` and `ETag` headers. If the
response body depends on the user's session, pass `vary_on_session=True` to `cache()`.

The example below drives a cached endpoint with FastAPI's
[`TestClient`](https://fastapi.tiangolo.com/reference/testclient/) so you can see the
`MISS` → `HIT` → eviction cycle, plus the HTTP caching headers, in action:

{{< clients-example set="fastapi_tutorial" step="cache_hit_miss" lang_filter="Python" description="Foundational: cache a GET response so the first request is a MISS and the next is served from Redis as a HIT" difficulty="beginner" />}}

Evicting a resource clears its cached entry, so the following read is a `MISS` again:

{{< clients-example set="fastapi_tutorial" step="cache_evict" lang_filter="Python" description="Invalidate a cached entry so the next read recomputes the response" difficulty="beginner" buildsUpon="cache_hit_miss" />}}

### What `cache()` stores

`cache()` stores text responses only: JSON, plain text, HTML, CSV, XML, and
JavaScript. Binary responses such as images and PDFs, responses with no `Content-Type`,
and bodies over 10 MiB are never stored. The client still receives the full response,
marked `X-Redis-Cache: BYPASS`, and the SDK logs the reason once per route.

Don't put `cache()` on a route that returns a `StreamingResponse`. The SDK must read the
whole body before it can store it, so the client receives nothing until the stream ends.

If Redis is unreachable, `cache()` logs the error and still returns the endpoint's
response.

### Cache keys

A cache key consists of the prefix, a short `c` segment, the eviction group in braces, the
percent-encoded path, and the sorted query parameters. For example, `GET /items?z=2&a=1`
in the `products` group builds `rf:c:{products}:items:a=1&z=2`. Two requests that the
router can tell apart never share a key: `/items/page=2` and `/items?page=2` build
different keys, as do `/items/a:b` and `/items/a/b`. Repeated query parameters keep their
order. The SDK escapes glob characters in an eviction group name, so evicting the group
`a*` removes only that group.

### CacheBackend for full control

For conditional caching, cascade invalidation, dynamic TTLs, or caching intermediate
results, inject `CacheBackendDep` and call its `get`/`set`/`delete`/`has`/`delete_group`
methods directly. Values are serialized to and from JSON automatically:

```python
from redis_fastapi import CacheBackendDep

@app.get("/dashboard/{user_id}")
async def dashboard(user_id: int, cache: CacheBackendDep):
    cached = await cache.get(f"stats:{user_id}", eviction_group="dashboard")
    if cached is not None:
        return cached
    result = await compute_dashboard(user_id)
    await cache.set(f"stats:{user_id}", result, ttl=300, eviction_group="dashboard")
    return result
```

See the [SDK caching guide](https://redis.github.io/fastapi-redis-sdk/latest/guide/caching/)
for detailed patterns and best practices.

## HTTP caching

Responses cached with the DI factories carry standard HTTP caching headers, so clients
and proxies can revalidate cheaply. The SDK sets `Cache-Control` from the entry's TTL
and emits a weak `ETag`; when a client returns that tag in an `If-None-Match` header,
the server responds with `304 Not Modified` and no body:

{{< clients-example set="fastapi_tutorial" step="http_caching" lang_filter="Python" description="Use ETag and Cache-Control headers so a revalidation request returns 304 Not Modified" difficulty="intermediate" buildsUpon="cache_hit_miss" />}}

## Rate limiting

Add `.rate_limiting()` to the builder chain, then attach the `rate_limit()` dependency
to a route. Counters for the rate limiters are stored in Redis, so the limits hold across
every worker and pod. Stack two limits to cap both bursts and sustained traffic.
Give each a distinct `scope` so their counters stay independent. The example below uses
a deliberately low limit so that the third request is rejected:

{{< clients-example set="fastapi_tutorial" step="rate_limit" lang_filter="Python" description="Foundational: stack a burst limit and a sustained limit on one route and see the third request rejected with 429" difficulty="beginner" />}}

By default, a limit is incremented by one for each client IP. A request that exceeds either limit gets a
`429 Too Many Requests` response with a `Retry-After` header, and every response carries
`X-RateLimit-Limit`, `X-RateLimit-Remaining`, and `X-RateLimit-Reset` headers.

To apply one limit to every route, pass `global_rate` to the builder, for example
`.rate_limiting(global_rate="1000/minute")`. Per-route limits stack on top of it, and a
request must pass both.

If Redis is unreachable, the limiter fails open: it allows the request and logs a
warning. Set `REDIS_RATE_LIMIT_FAIL_CLOSED=true` to reject requests instead.

### Run behind a proxy

The default identifier is the client address that the ASGI (Asynchronous Server Gateway
Interface) server reports. It never reads `X-Forwarded-For`, because clients can forge
that header. Behind a load balancer, every client then shares one counter unless your
server passes on the real client address. With Uvicorn, trust only your proxies:

```bash
uvicorn app:app --proxy-headers --forwarded-allow-ips="10.0.0.0/8"
```

Don't set `--forwarded-allow-ips="*"`. It trusts the header from any peer and lets
clients evade their own limits. If your server has no proxy-header support, pass your
own `identifier` function to `rate_limit()`.

See the [SDK rate limiting guide](https://redis.github.io/fastapi-redis-sdk/latest/guide/rate-limiting/)
for custom identifiers, an app-wide limiter, custom `429` responses, and the behavior
when Redis is unreachable.

## Sessions

Add `.sessions()` to the builder chain to keep session data in Redis. The cookie holds
only an opaque session ID, and Redis enforces both an idle timeout and an absolute
timeout. Inject `SessionDep` to read and write the session, and add `valid_session()` to
return `401` when a request has no live session:

{{< clients-example set="fastapi_tutorial" step="sessions" lang_filter="Python" description="Foundational: store a user ID in a Redis-backed session and require a live session on a route" difficulty="beginner" />}}

Changing the signed-in user rotates the session ID automatically. `request.session`
also works, so code written for Starlette's `SessionMiddleware` runs unchanged. See the
[SDK sessions guide](https://redis.github.io/fastapi-redis-sdk/latest/guide/sessions/) for
timeouts, sign-out everywhere, CSRF (cross-site request forgery) protection, and
encryption.

Each session attribute is its own field in a Redis hash. To expire one attribute before
the session ends, call `session.set(name, value, ttl=<seconds>)`. To list, count, or
revoke sessions, use methods such as `list_for_subject`, `list_active`, `revoke_all`, and
`revoke_idle`. These methods need [Redis Search](#requirements). On Redis 7.4 they raise
`SessionSearchUnavailableError`.

Sessions have two constraints to plan for:

- **Eviction policy:** A session store isn't a cache. Under the `allkeys-lru`,
  `allkeys-lfu`, or `allkeys-random` [eviction policies](/content/develop/reference/eviction/index.md),
  Redis can evict live sessions and sign users out with no log entry. Use
  `volatile-ttl` or `noeviction`, or give sessions their own database or instance.
- **WebSockets:** Sessions cover HTTP requests only. Don't use `SessionDep` in a
  WebSocket handler. Authenticate during the HTTP handshake instead.

If Redis is unreachable, a failed session read returns an empty session, so the user
will appear to be signed out. A failed write raises `SessionStoreError`. Set
`session_fail_closed=True` to fail reads with an error as well.

## Redis Streams and agent tasks

Add `.streams()` to the builder chain to serve any [Redis Stream](/content/develop/data-types/streams/_index.md)
as a server-sent events (SSE) response. The producer is anything that runs `XADD`, in any
language, and the SDK never trims the stream. Each event's `id:` is its stream entry ID.
A client that reconnects with `Last-Event-ID` receives only the entries it missed. Inject
`StreamsDep` and return `sse()`:

```python
from fastapi import FastAPI, Request
from redis_fastapi import FastAPIRedis, StreamsDep

app = FastAPI()
FastAPIRedis(app).lifespan().streams()

@app.get("/users/{user_id}/notifications")
async def notifications(user_id: str, request: Request, streams: StreamsDep):
    # Check that the caller may read this user's stream first.
    return await streams.sse(
        streams.key("notify", user_id), request=request,
        start="last", if_missing="wait",
    )
```

A worker then writes entries with `XADD rf:x:notify:<user-id> * event mention data '{"from":"ana"}'`.
The SDK has no access control, so authorize the stream key yourself before you return `sse()`.

Add `.tasks()` for an agent task that streams its output, survives a client disconnect,
can be cancelled from any process, and can pause for user input. `TasksDep` provides
`send()`, `sse()`, `get_task()`, and `cancel()`. Task events use the data model of the
[Agent2Agent (A2A)](https://a2a-protocol.org/latest/specification/) protocol, but the SDK
doesn't implement A2A's endpoints. See the
[SDK streams guide](https://redis.github.io/fastapi-redis-sdk/latest/guide/streams/) and
[SDK agent tasks guide](https://redis.github.io/fastapi-redis-sdk/latest/guide/tasks/)
for readers, cursors, cancellation, and agent SDK recipes.

Streams and tasks work on Redis 7.4 and later, on standalone, Cluster, and Sentinel
deployments. The SDK uses newer commands when the server supports them: `HGETEX` on
Redis 8.0, `XADD ... IDMP` on Redis 8.6, and `XREAD ... MAXSIZE` on Redis 8.10.

## Test your app

The SDK works with FastAPI's `dependency_overrides`, so you can replace the Redis client
in tests without patching. This example uses
[fakeredis](https://pypi.org/project/fakeredis/):

{{< clients-example set="fastapi_tutorial" step="testing" lang_filter="Python" description="Intermediate: replace the Redis client with an in-memory fake using dependency_overrides so tests need no server" difficulty="intermediate" />}}

## Cluster mode

To work with an [OSS Cluster](/content/operate/oss_and_stack/management/scaling.md),
set `REDIS_CLUSTER=true` and point `REDIS_URL` at the cluster nodes:

```bash
export REDIS_CLUSTER=true
export REDIS_URL=redis://node1:6379,node2:6379,node3:6379
```

In cluster mode, `AsyncRedisDep` yields an `AsyncRedisCluster` client.

## Sentinel mode

To connect through [Redis Sentinel](/content/operate/oss_and_stack/management/sentinel.md),
set `REDIS_SENTINEL=true` and list the Sentinels instead of setting `REDIS_URL`. The SDK
asks the Sentinels for the address of the current primary, and asks again after a
failover:

```bash
export REDIS_SENTINEL=true
export REDIS_SENTINEL_NODES=sentinel1:26379,sentinel2:26379,sentinel3:26379
export REDIS_SENTINEL_MASTER_NAME=mymaster
```

Your application code doesn't change. `AsyncRedisDep` yields a standard `AsyncRedis`
client connected to the current primary. Sentinel mode can't be combined with
`REDIS_CLUSTER` or `REDIS_URL`. If the Sentinels require authentication, set
`REDIS_SENTINEL_USERNAME` and `REDIS_SENTINEL_PASSWORD`.

## Observability

The SDK can emit [OpenTelemetry](https://opentelemetry.io/) spans and metrics for every
cache operation. Telemetry is opt-in and a zero-cost no-op when disabled. Install the
optional dependency and enable it on the builder:

```bash
pip install fastapi-redis-sdk[otel]
```

```python
FastAPIRedis(app).lifespan().caching().otel()
```

Calling `.otel()` on the builder is what activates the cache telemetry. To also emit
redis-py's low-level command spans and connection-pool metrics, set
`REDIS_OTEL_REDIS_ENABLED=true`. See the
[SDK configuration guide](https://redis.github.io/fastapi-redis-sdk/latest/guide/configuration/#opentelemetry)
for the full list of spans and metrics that are emitted.

## Upgrade to 0.10.0

Version 0.10.0 changes the layout of the keys that the SDK builds. It doesn't read keys
that an earlier version stored, so an upgrade has these effects:

- The default prefix changes from `redis:fastapi` to `rf`, and each kind of key gets a
  short segment: `rf:c:` for cache entries, `rf:r:` for rate-limit counters, `rf:s:` for
  sessions. Setting `REDIS_PREFIX=redis:fastapi` doesn't restore the old keys, because
  the segments changed as well.
- Sessions use a new layout, so users are signed out.
- Rate-limit counters restart, and the cache starts cold.
- Cache entries that an earlier version stored with `ttl=0` never expire. Delete them
  with `redis-cli --scan --pattern 'redis:fastapi:*' | xargs redis-cli unlink`.

The cache key fixes also change the keys for some paths and query strings, so those
entries miss once after the upgrade.

## More information

- [fastapi-redis-sdk on GitHub](https://github.com/redis/fastapi-redis-sdk)
- [fastapi-redis-sdk documentation](https://redis.github.io/fastapi-redis-sdk/)
- [fastapi-redis-sdk on PyPI](https://pypi.org/project/fastapi-redis-sdk/)
- [redis-py client documentation](/content/develop/clients/redis-py/_index.md)
- [FastAPI documentation](https://fastapi.tiangolo.com/)
