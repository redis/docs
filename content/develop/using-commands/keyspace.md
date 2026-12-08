---
aliases:
- /develop/use/keyspace
- /manual/keyspace/
- /develop/keyspace/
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
description: 'Managing keys in Redis: Key expiration, scanning, altering and querying
  the key space

  '
linkTitle: Keys and values
title: Keys and values
weight: 10
---

Every data object that you store in a Redis database has its own unique
*key*. The key is a string that you pass to Redis commands to
retrieve the corresponding object or modify its data. The data object associated with a
particular key is known as the *value* and the two together are known as
as *key-value pair*.

## Content of keys

A key is typically a textual name that has some meaning within your
data model. Unlike variable names in a programming language, Redis keys have few
restrictions on their format, so keys with whitespace or punctuation characters
are mostly fine (for example, "1st Attempt", or "% of price in $"). Within a database, Redis doesn't
support namespaces or other categories for keys, so you must take care to avoid
name collisions (see [Logical databases](#logical-databases) for the exception). However, there is a convention for using the colon ":"
character to split keys into sections (for example, "person:1", "person:2",
"office:London", "office:NewYork:1"). You can use this as a simple way to collect
keys together into categories.

Although keys are usually textual, Redis actually implements *binary-safe* keys,
so you can use any sequence of bytes as a valid key, such as a JPEG file or
a struct value from your app. The empty string is also a valid key in Redis.

There are also a few other things to bear in mind about keys: 

* Very long keys are not a good idea. For instance, a key of 1024 bytes is a bad
  idea not only memory-wise, but also because the lookup of the key in the
  dataset may require several costly key-comparisons. Even when the task at hand
  is to match the existence of a large value, hashing it (for example
  with SHA1) is a better idea, especially from the perspective of memory
  and bandwidth.
* Very short keys are often not a good idea. There is little point in writing
  "u1000flw" as a key if you can instead write "user:1000:followers".  The latter
  is more readable and the added space is minor compared to the space used by
  the key object itself and the value object. While short keys will obviously
  consume a bit less memory, your job is to find the right balance.
* Try to stick with a schema. For instance "object-type:id" is a good
  idea, as in "user:1000". Dots or dashes are often used for multi-word
  fields, as in "comment:4321:reply.to" or "comment:4321:reply-to".
* The maximum allowed key size is 512 MB.

### Hashtags

Redis uses [hashing](https://en.wikipedia.org/wiki/Hash_table) to retrieve the
value associated with a key in a highly efficient way. Hashing involves combining the
raw byte values from the key to produce an integer *index* number. The index is then
used to locate the *hash slot* where the value for the key is stored.

Normally, the whole key is used to calculate the hash index, but there are some
situations where you need to hash only a part of the key. You can select the
section of the key you want to hash using a pair of curly braces `{...}` to create
a *hashtag*. For example, the keys `person:1` and `person:2` produce different
hash indices but `{person}:1` and `{person}:2` produce the same index because
only the `person` hashtag section in the braces is used for the hash calculation.

A common use of hashtags is to allow
[multi-key operations](/content/operate/rs/databases/durability-ha/clustering.md)
with a *clustered* database (see
[Database clustering](/content/operate/rs/databases/durability-ha/clustering.md#multikey-operations)
for more information). Redis doesn't allow most multi-key operations in a clustered database
unless all the keys produce the same hash index. For example, the
[SINTER](/content/commands/sinter.md)
command finds the [intersection](https://en.wikipedia.org/wiki/Intersection_(set_theory))
of two different [set](/content/develop/data-types/sets.md) values.
This means that the command

```bash
SINTER group:1 group:2
```

won't work with a clustered database but

```bash
SINTER {group}:1 {group}:2
```

will work because the hashtag ensures the two keys produce the same hash index.

To check which hash slot a key maps to, run
[`CLUSTER KEYSLOT`](/content/commands/cluster-keyslot.md) against a
cluster-enabled server:

```
> CLUSTER KEYSLOT {person}:1
(integer) 1838
> CLUSTER KEYSLOT {person}:2
(integer) 1838
> CLUSTER KEYSLOT person:1
(integer) 1603
```

The [multi-key operations](/content/develop/using-commands/multi-key-operations.md)
page lists which commands need their keys in the same slot.

Note that although hashtags are useful in certain cases, you shouldn't make
a habit of using them generally. If you have too many keys mapped to the same
hash slot then this will eventually harm the performance of your database.
See [Database clustering](/content/operate/rs/databases/durability-ha/clustering.md)
for more information about how to use hashtags.

## Values

The value stored at a key can be any of the Redis
[data types](/content/develop/data-types/_index.md), such as
[strings](/content/develop/data-types/strings/_index.md),
[hashes](/content/develop/data-types/hashes.md),
[lists](/content/develop/data-types/lists.md),
[sets](/content/develop/data-types/sets.md),
[sorted sets](/content/develop/data-types/sorted-sets.md), and
[streams](/content/develop/data-types/streams/_index.md).
Each key holds one value of one type, and you use the commands for that type to
read and change it. If you run a command on a key that holds a different
type, Redis returns a `WRONGTYPE` error. Use [`TYPE`](/content/commands/type.md)
to check what a key holds.

    > rpush mylist a b c
    (integer) 3
    > get mylist
    (error) WRONGTYPE Operation against a key holding the wrong kind of value

[`SET`](/content/commands/set.md) is the exception: it overwrites the key
whatever type it held before.

Redis creates a key when you add the first element to a list, set, sorted set, or
hash, and deletes the key when you remove the last element. You never need to
create an empty collection first.

Values have size limits that depend on the type:

* A string can be up to 512 MB.
* A list, set, or hash can hold up to 2^32 - 1 (4,294,967,295) elements.

See the page for each data type for details.

## Altering and querying the key space

There are commands that are not defined on particular types, but are useful
in order to interact with the space of keys, and thus, can be used with
keys of any type.

For example the [`EXISTS`](/content/commands/exists.md) command returns 1 or 0 to signal if a given key
exists or not in the database, while the [`DEL`](/content/commands/del.md) command deletes a key
and associated value, whatever the value is.

    > set mykey hello
    OK
    > exists mykey
    (integer) 1
    > del mykey
    (integer) 1
    > exists mykey
    (integer) 0

From the examples you can also see how [`DEL`](/content/commands/del.md) itself returns 1 or 0 depending on whether
the key was removed (it existed) or not (there was no such key with that
name).

There are many key space related commands, but the above two are the
essential ones together with the [`TYPE`](/content/commands/type.md) command, which returns the kind
of value stored at the specified key:

    > set mykey x
    OK
    > type mykey
    string
    > del mykey
    (integer) 1
    > type mykey
    none

Other commands that work on keys of any type include:

| Task | Commands |
| --- | --- |
| Rename a key | [`RENAME`](/content/commands/rename.md) overwrites the destination key. [`RENAMENX`](/content/commands/renamenx.md) renames only if the new name doesn't exist. |
| Copy a key | [`COPY`](/content/commands/copy.md) copies a value to a new key, optionally in another database. |
| Delete a key without blocking | [`UNLINK`](/content/commands/unlink.md) removes the key immediately but frees its memory in the background, which is better than [`DEL`](/content/commands/del.md) for large values. |
| Pick a key | [`RANDOMKEY`](/content/commands/randomkey.md) returns a random key name from the current database. |
| Count keys | [`DBSIZE`](/content/commands/dbsize.md) returns the number of keys in the current database. |
| Inspect a key | [`MEMORY USAGE`](/content/commands/memory-usage.md) estimates the bytes a key and its value use. [`OBJECT ENCODING`](/content/commands/object-encoding.md) shows how Redis stores the value internally. |
| Check how recently a key was used | [`OBJECT IDLETIME`](/content/commands/object-idletime.md) and [`OBJECT FREQ`](/content/commands/object-freq.md) report access information, depending on the [eviction policy](/content/develop/reference/eviction/index.md). [`TOUCH`](/content/commands/touch.md) updates a key's last access time. |
| Export and import a key | [`DUMP`](/content/commands/dump.md) serializes a value and [`RESTORE`](/content/commands/restore.md) recreates it, for example on another server. |

In a clustered database, commands such as `RENAME` and `COPY` need both keys to be in the
same hash slot. Use [hashtags](#hashtags) to make that happen.

## Logical databases

A Redis server can have several numbered databases. A new connection uses
database 0. Keys in different databases are independent, so the same key name
can exist in each one.

* [`SELECT`](/content/commands/select.md) switches the database for the current connection.
* [`MOVE`](/content/commands/move.md) moves a key to another database, and [`COPY`](/content/commands/copy.md) with the `DB` option copies one.
* [`SWAPDB`](/content/commands/swapdb.md) swaps the contents of two databases.
* [`FLUSHDB`](/content/commands/flushdb.md) deletes every key in the current database.

Use databases to separate keys within one application. Don't use them to run
unrelated applications on the same server. Redis Cluster supports only database 0,
and Redis Software doesn't support multiple databases, so key name prefixes such as
`app1:user:1000` are the portable way to group keys.

## Key expiration

Before moving on, we should look at an important Redis feature that works regardless of the type of value you're storing: key expiration. Key expiration lets you set a timeout for a key, also known as a "time to live", or "TTL". When the time to live elapses, the key is automatically destroyed. 

A few important notes about key expiration:

* They can be set both using seconds or milliseconds precision.
* However the expire time resolution is always 1 millisecond.
* Information about expires are replicated and persisted on disk, the time virtually passes when your Redis server remains stopped (this means that Redis saves the date at which a key will expire).

Use the [`EXPIRE`](/content/commands/expire.md) command to set a key's expiration:

    > set key some-value
    OK
    > expire key 5
    (integer) 1
    > get key (immediately)
    "some-value"
    > get key (after some time)
    (nil)

The key vanished between the two [`GET`](/content/commands/get.md) calls, since the second call was
delayed more than 5 seconds. In the example above we used [`EXPIRE`](/content/commands/expire.md) in
order to set the expire (it can also be used in order to set a different
expire to a key already having one, like [`PERSIST`](/content/commands/persist.md) can be used in order
to remove the expire and make the key persistent forever). However we
can also create keys with expires using other Redis commands. For example
using [`SET`](/content/commands/set.md) options:

    > set key 100 ex 10
    OK
    > ttl key
    (integer) 9

The example above sets a key with the string value `100`, having an expire
of ten seconds. Later the [`TTL`](/content/commands/ttl.md) command is called in order to check the
remaining time to live for the key.

In order to set and check expires in milliseconds, check the [`PEXPIRE`](/content/commands/pexpire.md) and
the [`PTTL`](/content/commands/pttl.md) commands, and the full list of [`SET`](/content/commands/set.md) options.

### Expiration commands

| Task | Commands |
| --- | --- |
| Set a timeout relative to now | [`EXPIRE`](/content/commands/expire.md) (seconds) and [`PEXPIRE`](/content/commands/pexpire.md) (milliseconds). The `NX`, `XX`, `GT`, and `LT` options make the change conditional on the key's current expiration. |
| Set an absolute expiration time | [`EXPIREAT`](/content/commands/expireat.md) and [`PEXPIREAT`](/content/commands/pexpireat.md) take a Unix timestamp. |
| Set a timeout while writing | [`SET`](/content/commands/set.md) with `EX`, `PX`, `EXAT`, or `PXAT`. [`GETEX`](/content/commands/getex.md) reads a string and sets its expiration. |
| Check the remaining time | [`TTL`](/content/commands/ttl.md) and [`PTTL`](/content/commands/pttl.md) return -1 if the key has no expiration and -2 if the key doesn't exist. [`EXPIRETIME`](/content/commands/expiretime.md) and [`PEXPIRETIME`](/content/commands/pexpiretime.md) return the absolute expiration time. |
| Remove the timeout | [`PERSIST`](/content/commands/persist.md) makes the key permanent. |

Commands that overwrite a key, such as [`SET`](/content/commands/set.md) and
[`DEL`](/content/commands/del.md), also clear its expiration. Pass `KEEPTTL` to
`SET` to keep the existing expiration. Commands that change a value without
replacing it, such as [`INCR`](/content/commands/incr.md),
[`LPUSH`](/content/commands/lpush.md), and [`HSET`](/content/commands/hset.md), leave
the expiration unchanged.

To expire individual fields of a hash instead of the whole key, see
[`HEXPIRE`](/content/commands/hexpire.md).

### How Redis expires keys

Redis removes expired keys in two ways:

* **Passively**: when a command accesses a key that has expired, Redis deletes
  it and treats it as missing.
* **Actively**: Redis periodically samples keys that have an expiration and deletes
  the expired ones, so keys that nobody reads still go away.

An expired key can therefore stay in memory for a short time after its timeout, but
you never read it. Redis stores the expiration as an absolute Unix timestamp
and saves it in RDB and AOF files, so the time keeps passing while a server is stopped.
Replicas don't expire keys on their own: the primary sends them a
[`DEL`](/content/commands/del.md) command when a key expires. If a replica is promoted to
primary, it starts expiring keys itself. For more detail, see the
[`EXPIRE`](/content/commands/expire.md#appendix-redis-expires) command page.

To react when a key expires or changes, see
[Keyspace notifications](/content/develop/pubsub/keyspace-notifications.md).

### Expiration and eviction

Expiration and eviction are different. Expiration deletes keys that you gave a time to
live, when that time passes. [Eviction](/content/develop/reference/eviction/index.md)
deletes keys that the server chooses, according to the `maxmemory-policy` setting,
when memory use reaches the `maxmemory` limit. Depending on the policy, eviction
can remove any key or only keys that have an expiration.

## Navigating the keyspace

### Scan

To incrementally  iterate over the keys in a Redis database in an efficient manner, you can use the [`SCAN`](/content/commands/scan.md) command.

Since [`SCAN`](/content/commands/scan.md) allows for incremental iteration, returning only a small number of elements per call, it can be used in production without the downside of commands like [`KEYS`](/content/commands/keys.md) or [`SMEMBERS`](/content/commands/smembers.md) that may block the server for a long time (even several seconds) when called against big collections of keys or elements.

However while blocking commands like [`SMEMBERS`](/content/commands/smembers.md) are able to provide all the elements that are part of a Set in a given moment.
The [`SCAN`](/content/commands/scan.md) family of commands only offer limited guarantees about the returned elements since the collection that we incrementally iterate can change during the iteration process.

You can filter the keys that `SCAN` returns with the `MATCH` option (a glob-style
pattern, described in [Keys](#keys)) and the `TYPE` option. The `COUNT` option sets how much
work Redis does per call. For example, to find hashes whose names start with `user:`:

```
> SCAN 0 MATCH user:* COUNT 100 TYPE hash
```

Start with cursor `0` and keep calling `SCAN` with the cursor from the previous reply
until the cursor is `0` again. A call can return no keys even if the iteration isn't
finished, and `SCAN` can return the same key more than once, so your code
must handle both cases. See [`SCAN`](/content/commands/scan.md) for the full details.

### Keys

Another way to iterate over the keyspace is to use the [`KEYS`](/content/commands/keys.md) command, but this approach should be used with care, since [`KEYS`](/content/commands/keys.md) will block the Redis server until all keys are returned.

**Warning**: consider [`KEYS`](/content/commands/keys.md) as a command that should only be used in production
environments with extreme care.

[`KEYS`](/content/commands/keys.md) may ruin performance when it is executed against large databases.
This command is intended for debugging and special operations, such as changing
your keyspace layout.
Don't use [`KEYS`](/content/commands/keys.md) in your regular application code.
If you're looking for a way to find keys in a subset of your keyspace, consider
using [`SCAN`](/content/commands/scan.md) or [sets](/content/develop/data-types/sets.md).

[tdts]: /develop/data-types#sets

Supported glob-style patterns:

* `h?llo` matches `hello`, `hallo` and `hxllo`
* `h*llo` matches `hllo` and `heeeello`
* `h[ae]llo` matches `hello` and `hallo,` but not `hillo`
* `h[^e]llo` matches `hallo`, `hbllo`, ... but not `hello`
* `h[a-b]llo` matches `hallo` and `hbllo`

Use `\` to escape special characters if you want to match them verbatim.
