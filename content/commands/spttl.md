---
acl_categories:
- '@read'
- '@set'
- '@fast'
arguments:
- display_text: key
  key_spec_index: 0
  name: key
  type: key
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
arity: -5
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
- readonly
- fast
compatibility:
  software:
    standard: unsupported
    active_active: unsupported
  cloud:
    standard: unsupported
    active_active: unsupported
complexity: O(N) where N is the number of specified members
description: Returns the TTL in milliseconds of a set member.
group: set
hidden: false
hints:
- nondeterministic_output
key_specs:
- RO: true
  access: true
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
linkTitle: SPTTL
railroad_diagram: /images/railroad/spttl.svg
since: 8.12.0
summary: Returns the TTL in milliseconds of a set member.
syntax_fmt: "SPTTL key MEMBERS\_nummembers member [member ...]"
title: SPTTL
---
This command works like [`STTL`](/content/commands/sttl.md), but returns the remaining TTL (time to live) of each member in milliseconds instead of seconds.

## Required arguments

<details open><summary><code>key</code></summary>

The name of the key that holds the set.

</details>

<details open><summary><code>MEMBERS nummembers member [member ...]</code></summary>

The set members to retrieve the remaining TTL for. `nummembers` is the number of members, followed by that many member names.

</details>

## Examples

{{< clients-example set="cmds_set_expiration" step="spttl" lang_filter="Python,Node.js,ioredis,Java-Sync,Go,C#-Sync (SE.Redis),PHP,Ruby" description="Remaining TTL in milliseconds: Check how many milliseconds are left before set members expire using SPTTL" difficulty="beginner" >}}
> SADD myset member1 member2
(integer) 2
> SPEXPIRE myset 300000 MEMBERS 1 member1
1) (integer) 1
> SPTTL myset MEMBERS 3 member1 member2 member3
1) (integer) 299993
2) (integer) -1
3) (integer) -2
{{< /clients-example >}}

## Redis Software and Redis Cloud compatibility

{{< command-compatibility >}}

## Return information

{{< multitabs id="spttl-return-info"
    tab1="RESP2"
    tab2="RESP3" >}}

* [Array reply](/content/develop/reference/protocol-spec.md#arrays). For each member:
    - [Integer reply](/content/develop/reference/protocol-spec.md#integers): `-2` if no such member exists in the set, or the key does not exist.
    - [Integer reply](/content/develop/reference/protocol-spec.md#integers): `-1` if the member exists but has no associated expiration.
    - [Integer reply](/content/develop/reference/protocol-spec.md#integers): the TTL in milliseconds.
* [Simple error reply](/content/develop/reference/protocol-spec.md#simple-errors):
    - if parsing failed, mandatory arguments are missing, unknown arguments are specified, or argument values are of the wrong type or out of range.
    - if the key exists but is not a set.

-tab-sep-

* [Array reply](/content/develop/reference/protocol-spec.md#arrays). For each member:
    - [Integer reply](/content/develop/reference/protocol-spec.md#integers): `-2` if no such member exists in the set, or the key does not exist.
    - [Integer reply](/content/develop/reference/protocol-spec.md#integers): `-1` if the member exists but has no associated expiration.
    - [Integer reply](/content/develop/reference/protocol-spec.md#integers): the TTL in milliseconds.
* [Simple error reply](/content/develop/reference/protocol-spec.md#simple-errors):
    - if parsing failed, mandatory arguments are missing, unknown arguments are specified, or argument values are of the wrong type or out of range.
    - if the key exists but is not a set.

{{< /multitabs >}}

## See also

[`SEXPIRE`](/content/commands/sexpire.md) | [`SPEXPIRE`](/content/commands/spexpire.md) | [`SEXPIREAT`](/content/commands/sexpireat.md) | [`SPEXPIREAT`](/content/commands/spexpireat.md) | [`SADDEX`](/content/commands/saddex.md) | [`STTL`](/content/commands/sttl.md) | [`SEXPIRETIME`](/content/commands/sexpiretime.md) | [`SPEXPIRETIME`](/content/commands/spexpiretime.md) | [`SPERSIST`](/content/commands/spersist.md)

## Related topics

- [Set member expiration](/content/develop/data-types/sets.md#member-expiration)
