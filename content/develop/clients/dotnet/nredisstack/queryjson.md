---
aliases:
- /develop/clients/dotnet/queryjson
- /develop/connect/clients/dotnet/queryjson/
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
description: Learn how to use Redis Search with JSON and hash documents.
linkTitle: Index and query documents
title: Index and query documents
scope: example
relatedPages:
- /develop/clients/dotnet/vecsearch
- /develop/ai/search-and-query
topics:
- Redis Search
- JSON
- hash
weight: 30
---

This example shows how to create a
[search index](/content/develop/ai/search-and-query/indexing/_index.md)
for [JSON](/content/develop/data-types/json/_index.md) documents and
run queries against the index. It then goes on to show the slight differences
in the equivalent code for [hash](/content/develop/data-types/hashes.md)
documents.

> [!NOTE]
> From [v1.0.0](https://github.com/redis/NRedisStack/releases/tag/v1.0.0)
> onwards, `NRedisStack` uses query dialect 2 by default.
> Redis Search methods such as [`FT().Search()`](/content/commands/ft.search.md)
> will explicitly request this dialect, overriding the default set for the server.
> See
> [Query dialects](/content/develop/ai/search-and-query/advanced-concepts/dialects.md)
> for more information.

## Initialize

Make sure that you have [Redis Open Source](/content/operate/oss_and_stack/_index.md)
or another Redis server available. Also install the
[`NRedisStack`](/content/develop/clients/dotnet/_index.md) client library if you
haven't already done so. 

Add the following dependencies:

{{< clients-example set="cs_home_json" step="import" description="Foundational: Import required libraries for Redis Search, JSON operations, and search functionality" difficulty="beginner" >}}
{{< /clients-example >}}

## Create data

Create some test data to add to the database:

{{< clients-example set="cs_home_json" step="create_data" description="Foundational: Define sample user data structures for indexing and querying" difficulty="beginner" >}}
{{< /clients-example >}}

## Add the index

Connect to your Redis database. The code below shows the most
basic connection but see
[Connect to the server](/content/develop/clients/dotnet/connect.md)
to learn more about the available connection options.

{{< clients-example set="cs_home_json" step="connect" description="Foundational: Establish a connection to a Redis server for query operations" difficulty="beginner" >}}
{{< /clients-example >}}

Delete any existing index called `idx:users` and any keys that start with `user:`.

{{< clients-example set="cs_home_json" step="cleanup_json" description="Foundational: Clean up existing indexes and documents to prepare for fresh example data" difficulty="beginner" >}}
{{< /clients-example >}}

Create an index. In this example, only JSON documents with the key prefix `user:` are indexed. For more information, see [Query syntax](/content/develop/ai/search-and-query/query/_index.md).

{{< clients-example set="cs_home_json" step="make_index" description="Foundational: Create a search index for JSON documents with field definitions and key prefix filtering" difficulty="intermediate" >}}
{{< /clients-example >}}

## Add the data

Add the three sets of user data to the database as
[JSON](/content/develop/data-types/json/_index.md) objects.
If you use keys with the `user:` prefix then Redis will index the
objects automatically as you add them:

{{< clients-example set="cs_home_json" step="add_data" description="Foundational: Store JSON documents in Redis with automatic indexing based on key prefix" difficulty="beginner" >}}
{{< /clients-example >}}

## Query the data

You can now use the index to search the JSON objects. The
[query](/content/develop/ai/search-and-query/query/_index.md)
below searches for objects that have the text "Paul" in any field
and have an `age` value in the range 30 to 40:

{{< clients-example set="cs_home_json" step="query1" description="Query with filters: Search JSON documents using text matching and numeric range filters to find specific records" difficulty="intermediate" >}}
{{< /clients-example >}}

Specify query options to return only the `city` field:

{{< clients-example set="cs_home_json" step="query2" description="Query with field projection: Retrieve only specific fields from search results to reduce data transfer" difficulty="intermediate" >}}
{{< /clients-example >}}

Use an
[aggregation query](/content/develop/ai/search-and-query/query/aggregation.md)
to count all users in each city, with the results sorted by city.

{{< clients-example set="cs_home_json" step="query3" description="Aggregation queries: Use GROUP BY and COUNT operations to summarize and analyze indexed data" difficulty="advanced" >}}
{{< /clients-example >}}

### Skip the total count

A sorted query can finish sooner if Redis stops as soon as it has collected
the results you asked for. From `NRedisStack` 1.9.0, call `SetWithCount(false)`
on a `Query`, or `WithCount(false)` on an `AggregationRequest`, to request this
(`WITHOUTCOUNT`). Redis then caps the total that it reports at the size of your
`Limit()` window, so `TotalResults` isn't the number of matching documents.
Pass `true` to request an accurate count (`WITHCOUNT`), which makes Redis
process every match. See [`FT.SEARCH`](/content/commands/ft.search.md) and
[`FT.AGGREGATE`](/content/commands/ft.aggregate.md) for when each option
applies.

The example below creates an index of 20 items and runs the same sorted
query twice, once with each option:

{{< clients-example set="with_count" step="with_count" lang_filter="C#-Sync (NRedisStack)" description="Total counts: Request WITHOUTCOUNT or WITHCOUNT on a sorted query and compare the TotalResults values" difficulty="intermediate" >}}
{{< /clients-example >}}

## Differences with hash documents

Indexing for hash documents is very similar to JSON indexing but you
need to specify some slightly different options.

When you create the schema for a hash index, you don't need to
add aliases for the fields, since you use the basic names to access
the fields anyway. Also, you must set the `On` option to `IndexDataType.HASH`
in the `FTCreateParams` object when you create the index. The code below shows
these changes with a new index called `hash-idx:users`, which is otherwise the
same as the `idx:users` index used for JSON documents in the previous examples.

First, delete any existing index called `hash-idx:users` and any keys that start with `huser:`.

{{< clients-example set="cs_home_json" step="cleanup_hash" description="Foundational: Clean up existing hash indexes and documents to prepare for fresh example data" difficulty="beginner" >}}
{{< /clients-example >}}

Now create the new index:

{{< clients-example set="cs_home_json" step="make_hash_index" description="Foundational: Create a search index for hash documents with HASH index type and field definitions" difficulty="intermediate" >}}
{{< /clients-example >}}

You use [`HashSet()`](/content/commands/hset.md) to add the hash
documents instead of [`JSON.Set()`](/content/commands/json.set.md).
Also, you must add the fields as key-value pairs instead of combining them
into a single object.

{{< clients-example set="cs_home_json" step="add_hash_data" description="Foundational: Store hash documents in Redis with automatic indexing based on key prefix" difficulty="beginner" >}}
{{< /clients-example >}}

The query commands work the same here for hash as they do for JSON (but
the name of the hash index is different). The format of the result is
almost the same except that the fields are returned directly in the
`Document` object of the result (for JSON, the fields are all enclosed
in a string under the key `json`):

{{< clients-example set="cs_home_json" step="query1_hash" description="Query with filters: Search hash documents using text matching and numeric range filters (same as JSON queries)" difficulty="intermediate" >}}
{{< /clients-example >}}

### Bulk import with HIMPORT

From Redis Open Source 8.10, you can also add the hash documents with the
[`HIMPORT`](/content/commands/himport.md) command family. This creates the same
hashes as `HashSet()`, but lets Redis store them as
[compact hashes](/content/develop/data-types/hashes.md#compact-hashes), which use
less memory when many keys share the same field names. Redis Search indexes
these hashes in the same way.

Declare the field names once by creating a `HashImport` object with
`HashImport.Create()`. The client declares the field names on each connection
with [`HIMPORT PREPARE`](/content/commands/himport-prepare.md) the first time
you use the object there, so you don't call it yourself. Then create each
document with [`HashImportAsync()`](/content/commands/himport-set.md), passing
only its values, in the same order as the field names. Use a
[batch](/content/develop/clients/dotnet/transpipe.md) to send all the
imports in one round trip:

{{< clients-example set="cs_home_json" step="add_hash_himport" description="Bulk ingestion: Import hash documents as compact hashes using a HashImport fieldset and a batch of HIMPORT SET calls" difficulty="intermediate" buildsUpon="add_hash_data" >}}
{{< /clients-example >}}

`HashImportAsync()` replaces any existing key, so running this code after the
`HashSet()` calls leaves you with the same three documents. The query returns
the same result, although the fields can appear in a different order.

> [!NOTE]
> `HIMPORT` requires `StackExchange.Redis` v3.3.1 or later. If your
> `NRedisStack` version depends on an earlier version, add the
> `StackExchange.Redis` package to your project explicitly. Redis Cloud and
> Redis Software don't support `HIMPORT`.

## More information

See the [Redis Search](/content/develop/ai/search-and-query/_index.md) docs
for a full description of all query features with examples.
