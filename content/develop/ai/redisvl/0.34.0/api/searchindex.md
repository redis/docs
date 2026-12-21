---
linkTitle: Search index classes
title: Search Index Classes
url: '/develop/ai/redisvl/0.34.0/api/searchindex/'
---


| Class                                     | Description                                                                                                      |
|-------------------------------------------|------------------------------------------------------------------------------------------------------------------|
| [SearchIndex](#searchindex-api)           | Primary class to write, read, and search across data structures in Redis.                                        |
| [AsyncSearchIndex](#asyncsearchindex-api) | Async version of the SearchIndex to write, read, and search across data structures in Redis.                     |
| [SearchResults](#searchresults-api)       | List of result documents returned by a query, which also reports result completeness.                            |
| [BulkResult](#bulkresult-api)             | Outcome of a bulk operation: how many documents matched, how many were processed, and whether the run completed. |

<a id="searchindex-api"></a>

## SearchIndex

### `class SearchIndex(schema, redis_client=None, redis_url=None, connection_kwargs=None, validate_on_load=False, owns_client=None, **kwargs)`

A search index class for interacting with Redis as a vector database.

The SearchIndex is instantiated with a reference to a Redis database and an
IndexSchema (YAML path or dictionary object) that describes the various
settings and field configurations.

```python
from redisvl.index import SearchIndex

# initialize the index object with schema from file
index = SearchIndex.from_yaml(
    "schemas/schema.yaml",
    redis_url="redis://localhost:6379",
    validate_on_load=True
)

# create the index
index.create(overwrite=True, drop=False)

# data is an iterable of dictionaries
index.load(data)

# delete index and data
index.delete(drop=True)
```

Pass `redis_client` to use a client you configured yourself. The index
leaves such a client open when it is disconnected or garbage collected;
pass `owns_client=True` to hand that responsibility over.

```python
from redis import Redis
from redisvl.index import SearchIndex

client = Redis.from_url("redis://localhost:6379", socket_timeout=5)
index = SearchIndex.from_yaml("schemas/schema.yaml", redis_client=client)
```

Initialize the RedisVL search index with a schema and either a Redis
client or a URL string with other connection kwargs.

* **Parameters:**
  * **schema** ([*IndexSchema*]({{< relref "schema/#indexschema" >}})) – Index schema object.
  * **redis_client** (*Optional* *[* *Redis* *]*) – An
    instantiated redis client.
  * **redis_url** (*Optional* *[* *str* *]*) – The URL of the Redis server to
    connect to.
  * **connection_kwargs** (*Dict* *[* *str* *,* *Any* *]* *,* *optional*) – Redis client connection
    args.
  * **validate_on_load** (*bool* *,* *optional*) – Whether to validate data against schema
    when loading. Defaults to False.
  * **owns_client** (*Optional* *[* *bool* *]* *,* *optional*) – Whether the index closes
    the Redis client when the index is disconnected or garbage
    collected. Defaults to None, meaning the index owns a client
    only if it created one itself. Pass True to hand over a client
    you created, or False to keep one the index would otherwise
    close, in which case closing it becomes your responsibility.
* **Raises:**
  * **ValueError** – If `schema` is not an IndexSchema.
  * **TypeError** – If `redis_client` is the wrong flavour, or if a
        keyword that no longer exists is passed. `connection_args`
        and `redis_kwargs` are both now `connection_kwargs`.

#### `aggregate(*args, **kwargs)`

Perform an aggregation operation against the index.

Wrapper around the aggregation API that adds the index name
to the query and passes along the rest of the arguments
to the redis-py ft().aggregate() method.

* **Returns:**
  Raw Redis aggregation results.
* **Return type:**
  Result

#### `batch_query(queries, batch_size=10)`

Execute a batch of queries and process results.

* **Parameters:**
  * **queries** (*Sequence* *[* *BaseQuery* *]*)
  * **batch_size** (*int*)
* **Return type:**
  list[list[dict[str, *Any*]]]

#### `batch_search(queries, batch_size=10)`

Perform a search against the index for multiple queries.

This method takes a list of queries and optionally query params and
returns a list of Result objects for each query. Results are
returned in the same order as the queries.

NOTE: Cluster users may need to incorporate hash tags into their query
to avoid cross-slot operations.

* **Parameters:**
  * **queries** (*List* *[* *SearchParams* *]*) – The queries to search for.
  * **batch_size** (*int* *,* *optional*) – The number of queries to search for at a time.
    Defaults to 10.
* **Returns:**
  The search results for each query.
* **Return type:**
  List[Result]

#### `clear()`

Clear all keys in Redis associated with the index, leaving the index
available and in-place for future insertions or updates.

NOTE: This method requires custom behavior for Redis Cluster because
here, we can’t easily give control of the keys we’re clearing to the
user so they can separate them based on hash tag.

> [!NOTE]
> The sweep enumerates through the index, so it removes only what the
> index currently returns, and it can stop early – against an index
> still being backfilled, or when a page’s keys cannot be deleted. The
> returned count is the only signal, and `0` does not distinguish an
> empty index from a sweep that deleted nothing. Re-running is safe.

* **Returns:**
  Count of records deleted from Redis.
* **Return type:**
  int

#### `create(overwrite=False, drop=False)`

Create an index in Redis with the current schema and properties.

* **Parameters:**
  * **overwrite** (*bool* *,* *optional*) – Whether to overwrite the index if it
    already exists. Defaults to False.
  * **drop** (*bool* *,* *optional*) – Whether to drop all keys associated with the
    index in the case of overwriting. Defaults to False.
* **Raises:**
  * **RuntimeError** – If the index already exists and ‘overwrite’ is False.
  * **ValueError** – If no fields are defined for the index.
* **Return type:**
  None

```python
# create an index in Redis; only if one does not exist with given name
index.create()

# overwrite an index in Redis without dropping associated data
index.create(overwrite=True)

# overwrite an index in Redis; drop associated data (clean slate)
index.create(overwrite=True, drop=True)
```

#### `delete(drop=True)`

Delete the search index while optionally dropping all keys associated
with the index.

`FT.DROPINDEX` resolves index aliases, so if this schema’s name happens
to be an alias, the index the alias points at is dropped instead – along
with its documents when `drop` is True. [exists](#exists) reports an alias
as absent to keep [create](#create) away from this path.

* **Parameters:**
  **drop** (*bool* *,* *optional*) – Delete the key / documents pairs in the
  index. Defaults to True.
* **Raises:**
  [**RedisSearchError**]({{< relref "exceptions/#redissearcherror" >}}) – If the index cannot be deleted, for example when it
      does not exist. The original `redis-py` exception is available
      as `__cause__`.

#### `disconnect()`

Close the Redis client if this index owns it.

Always invalidates the cached SQL schema. When the index does not own
the client (see `owns_client`), the client is left open and the
index remains usable.

#### `drop_by_filter(filter_expression, *, batch_size=500, dry_run=False, allow_all=False, on_progress=None)`

Delete every document matching a filter expression.

Redis has no server-side "delete by query", so RedisVL resolves the
matching document keys and removes them with non-blocking `UNLINK` in
batches. Matching documents leave the result set as they are deleted, so
this re-queries from offset 0 each round (the same strategy as
[clear](#clear)) and is not subject to the `MAXSEARCHRESULTS` limit
(provided `batch_size` itself does not exceed it).

* **Parameters:**
  * **filter_expression** (*Union* *[* *str* *,* [*FilterExpression*]({{< relref "filter/#filterexpression" >}}) *]*) – Selects the
    documents to delete. Prefer the escaping builders (`Tag`,
    `Num`, `Text`…) over raw filter strings; **never
    string-concatenate untrusted input into a filter** — unlike a
    read query, an injected predicate here deletes data.
  * **batch_size** (*int*) – Number of documents to resolve and unlink per
    round-trip. Defaults to 500.
  * **dry_run** (*bool*) – If True, report how many documents *would* be
    deleted (via a count query) without deleting anything.
  * **allow_all** (*bool*) – Must be True to run against a match-all filter
    (empty/`"*"`/`None`). Prefer [clear](#clear) to intentionally
    empty the index.
  * **on_progress** (*Optional* *[* *Callable* *[* *[* *int* *,* *int* *]* *,* *None* *]* *]*) – Called after each
    batch with `(processed, matched)` — the cumulative documents
    deleted and the total matched at the start. Invoked
    synchronously (do not pass a coroutine); raising from it aborts
    the run (already-deleted documents stay deleted).
* **Returns:**
  `matched`/`processed` counts, plus `completed`
  (False if the runaway backstop tripped, or if the run stopped on a
  batch it could not remove) and `dry_run`. Read the fields
  explicitly (`result.processed`, `result.completed`).
* **Return type:**
  [BulkResult](#bulkresult)

> [!NOTE]
> [update_by_filter](#update_by_filter) (bulk partial update), [drop_documents](#drop_documents)
> / [drop_keys](#drop_keys) (delete by id/key), [clear](#clear) (delete all).

> [!NOTE]
> This operation is **not atomic** across the match set. Each key is
> unlinked atomically, but batches are applied incrementally with no
> rollback, so a crash or connection error mid-run leaves the already
> -deleted documents gone and the rest in place. Deletes are
> idempotent: re-running the same call after a failure removes only
> whatever still matches, converging on the intended state.

#### `drop_documents(ids, batch_size=500)`

Remove documents from the index by their document IDs.

This method converts document IDs to Redis keys automatically by applying
the index’s key prefix and separator configuration.

NOTE: Cluster users will need to incorporate hash tags into their
document IDs and only call this method with documents from a single hash
tag at a time.

* **Parameters:**
  * **ids** (*Union* *[* *str* *,* *List* *[* *str* *]* *]*) – The document ID or IDs to remove from the index.
  * **batch_size** (*int*) – Number of documents to delete per round-trip
    (standalone Redis only; cluster deletes in a single call after
    the shared-hash-tag check).
* **Returns:**
  Count of documents deleted from Redis.
* **Return type:**
  int
* **Raises:**
  **ValueError** – On Redis Cluster, if the resolved keys do not all share
      a hash tag (a cross-slot `DELETE` is not permitted).

#### `drop_keys(keys, batch_size=500)`

Remove a specific entry or entries from the index by it’s key ID.

Uses `UNLINK` rather than `DEL` so memory reclamation runs on a
background thread. This avoids blocking the main thread when a large
number of keys are dropped at once (for example, scope-targeted
`SemanticCache` invalidation). The returned count is unchanged.

Large key lists are unlinked in chunks of `batch_size`. On Redis
Cluster, keys are unlinked individually so a chunk that spans hash
slots does not raise `CROSSSLOT`.

* **Parameters:**
  * **keys** (*Union* *[* *str* *,* *List* *[* *str* *]* *]*) – The document ID or IDs to remove from the index.
  * **batch_size** (*int*) – Number of keys to unlink per round-trip.
* **Returns:**
  Count of records deleted from Redis.
* **Return type:**
  int

> [!NOTE]
> The returned count can be lower than the number of keys requested,
> either because a key did not exist or, on Redis Cluster, because its
> `UNLINK` failed — a per-key cluster failure is logged rather than
> raised so one bad key does not abort the batch, and the count alone
> cannot tell the two cases apart. A single key passed as a `str` is
> not batched, so a failure there does propagate to the caller.

#### `exists()`

Check if the index exists in Redis.

* **Returns:**
  True if the index exists, False otherwise.
* **Return type:**
  bool
* **Raises:**
  [**RedisSearchError**]({{< relref "exceptions/#redissearcherror" >}}) – If the check fails for any reason other than the
      index not existing, such as a connection failure or insufficient
      permissions. The original `redis-py` exception is available as
      `__cause__`.

#### `expire_keys(keys, ttl)`

Set the expiration time for a specific entry or entries in Redis.

* **Parameters:**
  * **keys** (*Union* *[* *str* *,* *List* *[* *str* *]* *]*) – The entry ID or IDs to set the expiration for.
  * **ttl** (*int*) – The time-to-live in seconds.
* **Return type:**
  int | list[int]

#### `fetch(id)`

Fetch an object from Redis by id.

The id is typically either a unique identifier,
or derived from some domain-specific metadata combination
(like a document id or chunk id).

* **Parameters:**
  **id** (*str*) – The specified unique identifier for a particular
  document indexed in Redis.
* **Returns:**
  The fetched object, or None if no
  : object exists under that id.
* **Return type:**
  Optional[Dict[str, Any]]

#### `classmethod from_dict(schema_dict, **kwargs)`

Create a SearchIndex from a dictionary.

* **Parameters:**
  **schema_dict** (*Dict* *[* *str* *,* *Any* *]*) – A dictionary containing the schema.
* **Returns:**
  A RedisVL SearchIndex object.
* **Return type:**
  [SearchIndex](#searchindex)

```python
from redisvl.index import SearchIndex

index = SearchIndex.from_dict({
    "index": {
        "name": "my-index",
        "prefix": "rvl",
        "storage_type": "hash",
    },
    "fields": [
        {"name": "doc-id", "type": "tag"}
    ]
}, redis_url="redis://localhost:6379")
```

#### `classmethod from_existing(name, redis_client=None, redis_url=None, **kwargs)`

Initialize from an existing search index in Redis by index name.

* **Parameters:**
  * **name** (*str*) – Name of the search index in Redis.
  * **redis_client** (*Optional* *[* *Redis* *]*) – An
    instantiated redis client.
  * **redis_url** (*Optional* *[* *str* *]*) – The URL of the Redis server to
    connect to.
  * **owns_client** (*Optional* *[* *bool* *]* *,* *optional*) – Whether the index closes
    the client. Defaults to True when this method created the
    client from redis_url, and False when you supplied one.
  * **connection_kwargs** (*Optional* *[* *Dict* *[* *str* *,* *Any* *]* *]*) – Redis client
    connection args, used only when this method creates the
    client from `redis_url`. Other keyword arguments are
    treated the same way.
* **Raises:**
  **ValueError** – If redis_url or redis_client is not provided.

#### `classmethod from_yaml(schema_path, **kwargs)`

Create a SearchIndex from a YAML schema file.

* **Parameters:**
  **schema_path** (*str*) – Path to the YAML schema file.
* **Returns:**
  A RedisVL SearchIndex object.
* **Return type:**
  [SearchIndex](#searchindex)

```python
from redisvl.index import SearchIndex

index = SearchIndex.from_yaml("schemas/schema.yaml", redis_url="redis://localhost:6379")
```

#### `info(name=None)`

Get information about the index.

* **Parameters:**
  **name** (*str* *,* *optional*) – Index name to fetch info about.
  Defaults to None.
* **Returns:**
  A dictionary containing the information about the index.
* **Return type:**
  dict

#### `invalidate_sql_schema_cache()`

Clear cached sql-redis executors and schema state for this index.

* **Return type:**
  None

#### `key(id)`

Construct a redis key as a combination of an index key prefix (optional)
and specified id.

The id is typically either a unique identifier, or
derived from some domain-specific metadata combination (like a document
id or chunk id).

* **Parameters:**
  **id** (*str*) – The specified unique identifier for a particular
  document indexed in Redis.
* **Returns:**
  The full Redis key including key prefix and value as a string.
* **Return type:**
  str

#### `listall()`

List all search indices in Redis database.

* **Returns:**
  The list of indices in the database.
* **Return type:**
  List[str]

#### `load(data, id_field=None, keys=None, ttl=None, preprocess=None, batch_size=None)`

Load objects to the Redis database. Returns the list of keys loaded
to Redis.

RedisVL automatically handles constructing the object keys, batching,
optional preprocessing steps, and setting optional expiration
(TTL policies) on keys.

* **Parameters:**
  * **data** (*Iterable* *[* *Any* *]*) – An iterable of objects to store.
  * **id_field** (*Optional* *[* *str* *]* *,* *optional*) – Specified field used as the id
    portion of the redis key (after the prefix) for each
    object. Defaults to None.
  * **keys** (*Optional* *[* *Iterable* *[* *str* *]* *]* *,* *optional*) – Optional iterable of keys.
    Must match the length of objects if provided. Defaults to None.
  * **ttl** (*Optional* *[* *int* *]* *,* *optional*) – Time-to-live in seconds for each key.
    Defaults to None.
  * **preprocess** (*Optional* *[* *Callable* *]* *,* *optional*) – A function to preprocess
    objects before storage. Defaults to None.
  * **batch_size** (*Optional* *[* *int* *]* *,* *optional*) – Number of objects to write in
    a single Redis pipeline execution. Defaults to class’s
    default batch size.
* **Returns:**
  List of keys loaded to Redis.
* **Return type:**
  List[str]
* **Raises:**
  * [**SchemaValidationError**]({{< relref "exceptions/#schemavalidationerror" >}}) – If validation fails when validate_on_load is enabled.
  * [**RedisVLError**]({{< relref "exceptions/#redisvlerror" >}}) – If there’s an error loading data to Redis.

#### `paginate(query, page_size=30)`

Execute a given query against the index and return results in
paginated batches.

This method accepts a RedisVL query instance, enabling pagination of
results which allows for subsequent processing over each batch with a
generator.

* **Parameters:**
  * **query** (*BaseQuery*) – The search query to be executed.
  * **page_size** (*int* *,* *optional*) – The number of results to return in each
    batch. Defaults to 30.
* **Yields:**
  A generator yielding non-empty `SearchResults` batches.
* **Raises:**
  * **TypeError** – If the page_size argument is not of type int.
  * **ValueError** – If the page_size argument is less than or equal to zero.
* **Return type:**
  *Generator*

```python
# Iterate over paginated search results in batches of 10
for result_batch in index.paginate(query, page_size=10):
    # Process each batch of results
    pass
```

> [!NOTE]
> The page_size parameter controls the number of items each result
> batch contains. Adjust this value based on performance
> considerations and the expected volume of search results.

> [!NOTE]
> For stable pagination, the query must have a sort_by clause on a
> **unique** field. Redis documents that `LIMIT` without sorting is
> non-deterministic, so pages may otherwise repeat or miss documents.
> Very deep pagination is also bounded server-side by
> `search-max-search-results` (1,000,000 by default, but 10,000 on
> some managed tiers), past which the search errors rather than ending.

> [!NOTE]
> A yielded batch may contain fewer than `page_size` documents, and an
> empty batch is never yielded. On Redis 8+ a matched document whose
> data expires while the search is running is skipped; each batch
> reports how many were skipped via `dropped_count` (and
> `complete`), including skips inherited from a page that was dropped
> in its entirety. Pagination still runs to the end of the result set in
> that case.

#### `query(query)`

Execute a query on the index.

This method takes a BaseQuery, AggregationQuery, or HybridQuery object directly, and
handles post-processing of the search.

* **Parameters:**
  **query** (*Union* *[* *BaseQuery* *,* *AggregationQuery* *,* [*HybridQuery*]({{< relref "query/#hybridquery" >}}) *]*) – The query to run.
* **Returns:**
  A list of search results.
* **Return type:**
  List[Result]

```python
from redisvl.query import VectorQuery

query = VectorQuery(
    vector=[0.16, -0.34, 0.98, 0.23],
    vector_field_name="embedding",
    num_results=3
)

results = index.query(query)
```

#### `search(query, query_params=None)`

Perform a search against the index.

Wrapper around the search API that adds the index name
to the query and passes the query and its parameters to
redis-py’s `ft().search()`.

* **Parameters:**
  * **query** (*str* *|* *Query*) – The query string or redis-py `Query` to run.
  * **query_params** (*dict* *[* *str* *,* *Any* *]*  *|* *None*) – Values for the parameters
    the query refers to, such as a query vector. Defaults to None.
* **Returns:**
  The search results as a redis-py `Result`, on every
  protocol.
* **Return type:**
  Result

#### `update_by_filter(filter_expression, values, *, batch_size=500, dry_run=False, allow_all=False, on_progress=None)`

Set `values` on every document matching a filter expression.

This is a partial update: fields not present in `values` are left
untouched. For hash indexes the fields are written with `HSET`; for
JSON indexes they are merged at the document root (`$`) with
`JSON.MERGE` (RFC 7396), so nested objects merge recursively, arrays
are replaced wholesale, and a `None` value deletes that path.

The read phase (an `FT.AGGREGATE` cursor) is drained in full *before*
any write, holding every matching key in memory in between. Interleaving
the two does not terminate: RediSearch has no in-place update, so each
write appends a new, higher document id ahead of the cursor, which hands
that document back to be written again. Memory use is therefore
proportional to the match count; for very large match sets, narrow the
filter and run in partitions (see "Bulk Delete and Update" in the
search-and-indexing concepts guide).

* **Parameters:**
  * **filter_expression** (*Union* *[* *str* *,* [*FilterExpression*]({{< relref "filter/#filterexpression" >}}) *]*) – Selects the
    documents to update. Prefer the escaping builders (`Tag`,
    `Num`…) over raw filter strings; **never string-concatenate
    untrusted input into a filter** — an injected predicate here
    mutates data.
  * **values** (*Dict* *[* *str* *,* *Any* *]*) – Field/value pairs to set on each match.
    Values are written **as-is with no schema validation** (unlike
    [load](#load)): callers must pre-encode vectors/bytes and format
    numerics as the schema expects. For JSON indexes, keys must
    match the document’s JSON **layout**, not the schema field name
    — a field indexed at a nested path (e.g. `$.metadata.status`)
    must be passed nested (`{"metadata": {"status": ...}}`);
    passing the flat field name writes the wrong path and leaves the
    indexed field unchanged. Only static values are supported (no
    callable/expression transforms).
  * **batch_size** (*int*) – Number of documents to update per round-trip.
  * **dry_run** (*bool*) – If True, report how many documents *would* be
    updated without writing anything.
  * **allow_all** (*bool*) – Must be True to run against a match-all filter.
  * **on_progress** (*Optional* *[* *Callable* *[* *[* *int* *,* *int* *]* *,* *None* *]* *]*) – Called after each
    write batch with `(processed, matched)`. Invoked synchronously
    (do not pass a coroutine); raising from it aborts the run.
* **Returns:**
  `matched`/`processed` counts, plus `completed`
  (always True for update — it runs to completion or raises) and
  `dry_run`.
* **Return type:**
  [BulkResult](#bulkresult)

> [!NOTE]
> [drop_by_filter](#drop_by_filter), [load](#load) (validated whole-document
> upsert by key).

> [!NOTE]
> This operation is **not atomic** across the match set. Each
> document is updated atomically (one `HSET`/`JSON.MERGE`), but
> batches use a non-transactional pipeline and are applied
> incrementally with no rollback, so a crash or connection error
> mid-run can leave some documents updated and others not. Because
> the update is a fixed field set, it is idempotent: re-running the
> same call after a failure converges on the intended state.

Keys are resolved before writing, so a document may be deleted by
another client in between. Each write is conditional on the key
still existing (applied atomically), so such a document is
**skipped rather than recreated** as a partial document; it simply
isn’t counted in `processed`. `processed` therefore reflects the
documents actually written, which can be less than `matched` under
concurrent deletion.

`processed` counts **distinct** documents — a document is written
*at most* once, even though the resolving cursor can emit it on more
than one page — but there is no *at least* once guarantee. It can
exceed `matched` if the match set grew after the initial count, and
fall short of it either from a concurrent deletion or because the
cursor itself returned fewer rows than matched (which Redis
documents as possible). A short `processed` is therefore not
evidence of any particular cause.

#### `property client: Redis | RedisCluster | None`

The underlying redis-py client object.

#### `property key_separator: str`

The optional separator between a defined prefix and key value in
forming a Redis key.

#### `property name: str`

The name of the Redis search index.

#### `property prefix: str`

The key prefix used in forming Redis keys.

For multi-prefix indexes, returns the first prefix.

#### `property prefixes: list[str]`

All key prefixes configured for this index.

#### `property storage_type: StorageType`

The underlying storage type for the search index; either
hash or json.

<a id="asyncsearchindex-api"></a>

## AsyncSearchIndex

### `class AsyncSearchIndex(schema, *, redis_url=None, redis_client=None, connection_kwargs=None, validate_on_load=False, owns_client=None, **kwargs)`

A search index class for interacting with Redis as a vector database in
async-mode.

The AsyncSearchIndex is instantiated with a reference to a Redis database
and an IndexSchema (YAML path or dictionary object) that describes the
various settings and field configurations.

```python
from redisvl.index import AsyncSearchIndex

# initialize the index object with schema from file
index = AsyncSearchIndex.from_yaml(
    "schemas/schema.yaml",
    redis_url="redis://localhost:6379",
    validate_on_load=True
)

# create the index
await index.create(overwrite=True, drop=False)

# data is an iterable of dictionaries
await index.load(data)

# delete index and data
await index.delete(drop=True)
```

Pass `redis_client` to use a client you configured yourself. The index
leaves such a client open when it is disconnected or garbage collected;
pass `owns_client=True` to hand that responsibility over.

```python
from redis.asyncio import Redis
from redisvl.index import AsyncSearchIndex

client = Redis.from_url("redis://localhost:6379", socket_timeout=5)
index = AsyncSearchIndex.from_yaml("schemas/schema.yaml", redis_client=client)
```

Initialize the RedisVL async search index with a schema.

* **Parameters:**
  * **schema** ([*IndexSchema*]({{< relref "schema/#indexschema" >}})) – Index schema object.
  * **redis_url** (*Optional* *[* *str* *]* *,* *optional*) – The URL of the Redis server to
    connect to.
  * **redis_client** (*Optional* *[* *AsyncRedis* *]*) – An
    instantiated redis client.
  * **connection_kwargs** (*Optional* *[* *Dict* *[* *str* *,* *Any* *]* *]*) – Redis client connection
    args.
  * **validate_on_load** (*bool* *,* *optional*) – Whether to validate data against schema
    when loading. Defaults to False.
  * **owns_client** (*Optional* *[* *bool* *]* *,* *optional*) – Whether the index closes
    the Redis client when the index is disconnected or garbage
    collected. Defaults to None, meaning the index owns a client
    only if it created one itself. Pass True to hand over a client
    you created, or False to keep one the index would otherwise
    close, in which case closing it becomes your responsibility.
* **Raises:**
  * **ValueError** – If `schema` is not an IndexSchema.
  * **TypeError** – If `redis_client` is the wrong flavour, or if a
        keyword that no longer exists is passed. `connection_args`
        and `redis_kwargs` are both now `connection_kwargs`.

#### `async aggregate(*args, **kwargs)`

Perform an aggregation operation against the index.

Wrapper around the aggregation API that adds the index name
to the query and passes along the rest of the arguments
to the redis-py ft().aggregate() method.

* **Returns:**
  Raw Redis aggregation results.
* **Return type:**
  Result

#### `async batch_query(queries, batch_size=10)`

Asynchronously execute a batch of queries and process results.

* **Parameters:**
  * **queries** (*list* *[* *BaseQuery* *]*)
  * **batch_size** (*int*)
* **Return type:**
  list[list[dict[str, *Any*]]]

#### `async batch_search(queries, batch_size=10)`

Asynchronously execute a batch of search queries.

This method takes a list of search queries and executes them in batches
to improve performance when dealing with multiple queries.

NOTE: Cluster users may need to incorporate hash tags into their query
to avoid cross-slot operations.

* **Parameters:**
  * **queries** (*List* *[* *SearchParams* *]*) – A list of search queries to execute.
    Each query can be either a string or a tuple of (query, params).
  * **batch_size** (*int* *,* *optional*) – The number of queries to execute in each
    batch. Defaults to 10.
* **Returns:**
  A list of search results corresponding to each query.
* **Return type:**
  List[Result]

```python
queries = [
    "hello world",
    ("goodbye world", {"num_results": 5}),
]

results = await index.batch_search(queries)
```

#### `async clear()`

Clear all keys in Redis associated with the index, leaving the index
available and in-place for future insertions or updates.

NOTE: This method requires custom behavior for Redis Cluster because here,
we can’t easily give control of the keys we’re clearing to the user so they
can separate them based on hash tag.

See [clear](#clear) for the sweep’s caveats, which apply
identically here.

* **Returns:**
  Count of records deleted from Redis.
* **Return type:**
  int

#### `async create(overwrite=False, drop=False)`

Asynchronously create an index in Redis with the current schema
: and properties.

* **Parameters:**
  * **overwrite** (*bool* *,* *optional*) – Whether to overwrite the index if it
    already exists. Defaults to False.
  * **drop** (*bool* *,* *optional*) – Whether to drop all keys associated with the
    index in the case of overwriting. Defaults to False.
* **Raises:**
  * **RuntimeError** – If the index already exists and ‘overwrite’ is False.
  * **ValueError** – If no fields are defined for the index.
* **Return type:**
  None

```python
# create an index in Redis; only if one does not exist with given name
await index.create()

# overwrite an index in Redis without dropping associated data
await index.create(overwrite=True)

# overwrite an index in Redis; drop associated data (clean slate)
await index.create(overwrite=True, drop=True)
```

#### `async delete(drop=True)`

Delete the search index.

`FT.DROPINDEX` resolves index aliases, so if this schema’s name happens
to be an alias, the index the alias points at is dropped instead – along
with its documents when `drop` is True. [exists](#exists) reports an alias
as absent to keep [create](#create) away from this path.

* **Parameters:**
  **drop** (*bool* *,* *optional*) – Delete the documents in the index.
  Defaults to True.
* **Raises:**
  [**RedisSearchError**]({{< relref "exceptions/#redissearcherror" >}}) – If the index cannot be deleted, for example when it
      does not exist. The original `redis-py` exception is available
      as `__cause__`.

#### `async disconnect()`

Close the Redis client if this index owns it.

Always invalidates the cached SQL schema. When the index does not own
the client (see `owns_client`), the client is left open and the
index remains usable.

#### `disconnect_sync()`

Close an owned Redis client from synchronous code.

For callers outside an event loop, such as `__del__` or a shutdown
hook. Honours `owns_client` exactly as [disconnect](#disconnect) does.

Does nothing if a loop is already running, since it cannot await the
close from inside one. Use [disconnect](#disconnect) there.

#### `async drop_by_filter(filter_expression, *, batch_size=500, dry_run=False, allow_all=False, on_progress=None)`

Delete every document matching a filter expression (async).

See [drop_by_filter](#drop_by_filter) for full semantics.

* **Parameters:**
  * **filter_expression** (*str* *|* [*FilterExpression*]({{< relref "filter/#filterexpression" >}}))
  * **batch_size** (*int*)
  * **dry_run** (*bool*)
  * **allow_all** (*bool*)
  * **on_progress** (*Callable* *[* *[* *int* *,* *int* *]* *,* *None* *]*  *|* *None*)
* **Return type:**
  [BulkResult](#bulkresult)

#### `async drop_documents(ids, batch_size=500)`

Remove documents from the index by their document IDs.

This method converts document IDs to Redis keys automatically by applying
the index’s key prefix and separator configuration.

NOTE: Cluster users will need to incorporate hash tags into their
document IDs and only call this method with documents from a single hash
tag at a time.

* **Parameters:**
  * **ids** (*Union* *[* *str* *,* *List* *[* *str* *]* *]*) – The document ID or IDs to remove from the index.
  * **batch_size** (*int*) – Number of documents to delete per round-trip
    (standalone Redis only; cluster deletes in a single call after
    the shared-hash-tag check).
* **Returns:**
  Count of documents deleted from Redis.
* **Return type:**
  int
* **Raises:**
  **ValueError** – On Redis Cluster, if the resolved keys do not all share
      a hash tag (a cross-slot `DELETE` is not permitted).

#### `async drop_keys(keys, batch_size=500)`

Remove a specific entry or entries from the index by it’s key ID.

Uses `UNLINK` rather than `DEL` so memory reclamation runs on a
background thread. This avoids blocking the main thread when a large
number of keys are dropped at once (for example, scope-targeted
`SemanticCache` invalidation). The returned count is unchanged.

Large key lists are unlinked in chunks of `batch_size`. On Redis
Cluster, keys are unlinked individually so a chunk that spans hash
slots does not raise `CROSSSLOT`.

* **Parameters:**
  * **keys** (*Union* *[* *str* *,* *List* *[* *str* *]* *]*) – The document ID or IDs to remove from the index.
  * **batch_size** (*int*) – Number of keys to unlink per round-trip.
* **Returns:**
  Count of records deleted from Redis.
* **Return type:**
  int

> [!NOTE]
> The returned count can be lower than the number of keys requested,
> either because a key did not exist or, on Redis Cluster, because its
> `UNLINK` failed — a per-key cluster failure is logged rather than
> raised so one bad key does not abort the batch, and the count alone
> cannot tell the two cases apart. A single key passed as a `str` is
> not batched, so a failure there does propagate to the caller.

#### `async exists()`

Check if the index exists in Redis.

* **Returns:**
  True if the index exists, False otherwise.
* **Return type:**
  bool
* **Raises:**
  [**RedisSearchError**]({{< relref "exceptions/#redissearcherror" >}}) – If the check fails for any reason other than the
      index not existing, such as a connection failure or insufficient
      permissions. The original `redis-py` exception is available as
      `__cause__`.

#### `async expire_keys(keys, ttl)`

Set the expiration time for a specific entry or entries in Redis.

* **Parameters:**
  * **keys** (*Union* *[* *str* *,* *List* *[* *str* *]* *]*) – The entry ID or IDs to set the expiration for.
  * **ttl** (*int*) – The time-to-live in seconds.
* **Return type:**
  int | list[int]

#### `async fetch(id)`

Asynchronously fetch an object from Redis by id. The id is typically
either a unique identifier, or derived from some domain-specific
metadata combination (like a document id or chunk id).

* **Parameters:**
  **id** (*str*) – The specified unique identifier for a particular
  document indexed in Redis.
* **Returns:**
  The fetched object, or None if no
  : object exists under that id.
* **Return type:**
  Optional[Dict[str, Any]]

#### `classmethod from_dict(schema_dict, **kwargs)`

Create a SearchIndex from a dictionary.

* **Parameters:**
  **schema_dict** (*Dict* *[* *str* *,* *Any* *]*) – A dictionary containing the schema.
* **Returns:**
  A RedisVL SearchIndex object.
* **Return type:**
  [SearchIndex](#searchindex)

```python
from redisvl.index import SearchIndex

index = SearchIndex.from_dict({
    "index": {
        "name": "my-index",
        "prefix": "rvl",
        "storage_type": "hash",
    },
    "fields": [
        {"name": "doc-id", "type": "tag"}
    ]
}, redis_url="redis://localhost:6379")
```

#### `async classmethod* from_existing(name, redis_client=None, redis_url=None, **kwargs)`

Initialize from an existing search index in Redis by index name.

* **Parameters:**
  * **name** (*str*) – Name of the search index in Redis.
  * **redis_client** (*Optional* *[* *Redis* *]*) – An
    instantiated redis client.
  * **redis_url** (*Optional* *[* *str* *]*) – The URL of the Redis server to
    connect to.
  * **owns_client** (*Optional* *[* *bool* *]* *,* *optional*) – Whether the index closes
    the client. Defaults to True when this method created the
    client from redis_url, and False when you supplied one.
  * **connection_kwargs** (*Optional* *[* *Dict* *[* *str* *,* *Any* *]* *]*) – Redis client
    connection args, used only when this method creates the
    client from `redis_url`. Other keyword arguments are
    treated the same way.

#### `classmethod from_yaml(schema_path, **kwargs)`

Create a SearchIndex from a YAML schema file.

* **Parameters:**
  **schema_path** (*str*) – Path to the YAML schema file.
* **Returns:**
  A RedisVL SearchIndex object.
* **Return type:**
  [SearchIndex](#searchindex)

```python
from redisvl.index import SearchIndex

index = SearchIndex.from_yaml("schemas/schema.yaml", redis_url="redis://localhost:6379")
```

#### `async info(name=None)`

Get information about the index.

* **Parameters:**
  **name** (*str* *,* *optional*) – Index name to fetch info about.
  Defaults to None.
* **Returns:**
  A dictionary containing the information about the index.
* **Return type:**
  dict

#### `invalidate_sql_schema_cache()`

Clear cached sql-redis executors and schema state for this index.

* **Return type:**
  None

#### `key(id)`

Construct a redis key as a combination of an index key prefix (optional)
and specified id.

The id is typically either a unique identifier, or
derived from some domain-specific metadata combination (like a document
id or chunk id).

* **Parameters:**
  **id** (*str*) – The specified unique identifier for a particular
  document indexed in Redis.
* **Returns:**
  The full Redis key including key prefix and value as a string.
* **Return type:**
  str

#### `async listall()`

List all search indices in Redis database.

* **Returns:**
  The list of indices in the database.
* **Return type:**
  List[str]

#### `load(data, id_field=None, keys=None, ttl=None, preprocess=None, concurrency=None, batch_size=None)`

Asynchronously load objects to Redis. Returns the list of keys loaded
to Redis.

RedisVL automatically handles constructing the object keys, batching,
optional preprocessing steps, and setting optional expiration
(TTL policies) on keys.

* **Parameters:**
  * **data** (*Iterable* *[* *Any* *]*) – An iterable of objects to store.
  * **id_field** (*Optional* *[* *str* *]* *,* *optional*) – Specified field used as the id
    portion of the redis key (after the prefix) for each
    object. Defaults to None.
  * **keys** (*Optional* *[* *Iterable* *[* *str* *]* *]* *,* *optional*) – Optional iterable of keys.
    Must match the length of objects if provided. Defaults to None.
  * **ttl** (*Optional* *[* *int* *]* *,* *optional*) – Time-to-live in seconds for each key.
    Defaults to None.
  * **preprocess** (*Optional* *[* *Callable* *]* *,* *optional*) – A function to
    preprocess objects before storage. Defaults to None.
  * **batch_size** (*Optional* *[* *int* *]* *,* *optional*) – Number of objects to write in
    a single Redis pipeline execution. Defaults to class’s
    default batch size.
  * **concurrency** (*int* *|* *None*)
* **Returns:**
  List of keys loaded to Redis.
* **Return type:**
  List[str]
* **Raises:**
  * [**SchemaValidationError**]({{< relref "exceptions/#schemavalidationerror" >}}) – If validation fails when validate_on_load is enabled.
  * [**RedisVLError**]({{< relref "exceptions/#redisvlerror" >}}) – If there’s an error loading data to Redis.

```python
data = [{"test": "foo"}, {"test": "bar"}]

# simple case
keys = await index.load(data)

# set 360 second ttl policy on data
keys = await index.load(data, ttl=360)

# load data with predefined keys
keys = await index.load(data, keys=["rvl:foo", "rvl:bar"])

# load data with preprocessing step
def add_field(d):
    d["new_field"] = 123
    return d
keys = await index.load(data, preprocess=add_field)
```

#### `async paginate(query, page_size=30)`

Execute a given query against the index and return results in
paginated batches.

This method accepts a RedisVL query instance, enabling async pagination
of results which allows for subsequent processing over each batch with a
generator.

* **Parameters:**
  * **query** (*BaseQuery*) – The search query to be executed.
  * **page_size** (*int* *,* *optional*) – The number of results to return in each
    batch. Defaults to 30.
* **Yields:**
  An async generator yielding non-empty `SearchResults` batches.
* **Raises:**
  * **TypeError** – If the page_size argument is not of type int.
  * **ValueError** – If the page_size argument is less than or equal to zero.
* **Return type:**
  *AsyncGenerator*

```python
# Iterate over paginated search results in batches of 10
async for result_batch in index.paginate(query, page_size=10):
    # Process each batch of results
    pass
```

> [!NOTE]
> The page_size parameter controls the number of items each result
> batch contains. Adjust this value based on performance
> considerations and the expected volume of search results.

> [!NOTE]
> For stable pagination, the query must have a sort_by clause on a
> **unique** field. Redis documents that `LIMIT` without sorting is
> non-deterministic, so pages may otherwise repeat or miss documents.
> Very deep pagination is also bounded server-side by
> `search-max-search-results` (1,000,000 by default, but 10,000 on
> some managed tiers), past which the search errors rather than ending.

> [!NOTE]
> A yielded batch may contain fewer than `page_size` documents, and an
> empty batch is never yielded. On Redis 8+ a matched document whose
> data expires while the search is running is skipped; each batch
> reports how many were skipped via `dropped_count` (and
> `complete`), including skips inherited from a page that was dropped
> in its entirety. Pagination still runs to the end of the result set in
> that case.

#### `async query(query)`

Asynchronously execute a query on the index.

This method takes a BaseQuery, AggregationQuery, HybridQuery, or SQLQuery object
directly, runs the search, and handles post-processing of the search.

* **Parameters:**
  **query** (*Union* *[* *BaseQuery* *,* *AggregationQuery* *,* [*HybridQuery*]({{< relref "query/#hybridquery" >}}) *,* [*SQLQuery*]({{< relref "query/#sqlquery" >}}) *]*) – The query to run.
* **Returns:**
  A list of search results.
* **Return type:**
  List[Result]

```python
from redisvl.query import VectorQuery

query = VectorQuery(
    vector=[0.16, -0.34, 0.98, 0.23],
    vector_field_name="embedding",
    num_results=3
)

results = await index.query(query)
```

#### `async search(query, query_params=None)`

Perform an async search against the index.

Wrapper around the search API that adds the index name
to the query and passes the query and its parameters to
redis-py’s `ft().search()`.

* **Parameters:**
  * **query** (*str* *|* *Query*) – The query string or redis-py `Query` to run.
  * **query_params** (*dict* *[* *str* *,* *Any* *]*  *|* *None*) – Values for the parameters
    the query refers to, such as a query vector. Defaults to None.
* **Returns:**
  The search results as a redis-py `Result`, on every
  protocol.
* **Return type:**
  Result

#### `async update_by_filter(filter_expression, values, *, batch_size=500, dry_run=False, allow_all=False, on_progress=None)`

Set `values` on every document matching a filter expression (async).

See [update_by_filter](#update_by_filter) for full semantics.

* **Parameters:**
  * **filter_expression** (*str* *|* [*FilterExpression*]({{< relref "filter/#filterexpression" >}}))
  * **values** (*dict* *[* *str* *,* *Any* *]*)
  * **batch_size** (*int*)
  * **dry_run** (*bool*)
  * **allow_all** (*bool*)
  * **on_progress** (*Callable* *[* *[* *int* *,* *int* *]* *,* *None* *]*  *|* *None*)
* **Return type:**
  [BulkResult](#bulkresult)

#### `property client: Redis | RedisCluster | None`

The underlying redis-py client object.

#### `property key_separator: str`

The optional separator between a defined prefix and key value in
forming a Redis key.

#### `property name: str`

The name of the Redis search index.

#### `property prefix: str`

The key prefix used in forming Redis keys.

For multi-prefix indexes, returns the first prefix.

#### `property prefixes: list[str]`

All key prefixes configured for this index.

#### `property storage_type: StorageType`

The underlying storage type for the search index; either
hash or json.

<a id="searchresults-api"></a>

## SearchResults

### `class SearchResults(iterable=(), dropped_count=0)`

A list of result documents that also reports result completeness.

This is a drop-in `list` — iteration, indexing, `len()`, and every other
list operation behave exactly as before, so existing callers need no
changes. It additionally carries:

- `dropped_count`: the number of matched documents that were skipped
  because their field payload came back missing (the Redis 8.8+
  background-search TTL/expiry race); `0` in the normal case.
- `complete`: `False` when `dropped_count > 0`, i.e. the result set may
  be missing one or more matches that the server reported but could not
  materialize.

Callers that need completeness guarantees — audit/compliance queries, eval
harnesses, or agents making control-flow decisions — can inspect these to
detect and react to a partial result (e.g. retry, reconcile against a
`CountQuery`, or annotate a downstream answer as incomplete). Everyone else
can ignore them. Note that operations returning a new list (slicing,
`sorted()`, concatenation) yield a plain `list` without this metadata.

* **Parameters:**
  * **iterable** (*Any*)
  * **dropped_count** (*int*)

#### `property complete: bool`

True when no matched documents were dropped from this result set.

<a id="bulkresult-api"></a>

## BulkResult

### `class BulkResult(matched, processed, completed=True, dry_run=False)`

Outcome of a bulk operation ([drop_by_filter](#drop_by_filter) /
[update_by_filter](#update_by_filter)).

Because bulk operations are not atomic across the match set, the result
distinguishes how many documents matched from how many were actually
processed, and whether the run ran to completion. Read the fields
explicitly (`result.processed` / `result.matched` / `result.completed`).

* **Parameters:**
  * **matched** (*int*)
  * **processed** (*int*)
  * **completed** (*bool*)
  * **dry_run** (*bool*)

#### `matched`

Documents matching the filter when the run started.

* **Type:**
  int

#### `processed`

Documents actually deleted/updated (for `dry_run`,
the number that *would* be processed).

* **Type:**
  int

#### `completed`

False if the run stopped early — a delete hit its
runaway backstop under heavy concurrent inserts, or a delete batch
twice removed nothing (its keys failed to delete, or the index is
listing documents whose keys are already gone). Re-run to finish;
check the logged warning first, since the second case will not
resolve itself.

* **Type:**
  bool

#### `dry_run`

True if this was a preview and nothing was mutated.

* **Type:**
  bool
