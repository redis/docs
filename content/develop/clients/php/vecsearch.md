---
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
description: Learn how to index and query vector embeddings with Redis
linkTitle: Index and query vectors
title: Index and query vectors
scope: example
relatedPages:
- /develop/clients/php/queryjson
- /develop/ai/search-and-query
topics:
- Redis Search
- JSON
- hash
- vectors
weight: 30
---

[Redis Search](/content/develop/ai/search-and-query/_index.md)
lets you index vector fields in [hash](/content/develop/data-types/hashes.md)
or [JSON](/content/develop/data-types/json/_index.md) objects (see the
[Vectors](/content/develop/ai/search-and-query/vectors/_index.md) 
reference page for more information).
Among other things, vector fields can store *text embeddings*, which are AI-generated vector
representations of the semantic information in pieces of text. The
[vector distance](/content/develop/ai/search-and-query/vectors/_index.md#distance-metrics)
between two embeddings indicates how similar they are semantically. By comparing the
similarity of an embedding generated from some query text with embeddings stored in hash
or JSON fields, Redis can retrieve documents that closely match the query in terms
of their meaning.

The example below uses the [HuggingFace](https://huggingface.co/) model
[`all-MiniLM-L6-v2`](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2)
to generate the vector embeddings to store and index with Redis Search.
The code is first demonstrated for hash documents with a
separate section to explain the
[differences with JSON documents](#differences-with-json-documents).

> [!NOTE]
> From [v3.0.0](https://github.com/predis/predis/releases/tag/v3.0.0) onwards,
> `Predis` uses query dialect 2 by default.
> Redis Search methods such as [`ftSearch()`](/content/commands/ft.search.md)
> will explicitly request this dialect, overriding the default set for the server.
> See
> [Query dialects](/content/develop/ai/search-and-query/advanced-concepts/dialects.md)
> for more information.

## Initialize

You can use the [TransformersPHP](https://transformers.codewithkyrian.com/)
library to create the vector embeddings. Install the library with the following
command:

```bash
composer require codewithkyrian/transformers
```

## Import dependencies

Import the following classes and function in your source file:

{{< clients-example set="home_query_vec" step="import" lang_filter="PHP" description="Foundational: Import required libraries for vector embeddings, Redis operations, and search functionality" difficulty="beginner" >}}
{{< /clients-example >}}

## Create a tokenizer instance

The code below shows how to use the
[`all-MiniLM-L6-v2`](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2)
tokenizer to generate the embeddings. The vectors that represent the
embeddings have 384 dimensions, regardless of the length of the input
text. Here, the `pipeline()` call creates the `$extractor` function that
generates embeddings from text.

The `all-MiniLM-L6-v2` model expects mean pooling followed by normalization
to unit length (see the
[`all-MiniLM-L6-v2`](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2)
page for more information). In TransformersPHP v0.6.2, the `normalize: true`
option has no effect. The `$embed()` function below calls `$extractor()` with
mean pooling and then normalizes the vector itself:

{{< clients-example set="home_query_vec" step="model" lang_filter="PHP" description="Foundational: Initialize a TransformersPHP pipeline and an embed function that generates normalized vector embeddings from text" difficulty="beginner" >}}
{{< /clients-example >}}

## Create the index

Connect to Redis and delete any index previously created with the
name `vector_idx`. (The
[`ftdropindex()`](/content/commands/ft.dropindex.md)
call throws an exception if the index doesn't already exist, which is
why you need the `try...catch` block.)

{{< clients-example set="home_query_vec" step="connect" lang_filter="PHP" description="Foundational: Connect to a Redis server and clean up existing vector indexes" difficulty="beginner" >}}
{{< /clients-example >}}

Next, create the index.
The schema in the example below includes three fields: the text content to index, a
[tag](/content/develop/ai/search-and-query/advanced-concepts/tags.md)
field to represent the "genre" of the text, and the embedding vector generated from
the original text content. The `embedding` field specifies
[HNSW](/content/develop/ai/search-and-query/vectors/_index.md#hnsw-index) 
indexing, the
[L2](/content/develop/ai/search-and-query/vectors/_index.md#distance-metrics)
vector distance metric, `Float32` values to represent the vector's components,
and 384 dimensions, as required by the `all-MiniLM-L6-v2` embedding model.

The `CreateArguments` parameter to [`ftcreate()`](/content/commands/ft.create.md)
specifies hash objects for storage and a prefix `doc:` that identifies the hash objects
to index.

{{< clients-example set="home_query_vec" step="create_index" lang_filter="PHP" description="Foundational: Create a vector search index for hash documents with HNSW algorithm and L2 distance metric" difficulty="intermediate" >}}
{{< /clients-example >}}

### Compress vectors with SQ8

From Redis 8.12, an `HNSW` field can store its vectors with
[SQ8](/content/develop/ai/search-and-query/vectors/_index.md#hnsw-vector-compression),
an 8-bit scalar quantization that uses less memory at some cost in search
accuracy. To use it, add `'COMPRESSION', 'SQ8'` to the attributes of the `VectorField`. You can also add `'TRAINING_THRESHOLD'` and a value.
The training threshold is the number of vectors that the field
keeps at full precision before Redis learns the quantization parameters.
SQ8 supports only `FLOAT32` and `FLOAT16` vectors. The client doesn't check this, so the server rejects other types when you create the index.

{{< clients-example set="hnsw_sq8" step="hnsw_sq8" lang_filter="PHP" description="Vector compression: Create an HNSW vector field with SQ8 compression and a training threshold, then check the settings that FT.INFO reports" difficulty="intermediate" >}}
{{< /clients-example >}}

## Add data

You can now supply the data objects, which will be indexed automatically
when you add them with [`hmset()`](/content/commands/hset.md), as long as
you use the `doc:` prefix specified in the index definition.

Use the `$embed()` function as shown below to create the embedding that
represents the `content` field.

To add an embedding as a field of a hash object, you must encode the
vector array as a binary string. The built-in
[`pack()`](https://www.php.net/manual/en/function.pack.php) function is a convenient
way to do this in PHP, using the `g*` format specifier to denote a packed
array of `float` values. Note that if you are using
[JSON](/content/develop/data-types/json/_index.md)
objects to store your documents instead of hashes, then you should store
the `float` array directly without first converting it to a binary
string (see [Differences with JSON documents](#differences-with-json-documents)
below).

{{< clients-example set="home_query_vec" step="add_data" lang_filter="PHP" description="Foundational: Store hash documents with vector embeddings generated from text content" difficulty="beginner" >}}
{{< /clients-example >}}

### Bulk import with HIMPORT

From Redis Open Source 8.10, you can also add the documents with the
[`HIMPORT`](/content/commands/himport.md) command family. This creates the same
hashes as `hmset()`, but lets Redis store them as
[compact hashes](/content/develop/data-types/hashes.md#compact-hashes), which use
less memory when many keys share the same field names. Redis Search indexes
these hashes in the same way.

Declare the field names once by calling `himport()` with
[`PREPARE`](/content/commands/himport-prepare.md), then create each
document by calling it with [`SET`](/content/commands/himport-set.md), passing only
its values, in the same order as the field names. Use a
[pipeline](/content/develop/clients/php/transpipe.md) to send all the
imports in one round trip:

{{< clients-example set="home_query_vec" step="himport_data" lang_filter="PHP" description="Bulk ingestion: Import hash documents with vector embeddings as compact hashes using HIMPORT PREPARE and a pipeline of HIMPORT SET calls" difficulty="intermediate" buildsUpon="add_data" >}}
{{< /clients-example >}}

`HIMPORT SET` replaces any existing key, so running this code after the
`hmset()` calls leaves you with the same three documents.

> [!NOTE]
> `HIMPORT` requires `Predis` v3.6.0 or later, and `Predis` marks its
> support as experimental, so the API might change. Redis Cloud and
> Redis Software don't support `HIMPORT`.

## Run a query

After you have created the index and added the data, you are ready to run a query.
To do this, you must create another embedding vector from your chosen query
text. Redis calculates the vector distance between the query vector and each
embedding vector in the index as it runs the query. You can request the results to be
sorted to rank them in order of ascending distance.

The code below creates the query embedding using the `$embed()` function, as with
the indexing, and passes it as a parameter when the query executes (see
[Vector search](/content/develop/ai/search-and-query/query/vector-search.md)
for more information about using query parameters with embeddings).
The query is a
[K nearest neighbors (KNN)](/content/develop/ai/search-and-query/vectors/_index.md#knn-vector-search)
search that sorts the results in order of vector distance from the query vector.

The results are returned as an array with the number of results in the
first element. The remaining elements are alternating pairs with the
key of the returned document (for example, `doc:0`) first, followed by an array containing
the fields you requested (again as alternating key-value pairs).

{{< clients-example set="home_query_vec" step="query" lang_filter="PHP" description="Vector similarity search: Find semantically similar documents by comparing query embeddings with indexed vectors using L2 distance" difficulty="intermediate" >}}
{{< /clients-example >}}

Assuming you have added the code from the steps above to your source file,
it is now ready to run, but note that it may take a while to complete when
you run it for the first time (which happens because the tokenizer must download the
`all-MiniLM-L6-v2` model data before it can
generate the embeddings). When you run the code, it outputs the following result text:

```
Number of results: 3
Key: doc:0
Field: vector_distance, Value: 0.133717402816
Key: doc:1
Field: vector_distance, Value: 0.621603608131
Key: doc:2
Field: vector_distance, Value: 1.46157670021
```

The exact distances may differ slightly on your system.

Note that the results are ordered according to the value of the `vector_distance`
field, with the lowest distance indicating the greatest similarity to the query.
As you would expect, the text *"That is a very happy person"* (from the `doc:0`
document)
is the result judged to be most similar in meaning to the query text
*"That is a happy person"*.

## Differences with JSON documents

Indexing JSON documents is similar to hash indexing, but there are some
important differences. JSON allows much richer data modeling with nested fields, so
you must supply a [path](/content/develop/data-types/json/path.md) in the schema
to identify each field you want to index. However, you can declare a short alias for each
of these paths to avoid typing it in full for
every query. Also, you must specify `JSON` with the `on()` option when you create the index.

The code below shows these differences, but the index is otherwise very similar to
the one created previously for hashes:

{{< clients-example set="home_query_vec" step="json_index" lang_filter="PHP" description="Foundational: Create a vector search index for JSON documents with JSON paths and field aliases" difficulty="intermediate" >}}
{{< /clients-example >}}

Use [`jsonset()`](/content/commands/json.set.md) to add the data
instead of [`hmset()`](/content/commands/hset.md). The arrays
that specify the fields have roughly the same structure as the ones used for
`hmset()` but you should use the standard library function
[`json_encode()`](https://www.php.net/manual/en/function.json-encode.php)
to generate a JSON string representation of the array.

An important difference with JSON indexing is that the vectors are
specified using arrays instead of binary strings. Add the
embedding as an array field without using the `pack()` function as you
would with a hash.

{{< clients-example set="home_query_vec" step="json_data" lang_filter="PHP" description="Foundational: Store JSON documents with vector embeddings as lists (different from hash binary format)" difficulty="beginner" >}}
{{< /clients-example >}}

The query is almost identical to the one for the hash documents. This
demonstrates how the right choice of aliases for the JSON paths can
save you having to write complex queries. An important thing to notice
is that the vector parameter for the query is still specified as a
binary string (using the `pack()` function), even though the data for
the `embedding` field of the JSON was specified as an array.

{{< clients-example set="home_query_vec" step="json_query" lang_filter="PHP" description="Vector similarity search: Query JSON documents using vector embeddings with field aliases for simplified syntax" difficulty="intermediate" >}}
{{< /clients-example >}}

Apart from the `jdoc:` prefixes for the keys, the result from the JSON
query is the same as for hash:

```
Number of results: 3
Key: jdoc:0
Field: vector_distance, Value: 0.133717402816
Key: jdoc:1
Field: vector_distance, Value: 0.621603608131
Key: jdoc:2
Field: vector_distance, Value: 1.46157670021
```

## Learn more

See
[Vector search](/content/develop/ai/search-and-query/query/vector-search.md)
for more information about the indexing options, distance metrics, and query format
for vectors.

{{< embed-md "iris-for-developers.md" >}}
