---
acl_categories:
- '@write'
- '@string'
- '@fast'
arguments:
- display_text: key
  key_spec_index: 0
  name: key
  type: key
- arguments:
  - display_text: ifeq-value
    name: ifeq-value
    token: IFEQ
    type: string
  - display_text: ifne-value
    name: ifne-value
    token: IFNE
    type: string
  - display_text: ifdeq-digest
    name: ifdeq-digest
    token: IFDEQ
    type: string
  - display_text: ifdne-digest
    name: ifdne-digest
    token: IFDNE
    type: string
  name: condition
  optional: true
  type: oneof
arity: -2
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
    standard: supported
    active_active: supported
  cloud:
    standard: supported
    active_active: supported
complexity: O(1) for IFEQ/IFNE, O(N) for IFDEQ/IFDNE where N is the length of the string value.
description: Conditionally removes the specified key based on value or hash digest comparison.
group: string
hidden: false
key_specs:
- RW: true
  begin_search:
    spec:
      index: 1
    type: index
  delete: true
  find_keys:
    spec:
      keystep: 1
      lastkey: 0
      limit: 0
    type: range
linkTitle: DELEX
railroad_diagram: /images/railroad/delex.svg
since: 8.4.0
summary: Conditionally removes the specified key based on value or hash digest comparison.
syntax_fmt: "DELEX key [IFEQ\_ifeq-value | IFNE\_ifne-value | IFDEQ\_ifdeq-digest\
  \ |\n  IFDNE\_ifdne-digest]"
title: DELEX
---
Conditionally removes the specified key based on value or hash digest comparison.

## Required arguments

<details open><summary><code>key</code></summary>

The name of the key to delete.

</details>

## Optional arguments

The following options condition the deletion on the key's current value or [hash digest](#hash-digest). Only one may be specified.

<details open><summary><code>IFEQ ifeq-value</code></summary>

Delete the key only if its value is equal to `ifeq-value`.

</details>

<details open><summary><code>IFNE ifne-value</code></summary>

Delete the key only if its value is not equal to `ifne-value`.

</details>

<details open><summary><code>IFDEQ ifdeq-digest</code></summary>

Delete the key only if its hash digest is equal to `ifdeq-digest`.

</details>

<details open><summary><code>IFDNE ifdne-digest</code></summary>

Delete the key only if its hash digest is not equal to `ifdne-digest`.

</details>

In 8.4, keys must be of type string when using one of the options above. If no options are specified, the key is removed regardless of its type.

## Examples

{{% redis-cli %}}
redis> SET key1 "Hello"
OK
redis> DELEX key1 IFEQ "World"
(integer) 0
redis> DELEX key1 IFEQ "Hello"
(integer) 1
redis> SET key2 "Hello"
OK
redis> DIGEST key2
"38e23bf5a2a77616"
redis> DELEX key2 IFDNE 38e23bf5a2a77616
(integer) 0
redis> DELEX key2 IFDEQ 38e23bf5a2a77616
(integer) 1
redis> EXISTS key2
(integer) 0
{{% /redis-cli %}}

## Details

### Hash Digest {#hash-digest}

A hash digest is a fixed-size numerical representation of a string value, computed using the XXH3 hash algorithm. Redis uses this hash digest for efficient comparison operations without needing to compare the full string content. You can retrieve a key's hash digest using the [`DIGEST`](/content/commands/digest.md) command, which returns it as a hexadecimal string that you can use with the `IFDEQ` and `IFDNE` options, and also the [`SET`](/content/commands/set.md) command's `IFDEQ` and `IFDNE` options.

## Redis Software and Redis Cloud compatibility

{{< command-compatibility >}}

## Return information

{{< multitabs id="return-info"
    tab1="RESP2"
    tab2="RESP3" >}}

One of the following:
- [Integer reply](/content/develop/reference/protocol-spec.md#integers): 0 if not deleted (the key does not exist or a specified `IFEQ/IFNE/IFDEQ/IFDNE` condition is false), or 1 if deleted.
- [Simple error reply](/content/develop/reference/protocol-spec.md#simple-errors) if the key exists but holds a value that is not a string and one of `IFEQ, IFNE, IFDEQ,` or `IFDNE` is specified.

-tab-sep-

One of the following:
- [Integer reply](/content/develop/reference/protocol-spec.md#integers): 0 if not deleted (the key does not exist or a specified `IFEQ/IFNE/IFDEQ/IFDNE` condition is false), or 1 if deleted.
- [Simple error reply](/content/develop/reference/protocol-spec.md#simple-errors) if the key exists but holds a value that is not a string and one of `IFEQ, IFNE, IFDEQ,` or `IFDNE` is specified.

{{< /multitabs >}}
