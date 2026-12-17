---
acl_categories:
- '@write'
- '@set'
- '@fast'
arguments:
- display_text: key
  key_spec_index: 0
  name: key
  type: key
- display_text: unix-time-milliseconds
  name: unix-time-milliseconds
  type: unix-time
- arguments:
  - display_text: nx
    name: nx
    token: NX
    type: pure-token
  - display_text: xx
    name: xx
    token: XX
    type: pure-token
  - display_text: gt
    name: gt
    token: GT
    type: pure-token
  - display_text: lt
    name: lt
    token: LT
    type: pure-token
  name: condition
  optional: true
  type: oneof
- arguments:
  - display_text: nummembers
    name: nummembers
    type: integer
  - display_text: member
    multiple: true
    name: member
    type: string
  name: members
  token: MEMBERS
  type: block
arity: -6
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
- fast
compatibility:
  software:
    standard: unsupported
    active_active: unsupported
  cloud:
    standard: unsupported
    active_active: unsupported
complexity: O(N) where N is the number of specified members
description: Set expiry for set member using an absolute Unix timestamp (milliseconds)
group: set
hidden: false
key_specs:
- RW: true
  begin_search:
    spec:
      index: 1
    type: index
  find_keys:
    spec:
      keystep: 1
      lastkey: 0
      limit: 0
    type: range
  update: true
linkTitle: SPEXPIREAT
railroad_diagram: /images/railroad/spexpireat.svg
since: 8.12.0
summary: Set expiry for set member using an absolute Unix timestamp (milliseconds)
syntax_fmt: "SPEXPIREAT key unix-time-milliseconds [NX | XX | GT | LT]\n  MEMBERS\_\
  nummembers member [member ...]"
title: SPEXPIREAT
---
This command works like [`SEXPIREAT`](/content/commands/sexpireat.md), but the absolute Unix time at which the members expire is specified in milliseconds instead of seconds.

## Required arguments

<details open><summary><code>key</code></summary>

The name of the key that holds the set.

</details>

<details open><summary><code>unix-time-milliseconds</code></summary>

The expiration time, as a Unix timestamp in milliseconds. A time in the past removes the members immediately.

</details>

<details open><summary><code>MEMBERS nummembers member [member ...]</code></summary>

The set members to specify expiration for. `nummembers` is the number of members, followed by that many member names.

</details>

## Optional arguments

The following options modify the command's behavior. They are mutually exclusive.

<details open><summary><code>NX</code></summary>

For each specified member, apply the expiration only when the member has no expiration.

</details>

<details open><summary><code>XX</code></summary>

For each specified member, apply the expiration only when the member has an existing expiration.

</details>

<details open><summary><code>GT</code></summary>

For each specified member, apply the expiration only when the new expiration is greater than the current one. A member with no expiration is treated as having an infinite TTL for the purposes of `GT`.

</details>

<details open><summary><code>LT</code></summary>

For each specified member, apply the expiration only when the new expiration is less than the current one. A member with no expiration is treated as having an infinite TTL for the purposes of `LT`.

</details>

## Examples

{{< clients-example set="cmds_set_expiration" step="spexpireat" lang_filter="Python,Node.js,ioredis,Java-Sync,Go,C#-Sync (SE.Redis),PHP,Ruby" description="Member expiration at a millisecond timestamp: Expire set members at an exact Unix time in milliseconds using SPEXPIREAT, with the XX option" difficulty="intermediate" >}}
> SADD myset member1 member2
(integer) 2
> SPEXPIREAT myset 4102444800000 MEMBERS 1 member1
1) (integer) 1
> SPEXPIREAT myset 4102444800000 XX MEMBERS 1 member2
1) (integer) 0
> SPEXPIRETIME myset MEMBERS 2 member1 member2
1) (integer) 4102444800000
2) (integer) -1
{{< /clients-example >}}

## Details

See [`SEXPIRE`](/content/commands/sexpire.md#details) for how member expiration interacts with other set commands. Use [`SPEXPIRETIME`](/content/commands/spexpiretime.md) to read back the expiration time of a member.

## Redis Software and Redis Cloud compatibility

{{< command-compatibility >}}

## Return information

{{< multitabs id="spexpireat-return-info"
    tab1="RESP2"
    tab2="RESP3" >}}

One of the following:
* [Array reply](/content/develop/reference/protocol-spec.md#arrays). For each member:
    - [Integer reply](/content/develop/reference/protocol-spec.md#integers): `-2` if no such member exists in the set, or the key does not exist.
    - [Integer reply](/content/develop/reference/protocol-spec.md#integers): `0` if the specified `NX`, `XX`, `GT`, or `LT` condition was not met.
    - [Integer reply](/content/develop/reference/protocol-spec.md#integers): `1` if the expiration time was set or updated.
    - [Integer reply](/content/develop/reference/protocol-spec.md#integers): `2` if the member was removed because the specified time is in the past.
* [Simple error reply](/content/develop/reference/protocol-spec.md#simple-errors):
    - if parsing failed, mandatory arguments are missing, unknown arguments are specified, or argument values are of the wrong type or out of range.
    - if the key exists but is not a set.

-tab-sep-

One of the following:
* [Array reply](/content/develop/reference/protocol-spec.md#arrays). For each member:
    - [Integer reply](/content/develop/reference/protocol-spec.md#integers): `-2` if no such member exists in the set, or the key does not exist.
    - [Integer reply](/content/develop/reference/protocol-spec.md#integers): `0` if the specified `NX`, `XX`, `GT`, or `LT` condition was not met.
    - [Integer reply](/content/develop/reference/protocol-spec.md#integers): `1` if the expiration time was set or updated.
    - [Integer reply](/content/develop/reference/protocol-spec.md#integers): `2` if the member was removed because the specified time is in the past.
* [Simple error reply](/content/develop/reference/protocol-spec.md#simple-errors):
    - if parsing failed, mandatory arguments are missing, unknown arguments are specified, or argument values are of the wrong type or out of range.
    - if the key exists but is not a set.

{{< /multitabs >}}

## See also

[`SEXPIRE`](/content/commands/sexpire.md) | [`SPEXPIRE`](/content/commands/spexpire.md) | [`SEXPIREAT`](/content/commands/sexpireat.md) | [`SADDEX`](/content/commands/saddex.md) | [`STTL`](/content/commands/sttl.md) | [`SPTTL`](/content/commands/spttl.md) | [`SEXPIRETIME`](/content/commands/sexpiretime.md) | [`SPEXPIRETIME`](/content/commands/spexpiretime.md) | [`SPERSIST`](/content/commands/spersist.md)

## Related topics

- [Set member expiration](/content/develop/data-types/sets.md#member-expiration)
