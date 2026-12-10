---
aliases:
- /data-types/strings/
- /manual/data-types/strings/
- /develop/data-types/string/
categories:
- docs
- develop
- stack
- oss
- rs
- rc
- kubernetes
- clients
description: Introduction to Redis strings
linkTitle: Strings
title: Redis Strings
weight: 10
---

{{< command-group group="string" title="String command summary" show_link=true >}}

Redis strings store sequences of bytes, including text, serialized objects, and binary arrays.
As such, strings are the simplest type of value you can associate with a Redis key.
They're often used for caching, but they support additional functionality that lets you implement counters and perform bitwise operations, too.

Since Redis keys are strings, when we use the string type as a value too,
we are mapping a string to another string. The string data type is useful
for a number of use cases, like caching HTML fragments or pages.

{{< data-type-animation type="string" >}}

## Examples

{{< clients-example set="set_tutorial" step="set_get" description="Foundational: Set and retrieve string values using SET and GET (overwrites existing values)" >}}
> SET bike:1 Deimos
OK
> GET bike:1
"Deimos"
{{< /clients-example >}}

As you can see using the [`SET`](/content/commands/set.md) and the [`GET`](/content/commands/get.md) commands are the way we set
and retrieve a string value. Note that [`SET`](/content/commands/set.md) will replace any existing value
already stored into the key, in the case that the key already exists, even if
the key is associated with a non-string value. So [`SET`](/content/commands/set.md) performs an assignment.

Values can be strings (including binary data) of every kind, for instance you
can store a jpeg image inside a value. A value can't be bigger than 512 MB.

The [`SET`](/content/commands/set.md) command has interesting options that are provided as additional
arguments. For example, I may ask [`SET`](/content/commands/set.md) to fail if the key already exists,
or the opposite, that it only succeed if the key already exists:

{{< clients-example set="set_tutorial" step="setnx_xx" description="Conditional SET operations: Use NX and XX options to set a key only if it doesn't exist yet, or only if it already exists" difficulty="intermediate" buildsUpon="set_get" >}}
# Recreate the bike:1 key so this example runs on its own.
> SET bike:1 Deimos
OK
> SET bike:1 bike NX
(nil)
> SET bike:1 bike XX
OK
{{< /clients-example >}}

Starting with Redis 8.4, [`SET`](/content/commands/set.md) can also check the key's current value before it writes.
With the `IFEQ` option, `SET` succeeds only if the current value equals the one you pass.
This lets a client update a value it read earlier without overwriting a change that another client made in the meantime, a pattern known as compare-and-swap (CAS).
The [`DELEX`](/content/commands/delex.md) command applies the same check to deletion (compare-and-delete):

{{< clients-example set="set_tutorial" step="cas_cad" lang_filter="Python,Node.js,ioredis,Java-Sync,Java-Async,Java-Reactive,Go,C#-Sync (SE.Redis),PHP,Rust-Sync,Rust-Async" description="Compare-and-swap and compare-and-delete: Use the IFEQ option with SET and DELEX to update or delete a key only if its value hasn't changed since you read it" difficulty="intermediate" buildsUpon="setnx_xx" >}}
> SET bike:1 Deimos
OK
> SET bike:1 Ares IFEQ Deimos
OK
> SET bike:1 Zeus IFEQ Deimos
(nil)
> GET bike:1
"Ares"
> DELEX bike:1 IFEQ Deimos
(integer) 0
> DELEX bike:1 IFEQ Ares
(integer) 1
{{< /clients-example >}}

The `IFNE` option reverses the check, and the `IFDEQ` and `IFDNE` options compare a hash digest of the value instead of the value itself.
Use [`DIGEST`](/content/commands/digest.md) to get the digest of a key's value.

There are a number of other commands for operating on strings. For example
the [`GETSET`](/content/commands/getset.md) command sets a key to a new value, returning the old value as the
result. You can use this command, for example, if you have a
system that increments a Redis key using [`INCR`](/content/commands/incr.md)
every time your web site receives a new visitor. You may want to collect this
information once every hour, without losing a single increment.
You can [`GETSET`](/content/commands/getset.md) the key, assigning it the new value of "0" and reading the
old value back.

The ability to set or retrieve the value of multiple keys in a single
command is also useful for reduced latency. For this reason there are
the [`MSET`](/content/commands/mset.md) and [`MGET`](/content/commands/mget.md) commands:

{{< clients-example set="set_tutorial" step="mset" description="Set and retrieve multiple values using MSET and MGET when you need to reduce round trips to the server" buildsUpon="set_get" >}}
> MSET bike:1 "Deimos" bike:2 "Ares" bike:3 "Vanth"
OK
> MGET bike:1 bike:2 bike:3
1) "Deimos"
2) "Ares"
3) "Vanth"
{{< /clients-example >}}

When [`MGET`](/content/commands/mget.md) is used, Redis returns an array of values.

## Strings as counters
Even if strings are the basic values of Redis, there are interesting operations
you can perform with them. For instance, one is atomic increment:

{{< clients-example set="set_tutorial" step="incr" description="Atomic counters: Increment string values using INCR and INCRBY when you need thread-safe operations (initializes to 0 if key doesn't exist)" buildsUpon="set_get" >}}
> SET total_crashes 0
OK
> INCR total_crashes
(integer) 1
> INCRBY total_crashes 10
(integer) 11
{{< /clients-example >}}

The [`INCR`](/content/commands/incr.md) command parses the string value as an integer,
increments it by one, and finally sets the obtained value as the new value.
There are other similar commands like [`INCRBY`](/content/commands/incrby.md),
[`DECR`](/content/commands/decr.md) and [`DECRBY`](/content/commands/decrby.md). Internally it's
always the same command, acting in a slightly different way.

What does it mean that INCR is atomic?
That even multiple clients issuing INCR against
the same key will never enter into a race condition. For instance, it will never
happen that client 1 reads "10", client 2 reads "10" at the same time, both
increment to 11, and set the new value to 11. The final value will always be
12 and the read-increment-set operation is performed while all the other
clients are not executing a command at the same time.


## Limits

By default, a single Redis string can be a maximum of 512 MB.

## Bitwise and bitfield operations

To perform bitwise operations on a string, see the [bitmaps data type](/content/develop/data-types/strings/bitmaps.md) docs. To store and manipulate integer values within a string, see the [bitfields data type](/content/develop/data-types/strings/bitfields.md) docs.

## Performance

Most string operations are O(1), which means they're highly efficient.
However, be careful with the [`SUBSTR`](/content/commands/substr.md), [`GETRANGE`](/content/commands/getrange.md), and [`SETRANGE`](/content/commands/setrange.md) commands, which can be O(n).
These random-access string commands may cause performance issues when dealing with large strings.

## Alternatives

If you're storing structured data as a serialized string, you may also want to consider Redis [hashes](/content/develop/data-types/hashes.md) or [JSON](/content/develop/data-types/json/_index.md).

## Learn more

* [Redis Strings Explained](https://www.youtube.com/watch?v=7CUt4yWeRQE) is a short, comprehensive video explainer on Redis strings.
* [Redis University's RU101](https://university.redis.com/courses/ru101/) covers Redis strings in detail.
