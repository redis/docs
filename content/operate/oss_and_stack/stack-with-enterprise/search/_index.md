---
aliases:
- /stack/search/
Title: Redis Search
alwaysopen: false
categories:
- docs
- operate
- stack
description: null
hideListLinks: true
linkTitle: Redis Search
weight: 20
---
The [RediSearch 2.x module](https://redis.com/blog/introducing-redisearch-2-0/) is a source-available project that lets you build powerful search queries for open source Redis databases.
When combined with Redis Software, you can use the same protocols and [commands](/content/commands/_index.md?group=search,suggestion)
to run geo-replicated queries and full-text searches over efficient in-memory indexes.

## Index documents

Redis Search indexes documents, which are objects that represent data as field-value pairs. You can index more than one field per document, and these fields can represent text, numeric, or geospatial data types.

As the documents in your database change, the index automatically processes these changes to keep the search results up to date.

With indexes, you can do:
- Language-aware [fuzzy matching](/content/develop/ai/search-and-query/advanced-concepts/query_syntax.md#fuzzy-matching)
- Fast [auto-complete](/content/develop/ai/search-and-query/administration/overview.md#auto-complete)
- [Exact phrase matching](/content/develop/ai/search-and-query/advanced-concepts/query_syntax.md)
- [Numeric filtering](/content/develop/ai/search-and-query/advanced-concepts/query_syntax.md#numeric-filters-in-query)
- [Geo-radius queries](/content/develop/ai/search-and-query/advanced-concepts/query_syntax.md#geo-filters)

## Supported document types

You can store documents as Redis [hashes](/content/develop/data-types/hashes.md) or [JSON](/content/develop/data-types/json/_index.md). To search and query JSON documents, you also need to enable [JSON](/content/operate/oss_and_stack/stack-with-enterprise/json/_index.md) in your database.

### Hash documents

With Redis [hashes](/content/develop/data-types/hashes.md), each document is assigned to a single key and uses field-value pairs to represent the document's contents.

You can run [`HGETALL`](/content/commands/hgetall.md) to retrieve the entire hash document.

### JSON documents

You can index, search, and query JSON documents stored in your database.

For more information about how to search and query JSON documents, see the [quick start](/content/develop/get-started/search-tutorial/_index.md).

## Search features

For full-text searches, you can customize the field queries and ranking of the search results.
When querying, you can use multiple predicates that query text, numeric, and geospatial fields in one query.
You can also sort by a specific field and limit the results with an offset to produce customized results pages.

Redis Open Source supports [over 15 natural languages](/content/develop/ai/search-and-query/advanced-concepts/stemming.md) for stemming and includes auto-complete engines with specific commands that can provide real-time [interactive search suggestions](/content/commands/ft.sugadd.md).

## Redis Search in Active-Active databases

As a result of the new RediSearch architecture and methodology, [RediSearch 2.x supports Active-Active databases](/content/operate/oss_and_stack/stack-with-enterprise/search/search-active-active.md).
You can now serve your index information from geo-distributed database instances.

## Resharding indexed data

By moving the index out of the keyspace and structuring the data as hashes, RediSearch 2.x makes it possible to reshard the database.
When half of the data moves to the new shard, the index related to that data is created synchronously and Redis removes the keys from the index when it detects that the keys were deleted.
Because the index on the new shard is created synchronously though, it's expected that the resharding process will take longer than resharding of a database without Redis Search enabled.

## Limitations

- Redis Search capabilities are not supported with the [OSS Cluster API](/content/operate/rs/databases/configure/oss-cluster-api.md) before Redis Software 8.0. To use Redis Search with the OSS Cluster API on Redis Software 8.0 or later, the database must also be version 8.0 or later.

- Redis Search on [Flex databases](/content/operate/rs/flex/_index.md) supports a subset of Redis Search features. See [Index and search data in Flex databases](/content/operate/rs/flex/search.md).

## More info

- [Getting Started with RediSearch 2.0](https://redis.com/blog/getting-started-with-redisearch-2-0/)
- [Redis Search quick start](/content/develop/get-started/search-tutorial/_index.md)
- [Redis Search configuration](/content/operate/oss_and_stack/stack-with-enterprise/search/config.md)
- [Redis Search commands](/content/commands/_index.md?group=search,suggestion)
- [Redis Search references](/content/develop/ai/search-and-query/advanced-concepts/_index.md)
- [RediSearch source](https://github.com/RediSearch/RediSearch)
