---
acl_categories:
- '@write'
- '@string'
- '@slow'
arguments:
- display_text: numkeys
  name: numkeys
  type: integer
- arguments:
  - display_text: key
    key_spec_index: 0
    name: key
    type: key
  - display_text: value
    name: value
    type: string
  multiple: true
  name: data
  type: block
- arguments:
  - display_text: nx
    name: nx
    token: NX
    type: pure-token
  - display_text: xx
    name: xx
    token: XX
    type: pure-token
  name: condition
  optional: true
  type: oneof
- arguments:
  - display_text: seconds
    name: seconds
    token: EX
    type: integer
  - display_text: milliseconds
    name: milliseconds
    token: PX
    type: integer
  - display_text: unix-time-seconds
    name: unix-time-seconds
    token: EXAT
    type: unix-time
  - display_text: unix-time-milliseconds
    name: unix-time-milliseconds
    token: PXAT
    type: unix-time
  - display_text: keepttl
    name: keepttl
    token: KEEPTTL
    type: pure-token
  name: expiration
  optional: true
  type: oneof
arity: -4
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
command_flags:
- write
- denyoom
- movablekeys
compatibility:
  software:
    standard: supported
    active_active: supported
  cloud:
    standard: supported
    active_active: supported
complexity: O(N) where N is the number of keys to set.
description: Atomically sets multiple string keys with a shared expiration in a single
  operation. Supports flexible argument parsing where condition and expiration flags
  can appear in any order.
group: string
hidden: false
hints:
- request_policy:multi_shard
- response_policy:all_succeeded
key_specs:
- OW: true
  begin_search:
    spec:
      index: 1
    type: index
  find_keys:
    spec:
      firstkey: 1
      keynumidx: 0
      keystep: 2
    type: keynum
  update: true
linkTitle: MSETEX
railroad_diagram: /images/railroad/msetex.svg
since: 8.4.0
summary: Atomically sets multiple string keys with a shared expiration in a single
  operation.
syntax_fmt: "MSETEX numkeys key value [key value ...] [NX | XX] [EX\_seconds |\n \
  \ PX\_milliseconds | EXAT\_unix-time-seconds |\n  PXAT\_unix-time-milliseconds |\
  \ KEEPTTL]"
title: MSETEX
---
Atomically sets multiple string keys with an optional shared expiration in a single operation.

## Required arguments

<details open><summary><code>numkeys</code></summary>

The number of keys being set.

</details>

<details open><summary><code>key value [key value ...]</code></summary>

A series of key/value pairs.

</details>

## Optional arguments

The following options modify the command's behavior. The condition options (`NX`, `XX`) are mutually exclusive, as are the expiration options (`EX`, `PX`, `EXAT`, `PXAT`, `KEEPTTL`).

<details open><summary><code>NX</code></summary>

Set the keys and their expiration time only if none of the specified keys exist.

</details>

<details open><summary><code>XX</code></summary>

Set the keys and their expiration time only if all of the specified keys already exist.

</details>

<details open><summary><code>EX seconds</code></summary>

Set the specified expiration time in seconds (a positive integer).

</details>

<details open><summary><code>PX milliseconds</code></summary>

Set the specified expiration time in milliseconds (a positive integer).

</details>

<details open><summary><code>EXAT unix-time-seconds</code></summary>

Set the specified Unix time in seconds (a positive integer) at which the keys will expire.

</details>

<details open><summary><code>PXAT unix-time-milliseconds</code></summary>

Set the specified Unix time in milliseconds (a positive integer) at which the keys will expire.

</details>

<details open><summary><code>KEEPTTL</code></summary>

Retain the time to live associated with the keys.

</details>

## Examples

{{% redis-cli %}}
redis> MSETEX 2 key1 "Hello" key2 "World" EX 60
(integer) 1
redis> MGET key1 key2
1) "Hello"
2) "World"
redis> TTL key1
(integer) 60
redis> MSETEX 2 key1 "Hi" key3 "There" NX
(integer) 0
redis> EXISTS key3
(integer) 0
redis> MSETEX 2 key1 "Hi" key2 "There" XX KEEPTTL
(integer) 1
redis> MGET key1 key2
1) "Hi"
2) "There"
redis> TTL key2
(integer) 60
{{% /redis-cli %}}

## Redis Software and Redis Cloud compatibility

{{< command-compatibility >}}

## Return information

{{< multitabs id="return-info"
    tab1="RESP2"
    tab2="RESP3" >}}

[Integer reply](/content/develop/reference/protocol-spec.md#integers): 0 if none of the keys were set; 1 if all of the keys were set.

-tab-sep-

[Integer reply](/content/develop/reference/protocol-spec.md#integers): 0 if none of the keys were set; 1 if all of the keys were set.

{{< /multitabs >}}
