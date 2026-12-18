---
linkTitle: LLM message history
title: LLM Message History
url: '/develop/ai/redisvl/0.34.0/api/message_history/'
---


## SemanticMessageHistory

<a id="semantic-message-history-api"></a>

### `class SemanticMessageHistory(name, session_tag=None, prefix=None, vectorizer=None, distance_threshold=0.3, redis_client=None, redis_url='redis://localhost:6379', connection_kwargs=None, overwrite=False, create_index=True, **kwargs)`

Bases: `BaseMessageHistory`

Initialize message history with index

Semantic Message History stores the current and previous user text prompts
and LLM responses to allow for enriching future prompts with session
context. Message history is stored in individual user or LLM prompts and
responses.

* **Parameters:**
  * **name** (*str*) – The name of the message history index.
  * **session_tag** (*Optional* *[* *str* *]*) – Tag to be added to entries to link to a specific
    conversation session. Defaults to instance ULID.
  * **prefix** (*Optional* *[* *str* *]*) – Prefix for the keys for this message data.
    Defaults to None and will be replaced with the index name.
  * **vectorizer** (*Optional* *[* *BaseVectorizer* *]*) – The vectorizer used to create embeddings.
    Pass one explicitly. Omitting it is deprecated: it falls back to
    `HFTextVectorizer(model="sentence-transformers/all-mpnet-base-v2")`
    with a `DeprecationWarning`, and a future major release will make it
    required. Data already stored under the fallback only matches queries
    embedded with that same model.
  * **distance_threshold** (*float*) – The maximum semantic distance to be
    included in the context, in Redis COSINE units [0-2]. The threshold is compared with the
    distance Redis reports, which on FLOAT16 and BFLOAT16 vectors can
    fall a little outside [0-2], so 0 and 2 are not exact at the edges.
    Defaults to 0.3.
  * **redis_client** (*Optional* *[* *Redis* *]*) – A Redis client instance. Defaults to
    None.
  * **redis_url** (*str* *,* *optional*) – The redis url. Defaults to redis://localhost:6379.
  * **connection_kwargs** (*Dict* *[* *str* *,* *Any* *]*) – The connection arguments
    for the redis client. Defaults to empty {}.
  * **overwrite** (*bool*) – Whether or not to force overwrite the schema for
    the semantic message index. Defaults to false.
  * **create_index** (*bool*) – Whether RedisVL creates and validates the index.
    When False the constructor issues no index command at all: the
    index must already exist with a compatible schema, including a
    COSINE vector field, since thresholds are COSINE distances, and a live
    index whose prefix or storage type differs is not detected –
    which produces empty results rather than an error. See
    [`SemanticCache`]({{< relref "cache/#semanticcache" >}}) for a worked
    example, and [Install RedisVL]({{< relref "../user_guide/installation" >}}) for the ACL details.
    Defaults to True.
* **Raises:**
  * **TypeError** – If the distance threshold is not a real number, or is a
        bool.
  * **ValueError** – If the distance threshold is not between 0 and 2
        (Redis COSINE distance), or is NaN.
  * **ValueError** – If both create_index is False and overwrite is True.

The proposed schema will support a single vector embedding constructed
from either the prompt or response in a single string.

#### `add_message(message, session_tag=None)`

Insert a single prompt or response into the message history.
A timestamp is associated with it so that it can be later sorted
in sequential ordering after retrieval.

* **Parameters:**
  * **message** (*Dict* *[* *str* *,**str* *]*) – The user prompt or LLM response.
  * **session_tag** (*Optional* *[* *str* *]*) – Tag to be added to entry to link to a specific
    conversation session. Defaults to instance ULID.
* **Return type:**
  None

#### `add_messages(messages, session_tag=None)`

Insert a list of prompts and responses into the session memory.
A timestamp is associated with each so that they can be later sorted
in sequential ordering after retrieval.

* **Parameters:**
  * **messages** (*List* *[* *Dict* *[* *str* *,* *str* *]* *]*) – The list of user prompts and LLM responses.
  * **session_tag** (*Optional* *[* *str* *]*) – Tag to be added to entries to link to a specific
    conversation session. Defaults to instance ULID.
* **Return type:**
  None

#### `clear()`

Delete every message, leaving the index in place.

Clears by index membership, so it removes the documents the live index
covers. Available under `create_index=False`; dropping the index is
[delete](#delete).

> [!WARNING]
> Under `create_index=False` the live index is unverified, so if its
> prefix differs from this instance’s it removes documents this
> instance never wrote. See [Install RedisVL]({{< relref "../user_guide/installation" >}}).

* **Return type:**
  None

#### `count(session_tag=None)`

Count the number of messages in the conversation history.

* **Parameters:**
  **session_tag** (*Optional* *[* *str* *]*) – The session tag to filter messages by.
  If None, counts all messages in the history.

#### `delete()`

Remove every message and drop the search index.

* **Raises:**
  **ValueError** – If `create_index=False`. Use [clear](#clear) to
      remove the messages and leave the index standing.
* **Return type:**
  None

#### `drop(id=None)`

Remove a specific exchange from the message history.

* **Parameters:**
  **id** (*Optional* *[* *str* *]*) – The id of the message entry to delete.
  If None then the last entry is deleted.
* **Return type:**
  None

#### `get_recent(top_k=5, as_text=False, raw=False, session_tag=None, role=None)`

Retrieve the recent message history in sequential order.

* **Parameters:**
  * **top_k** (*int*) – The number of previous exchanges to return. Default is 5.
  * **as_text** (*bool*) – Whether to return the conversation as a single string,
    or list of alternating prompts and responses.
  * **raw** (*bool*) – Whether to return the full Redis hash entry or just the
    prompt and response
  * **session_tag** (*Optional* *[* *str* *]*) – Tag of the entries linked to a specific
    conversation session. Defaults to instance ULID.
  * **role** (*Optional* *[* *Union* *[* *str* *,* *List* *[* *str* *]* *]* *]*) – Filter messages by role(s).
    Can be a single role string ("system", "user", "llm", "tool") or
    a list of roles. If None, all roles are returned.
* **Returns:**
  A single string transcription of the session
  : or list of strings if as_text is false.
* **Return type:**
  Union[str, List[str]]
* **Raises:**
  **ValueError** – if top_k is not an integer greater than or equal to 0,
      or if role contains invalid values.

#### `get_relevant(prompt, as_text=False, top_k=5, fall_back=False, session_tag=None, raw=False, distance_threshold=None, role=None)`

Searches the message history for information semantically related to
the specified prompt.

This method uses vector similarity search with a text prompt as input.
It checks for semantically similar prompts and responses and gets
the top k most relevant previous prompts or responses to include as
context to the next LLM call.

* **Parameters:**
  * **prompt** (*str*) – The message text to search for in message history
  * **as_text** (*bool*) – Whether to return the prompts and responses as text
  * **JSON.** (*or as*)
  * **top_k** (*int*) – The number of previous messages to return. Default is 5.
  * **session_tag** (*Optional* *[* *str* *]*) – Tag of the entries linked to a specific
    conversation session. Defaults to instance ULID.
  * **distance_threshold** (*Optional* *[* *float* *]*) – The threshold for semantic
    vector distance, in Redis COSINE units [0-2]. Defaults to None,
    which uses the history’s threshold.
  * **fall_back** (*bool*) – Whether to drop back to recent conversation history
    if no relevant context is found.
  * **raw** (*bool*) – Whether to return the full Redis hash entry or just the
    message.
  * **role** (*Optional* *[* *Union* *[* *str* *,* *List* *[* *str* *]* *]* *]*) – Filter messages by role(s).
    Can be a single role string ("system", "user", "llm", "tool") or
    a list of roles. If None, all roles are returned.
* **Returns:**
  Either a list of strings, or a
  list of prompts and responses in JSON containing the most relevant.
* **Return type:**
  Union[List[str], List[Dict[str,str]]
* **Raises:**
  * **ValueError** – If top_k is not an integer greater or equal to 0, or if
        role contains invalid values.
  * **TypeError** – If distance_threshold is not a real number, or is a bool.
  * **ValueError** – If distance_threshold is not between 0 and 2, or is NaN.

#### `set_distance_threshold(threshold)`

Set the history’s semantic distance threshold.

* **Parameters:**
  **threshold** (*float*) – The maximum semantic distance to be included in
  the context, in Redis COSINE units [0-2].
* **Raises:**
  * **TypeError** – If the threshold is not a real number, or is a bool.
  * **ValueError** – If the threshold is not between 0 and 2 (Redis COSINE
        distance), or is NaN.
* **Return type:**
  None

#### `store(prompt, response, session_tag=None)`

Insert a prompt:response pair into the message history. A timestamp
is associated with each message so that they can be later sorted
in sequential ordering after retrieval.

* **Parameters:**
  * **prompt** (*str*) – The user prompt to the LLM.
  * **response** (*str*) – The corresponding LLM response.
  * **session_tag** (*Optional* *[* *str* *]*) – Tag to be added to entries to link to a specific
    conversation session. Defaults to instance ULID.
* **Return type:**
  None

#### `property messages: list[str] | list[dict[str, str]]`

Returns every message in the current session, oldest first.

The result is not bounded. For a bounded read of the latest messages,
use `get_recent(top_k=...)`.

## MessageHistory

<a id="message-history-api"></a>

### `class MessageHistory(name, session_tag=None, prefix=None, redis_client=None, redis_url='redis://localhost:6379', connection_kwargs=None, create_index=True, **kwargs)`

Bases: `BaseMessageHistory`

Initialize message history

Message History stores the current and previous user text prompts and
LLM responses to allow for enriching future prompts with session
context. Message history is stored in individual user or LLM prompts and
responses.

* **Parameters:**
  * **name** (*str*) – The name of the message history index.
  * **session_tag** (*Optional* *[* *str* *]*) – Tag to be added to entries to link to a specific
    conversation session. Defaults to instance ULID.
  * **prefix** (*Optional* *[* *str* *]*) – Prefix for the keys for this conversation data.
    Defaults to None and will be replaced with the index name.
  * **redis_client** (*Optional* *[* *Redis* *]*) – A Redis client instance. Defaults to
    None.
  * **redis_url** (*str* *,* *optional*) – The redis url. Defaults to redis://localhost:6379.
  * **connection_kwargs** (*Dict* *[* *str* *,* *Any* *]*) – The connection arguments
    for the redis client. Defaults to empty {}.
  * **create_index** (*bool*) – Whether RedisVL creates the index. When False
    the constructor issues no index command at all: the index must
    already exist over this name and prefix. This class never
    validates an existing index’s schema, so nothing further is
    verified either way – and as elsewhere, a live index whose
    prefix or storage type differs from this one is not detected and
    produces empty results rather than an error. See
    [`SemanticCache`]({{< relref "cache/#semanticcache" >}}) for a worked
    example, and [Install RedisVL]({{< relref "../user_guide/installation" >}}) for the ACL details.
    Defaults to True.

#### `async aadd_message(message, session_tag=None)`

Async version of [add_message](#add_message).

See [aget_recent](#aget_recent) for the connection caveats.

* **Parameters:**
  * **message** (*dict* *[* *str* *,* *str* *]*)
  * **session_tag** (*str* *|* *None*)
* **Return type:**
  None

#### `async aadd_messages(messages, session_tag=None)`

Async version of [add_messages](#add_messages).

See [aget_recent](#aget_recent) for the connection caveats.

* **Parameters:**
  * **messages** (*list* *[* *dict* *[* *str* *,* *str* *]* *]*)
  * **session_tag** (*str* *|* *None*)
* **Return type:**
  None

#### `async aclear()`

Async version of [clear](#clear).

See [aget_recent](#aget_recent) for the connection caveats.

* **Return type:**
  None

#### `async acount(session_tag=None)`

Async version of [count](#count).

See [aget_recent](#aget_recent) for the connection caveats.

#### `add_message(message, session_tag=None)`

Insert a single prompt or response into the message history.
A timestamp is associated with it so that it can be later sorted
in sequential ordering after retrieval.

* **Parameters:**
  * **message** (*Dict* *[* *str* *,**str* *]*) – The user prompt or LLM response.
  * **session_tag** (*Optional* *[* *str* *]*) – Tag to be added to entries to link to a specific
    conversation session. Defaults to instance ULID.
* **Return type:**
  None

#### `add_messages(messages, session_tag=None)`

Insert a list of prompts and responses into the message history.
A timestamp is associated with each so that they can be later sorted
in sequential ordering after retrieval.

* **Parameters:**
  * **messages** (*List* *[* *Dict* *[* *str* *,* *str* *]* *]*) – The list of user prompts and LLM responses.
  * **session_tag** (*Optional* *[* *str* *]*) – Tag to be added to entries to link to a specific
    conversation session. Defaults to instance ULID.
* **Return type:**
  None

#### `async adisconnect()`

Close the async Redis connection opened by the async methods.

* **Return type:**
  None

#### `async adrop(id=None)`

Async version of [drop](#drop).

See [aget_recent](#aget_recent) for the connection caveats.

* **Parameters:**
  **id** (*str* *|* *None*)
* **Return type:**
  None

#### `async aget_recent(top_k=5, as_text=False, raw=False, session_tag=None, role=None)`

Async version of [get_recent](#get_recent): the same query on an
[`AsyncSearchIndex`]({{< relref "searchindex/#asyncsearchindex" >}}), without blocking the loop.

Pass `redis_url` rather than a client to the history if you need the
async methods over Sentinel or Redis Cluster: those clients cannot be
converted to their async form. The async client is
bound to the event loop that made the first call, so call
[adisconnect](#adisconnect) before switching loops.

* **Parameters:**
  * **top_k** (*int*)
  * **as_text** (*bool*)
  * **raw** (*bool*)
  * **session_tag** (*str* *|* *None*)
  * **role** (*str* *|* *list* *[* *str* *]*  *|* *None*)
* **Return type:**
  list[str] | list[dict[str, str]]

#### `async astore(prompt, response, session_tag=None)`

Async version of [store](#store).

See [aget_recent](#aget_recent) for the connection caveats.

* **Parameters:**
  * **prompt** (*str*)
  * **response** (*str*)
  * **session_tag** (*str* *|* *None*)
* **Return type:**
  None

#### `clear()`

Delete every message, leaving the index in place.

Clears by index membership, so it removes the documents the live index
covers. Available under `create_index=False`; dropping the index is
[delete](#delete).

> [!WARNING]
> Under `create_index=False` the live index is unverified, so if its
> prefix differs from this instance’s it removes documents this
> instance never wrote. See [Install RedisVL]({{< relref "../user_guide/installation" >}}).

* **Return type:**
  None

#### `count(session_tag=None)`

Count the number of messages in the conversation history.

* **Parameters:**
  **session_tag** (*Optional* *[* *str* *]*) – The session tag to filter messages by.
  If None, counts all messages in the history.

#### `delete()`

Remove every message and drop the search index.

* **Raises:**
  **ValueError** – If `create_index=False`. Use [clear](#clear) to
      remove the messages and leave the index standing.
* **Return type:**
  None

#### `drop(id=None)`

Remove a specific exchange from the conversation history.

* **Parameters:**
  **id** (*Optional* *[* *str* *]*) – The id of the message entry to delete.
  If None then the last entry is deleted.
* **Return type:**
  None

#### `get_recent(top_k=5, as_text=False, raw=False, session_tag=None, role=None)`

Retrieve the recent message history in sequential order.

* **Parameters:**
  * **top_k** (*int*) – The number of previous messages to return. Default is 5.
  * **as_text** (*bool*) – Whether to return the conversation as a single string,
    or list of alternating prompts and responses.
  * **raw** (*bool*) – Whether to return the full Redis hash entry or just the
    prompt and response.
  * **session_tag** (*Optional* *[* *str* *]*) – Tag of the entries linked to a specific
    conversation session. Defaults to instance ULID.
  * **role** (*Optional* *[* *Union* *[* *str* *,* *List* *[* *str* *]* *]* *]*) – Filter messages by role(s).
    Can be a single role string ("system", "user", "llm", "tool") or
    a list of roles. If None, all roles are returned.
* **Returns:**
  A single string transcription of the messages
  : or list of strings if as_text is false.
* **Return type:**
  Union[str, List[str]]
* **Raises:**
  **ValueError** – if top_k is not an integer greater than or equal to 0,
      or if role contains invalid values.

#### `store(prompt, response, session_tag=None)`

Insert a prompt:response pair into the message history. A timestamp
is associated with each exchange so that they can be later sorted
in sequential ordering after retrieval.

* **Parameters:**
  * **prompt** (*str*) – The user prompt to the LLM.
  * **response** (*str*) – The corresponding LLM response.
  * **session_tag** (*Optional* *[* *str* *]*) – Tag to be added to entries to link to a specific
    conversation session. Defaults to instance ULID.
* **Return type:**
  None

#### `property aindex: `[`AsyncSearchIndex`]({{< relref "searchindex/#asyncsearchindex" >}})`  | None`

The AsyncSearchIndex used by the async methods, once created.

* **Returns:**
  The async search index, or None before the first
  async call.
* **Return type:**
  [AsyncSearchIndex]({{< relref "searchindex/#asyncsearchindex" >}})

#### `property messages: list[str] | list[dict[str, str]]`

Returns every message in the current session, oldest first.

The result is not bounded. For a bounded read of the latest messages,
use `get_recent(top_k=...)`.
