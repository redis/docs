---
aliases:
- /data-types/hashes/
- /manual/data-types/hashes/
- /develop/data-types/hash/
categories:
- docs
- develop
- stack
- oss
- rs
- rc
- oss
- kubernetes
- clients
description: 'Introduction to Redis hashes

  '
linkTitle: Hashes
title: Redis hashes
weight: 50
---

{{< command-group group="hash" title="Hash command summary" show_link=true >}}

Redis hashes are record types structured as collections of field-value pairs.
You can use hashes to represent basic objects and to store groupings of counters, among other things.

{{< data-type-animation type="hash" >}}

## Examples

{{< clients-example set="hash_tutorial" step="set_get_all" description="Foundational: Set and retrieve hash fields using HSET and HGET (overwrites existing field values)" >}}
> HSET bike:1 model Deimos brand Ergonom type 'Enduro bikes' price 4972
(integer) 4
> HGET bike:1 model
"Deimos"
> HGET bike:1 price
"4972"
> HGETALL bike:1
1) "model"
2) "Deimos"
3) "brand"
4) "Ergonom"
5) "type"
6) "Enduro bikes"
7) "price"
8) "4972"

{{< /clients-example >}}

While hashes are handy to represent *objects*, actually the number of fields you can
put inside a hash has no practical limits (other than available memory), so you can use
hashes in many different ways inside your application.

The command [`HSET`](/content/commands/hset.md) sets multiple fields of the hash, while [`HGET`](/content/commands/hget.md) retrieves
a single field. [`HMGET`](/content/commands/hmget.md) is similar to [`HGET`](/content/commands/hget.md) but returns an array of values:

{{< clients-example set="hash_tutorial" step="hmget" description="Retrieve multiple field values from a hash using HMGET when you need to reduce round trips to the server" buildsUpon="set_get_all" >}}
# Recreate the bike:1 hash so this example runs on its own.
> DEL bike:1
(integer) 1
> HSET bike:1 model Deimos brand Ergonom type 'Enduro bikes' price 4972
(integer) 4
> HMGET bike:1 model price no-such-field
1) "Deimos"
2) "4972"
3) (nil)
{{< /clients-example >}}

There are commands that are able to perform operations on individual fields
as well, like [`HINCRBY`](/content/commands/hincrby.md):

{{< clients-example set="hash_tutorial" step="hincrby" description="Increment hash field values for counters using HINCRBY (creates field if missing, initializes to 0)" buildsUpon="set_get_all" >}}
# Recreate the bike:1 hash so this example runs on its own.
> DEL bike:1
(integer) 1
> HSET bike:1 model Deimos brand Ergonom type 'Enduro bikes' price 4972
(integer) 4
> HINCRBY bike:1 price 100
(integer) 5072
> HINCRBY bike:1 price -100
(integer) 4972
{{< /clients-example >}}

You can find the [full list of hash commands in the documentation](/commands?group=hash).

It is worth noting that small hashes (i.e., a few elements with small values) are
encoded in special way in memory that make them very memory efficient.

* Store counters for the number of times bike:1 has been ridden, has crashed, or has changed owners:
{{< clients-example set="hash_tutorial" step="incrby_get_mget" description="Practical pattern: Combine HINCRBY and HMGET to track multiple counters when you need atomic updates across multiple fields" difficulty="intermediate" buildsUpon="hincrby, hmget" >}}
> HINCRBY bike:1:stats rides 1
(integer) 1
> HINCRBY bike:1:stats rides 1
(integer) 2
> HINCRBY bike:1:stats rides 1
(integer) 3
> HINCRBY bike:1:stats crashes 1
(integer) 1
> HINCRBY bike:1:stats owners 1
(integer) 1
> HGET bike:1:stats rides
"3"
> HMGET bike:1:stats owners crashes
1) "1"
2) "1"
{{< /clients-example >}}

## Field expiration

Redis 7.4 introduced the ability to specify an expiration time or a time-to-live (TTL) value for individual hash fields.
This capability is comparable to [key expiration](/content/develop/using-commands/keyspace.md#key-expiration) and includes a number of similar commands.

Use the following commands to set either an exact expiration time or a TTL value for specific fields:

* [`HEXPIRE`](/content/commands/hexpire.md): set the remaining TTL in seconds.
* [`HPEXPIRE`](/content/commands/hpexpire.md): set the remaining TTL in milliseconds.
* [`HEXPIREAT`](/content/commands/hexpireat.md): set the expiration time to a timestamp[^1] specified in seconds.
* [`HPEXPIREAT`](/content/commands/hpexpireat.md): set the expiration time to a timestamp specified in milliseconds.

[^1]: all timestamps are specified in seconds or milliseconds since the [Unix epoch](https://en.wikipedia.org/wiki/Unix_time).

Use the following commands to retrieve either the exact time when or the remaining TTL until specific fields will expire:

* [`HEXPIRETIME`](/content/commands/hexpiretime.md): get the expiration time as a timestamp in seconds.
* [`HPEXPIRETIME`](/content/commands/hpexpiretime.md): get the expiration time as a timestamp in milliseconds.
* [`HTTL`](/content/commands/httl.md): get the remaining TTL in seconds.
* [`HPTTL`](/content/commands/hpttl.md): get the remaining TTL in milliseconds.

Use the following command to remove the expiration of specific fields:

* [`HPERSIST`](/content/commands/hpersist.md): remove the expiration.

Redis 8.0 introduced the following commands:

* [`HGETEX`](/content/commands/hgetex.md): Get the value of one or more fields of a given hash key and optionally set their expiration time or time-to-live (TTL).
* [`HSETEX`](/content/commands/hsetex.md): Set the value of one or more fields of a given hash key and optionally set their expiration time or time-to-live (TTL).

### Common field expiration use cases

1. **Event Tracking**: Use a hash key to store events from the last hour. Set each event's TTL to one hour. Use `HLEN` to count events from the past hour.

1. **Fraud Detection**: Create a hash with hourly counters for events. Set each field's TTL to 48 hours. Query the hash to get the number of events per hour for the last 48 hours.

1. **Customer Session Management**: Store customer data in hash keys. Create a new hash key for each session and add a session field to the customer’s hash key. Expire both the session key and the session field in the customer’s hash key automatically when the session expires.

1. **Active Session Tracking**: Store all active sessions in a hash key. Set each session's TTL to expire automatically after inactivity. Use `HLEN` to count active sessions.

### Field expiration examples

Hash field expiration is supported by the official client libraries. The examples below
demonstrate the field expiration commands using a hash that stores sensor data with the
following structure:

| Field           | Value |
| :-------------- | :---- |
| `air_quality`   | 256   |
| `battery_level` | 89    |

Because the fields expire, each example recreates the `sensor:sensor1` hash first so that
it runs on its own.

Set a TTL of 60 seconds for two fields of a hash and then retrieve the remaining TTL for
those fields:

{{< clients-example set="hash_tutorial" step="hexpire" description="Field expiration: Set a TTL in seconds on individual hash fields using HEXPIRE, then read the remaining TTL with HTTL" difficulty="intermediate" buildsUpon="set_get_all" >}}
> DEL sensor:sensor1
(integer) 0
> HSET sensor:sensor1 air_quality 256 battery_level 89
(integer) 2
> HEXPIRE sensor:sensor1 60 FIELDS 2 air_quality battery_level
1) (integer) 1
2) (integer) 1
> HTTL sensor:sensor1 FIELDS 2 air_quality battery_level
1) (integer) 60
2) (integer) 60
{{< /clients-example >}}

Set a hash field's TTL in milliseconds and then retrieve the remaining TTL in milliseconds:

{{< clients-example set="hash_tutorial" step="hpexpire" description="Field expiration: Set a TTL in milliseconds on a hash field using HPEXPIRE, then read the remaining TTL with HPTTL" difficulty="intermediate" buildsUpon="set_get_all" >}}
> DEL sensor:sensor1
(integer) 1
> HSET sensor:sensor1 air_quality 256 battery_level 89
(integer) 2
> HPEXPIRE sensor:sensor1 60000 FIELDS 1 air_quality
1) (integer) 1
> HPTTL sensor:sensor1 FIELDS 1 air_quality
1) (integer) 59994
{{< /clients-example >}}

Set a hash field's expiration to a specific timestamp and then retrieve that expiration
time (both as a Unix time in seconds):

{{< clients-example set="hash_tutorial" step="hexpireat" lang_filter="Python, Node.js, ioredis, Java-Sync, Java-Async, Java-Reactive, Go, C#-Sync (SE.Redis), PHP, Rust-Sync, Rust-Async" description="Field expiration: Set an absolute expiration timestamp on a hash field using HEXPIREAT, then read it back with HEXPIRETIME" difficulty="intermediate" buildsUpon="set_get_all" >}}
> DEL sensor:sensor1
(integer) 1
> HSET sensor:sensor1 air_quality 256 battery_level 89
(integer) 2
# Set the expiration to a Unix time in the future
# (4102444800 is just an example; use a timestamp appropriate for your use case).
> HEXPIREAT sensor:sensor1 4102444800 FIELDS 1 air_quality
1) (integer) 1
> HEXPIRETIME sensor:sensor1 FIELDS 1 air_quality
1) (integer) 4102444800
{{< /clients-example >}}

## Compact hashes

Redis 8.10 introduced *compact hashes*, a way to reduce the memory used by hashes that share the same field names. When many hashes have the same layout (for example, one hash per user, each with `name`, `email`, and `age`), Redis can store the shared set of field names once and keep only the values, plus a small reference to that set, in each key. This is an internal encoding: existing hash commands keep working exactly as before, with the same semantics and replies. The hash just uses less memory.

**Compact hashes work well when:**

- Many keys share the same, mostly stable set of field names — classic object mapping, such as one hash per user, order, or session. The more keys that share a field set, the greater the memory saving.
- Reads and value updates stay as fast as on a regular hash. Reading any field (for example, [`HGET`](/content/commands/hget.md), [`HGETALL`](/content/commands/hgetall.md), or [`HRANDFIELD`](/content/commands/hrandfield.md)) and overwriting an existing field's value (`HSET key field value` where `field` already exists) are unaffected.

**Compact hashes are not a good fit when:**

- **Field names change often.** Adding a new field with [`HSET`](/content/commands/hset.md) or removing one with [`HDEL`](/content/commands/hdel.md) detaches the key from its shared field-name set and re-resolves it against the new set, creating a new one if that layout hasn't been seen before. A workload that constantly adds or removes field names erodes the benefit. Note also that once a hash becomes a compact hash, it stays one for the life of the key: it moves between field-name sets as its fields change, but never reverts to a plain hash.
- **Field names are unique or highly dynamic per key.** With little sharing, a key ends up with its own field-name set, which carries some metadata overhead. A set used by only a few keys can therefore consume more memory than a plain hash. Compact hashes pay off when hundreds or thousands of keys share a set.
- **Hashes are very large.** Because a compact hash is transferred as a single blob during replication and slot migration, very large hash keys may reduce or negate the benefit.

There are two ways to opt in.

### Bulk import with HIMPORT

The [`HIMPORT`](/content/commands/himport.md) command family lets a client import many hashes that share the same field names efficiently. You declare the shared field names once with [`HIMPORT PREPARE`](/content/commands/himport-prepare.md), then create each key with [`HIMPORT SET`](/content/commands/himport-set.md) by sending only its values. This reduces network traffic and per-command work compared with running [`HSET`](/content/commands/hset.md) once per key, and hints Redis to store the new keys as compact hashes. See [`HIMPORT`](/content/commands/himport.md) for the full workflow and its subcommands.

{{< clients-example set="hash_import" step="himport_basic" description="Foundational: Declare shared field names once with HIMPORT PREPARE, then create each hash by sending only its values with HIMPORT SET" difficulty="intermediate" >}}
> HIMPORT PREPARE user name email age
OK
> HIMPORT SET user:1 user Alice alice@example.com 34
OK
> HIMPORT SET user:2 user Bob bob@example.com 41
OK
> HIMPORT SET user:3 user Carol carol@example.com 29
OK
> HGETALL user:2
1) "age"
2) "41"
3) "name"
4) "Bob"
5) "email"
6) "bob@example.com"
{{< /clients-example >}}

Each key you create this way is an ordinary hash. Note that:

- [`HIMPORT SET`](/content/commands/himport-set.md) replaces an existing key rather than merging into it.
- [`HGETALL`](/content/commands/hgetall.md) can return the fields in a different order from the one you declared.

A fieldset belongs to the connection that declared it. Client libraries that support `HIMPORT` track your fieldsets and declare them again on each connection they use, including pooled connections, reconnections, and cluster nodes, so you don't manage this yourself. Some clients, such as Jedis, Lettuce, and StackExchange.Redis, have no prepare method: you create a fieldset object and the client declares it when it's first used. Most client libraries mark their `HIMPORT` support as experimental, so its API might change, and some clients don't support it inside a transaction.

To import many hashes, send the imports in a [pipeline](/content/develop/using-commands/pipelining.md) so they share network round trips instead of waiting for each reply in turn:

{{< clients-example set="hash_import" step="himport_pipeline" description="Bulk ingestion: Pipeline many HIMPORT SET calls that share one fieldset to load a large number of hashes with few network round trips" difficulty="intermediate" buildsUpon="himport_basic" >}}
> HIMPORT PREPARE user name email age
OK
> HIMPORT SET user:1000 user user1000 user1000@example.com 20
OK
> HGET user:1000 email
"user1000@example.com"
{{< /clients-example >}}

### Automatic conversion

For workloads that can't adopt a new command, Redis can convert eligible hashes to compact hashes on its own, with no code change. All the following settings default to `0` (off) and can be changed at runtime with [`CONFIG SET`](/content/commands/config-set.md).

#### On the write path

These convert hashes created or modified by normal commands (such as [`HSET`](/content/commands/hset.md)), so an existing application gains the memory saving with no code change. They take effect lazily, like `hash-max-listpack-entries`: a change applies to a given hash only on its next write, not the moment you run [`CONFIG SET`](/content/commands/config-set.md).

| Config | Meaning |
|---|---|
| `hash-min-template-entries` | Minimum field count for a hash to be auto-converted to a compact hash on its next write. `0` disables auto-conversion. |
| `hash-max-template-entries` | Maximum field count for auto-conversion: a hash wider than this is left a plain hash (keeps very wide hashes out of the shared registry). `0` means no upper bound. |

A hash is not converted if it uses [field expiration](#field-expiration), even when its field count meets the minimum. After a hash has been converted, it stays a compact hash even if its field count later grows beyond `hash-max-template-entries`.

#### On RDB load

An RDB saved before this feature contains only plain hashes. These configs let Redis convert them to compact hashes *as the RDB loads*, so an upgrade reclaims memory without rewriting data. They apply only to RDBs without compact hashes; an RDB that already contains them is loaded as-is, with no load-time conversion. In effect these are one-time upgrade configs: they have no effect once the RDB contains at least one compact hash.

| Config | Meaning |
|---|---|
| `hash-rdb-load-min-template-entries` | Minimum field count to convert a plain hash to a compact hash during load. `0` disables load-time conversion. |
| `hash-rdb-load-max-template-entries` | Maximum field count for load-time conversion. `0` means no upper bound. |
| `hash-rdb-load-template-disassembly-threshold` | Minimum number of keys that must end up sharing a converted field-name set for it to be kept. `0` keeps every converted set. |

The disassembly threshold avoids wasting memory on field-name sets shared by only a few keys: at the end of the load, if a set is used by fewer keys than the threshold, those keys are converted back to plain hashes and the shared set is freed. It also acts as a safety valve during the load. Redis tracks how many converted sets are still below the threshold; once at least 1,000 have been created, if more than half of them are still below the threshold, Redis assumes the dataset is a poor fit for compact hashes and stops creating new ones partway through the load. From that point, only hashes whose field set matches one already created during this load are converted; the rest stay plain.

## Performance

Most Redis hash commands are O(1).

A few commands, such as [`HKEYS`](/content/commands/hkeys.md), [`HVALS`](/content/commands/hvals.md), [`HGETALL`](/content/commands/hgetall.md), and most of the expiration-related commands, are O(n), where _n_ is the number of field-value pairs.

## Limits

Every hash can store up to 4,294,967,295 (2^32 - 1) field-value pairs.
In practice, your hashes are limited only by the overall memory on the VMs hosting your Redis deployment.

## Learn more

* [Redis Hashes Explained](https://www.youtube.com/watch?v=-KdITaRkQ-U) is a short, comprehensive video explainer covering Redis hashes.
* [Redis University's RU101](https://university.redis.com/courses/ru101/) covers Redis hashes in detail.
