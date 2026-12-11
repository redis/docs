---
Title: Database command requests
alwaysopen: false
categories:
- docs
- operate
- rs
description: Requests to run a Redis command on a database
headerRange: '[1-2]'
linkTitle: command
weight: $weight
---

| Method | Path | Description |
|--------|------|-------------|
| [POST](#post-bdbs-command) | `/v1/bdbs/{uid}/command` | Run a Redis command on a database |

## Run a database command {#post-bdbs-command}

```sh
POST /v1/bdbs/{uid}/command
```

Runs a Redis command on a database and returns the reply.

Admin users can run any command. Users with other roles that have the required permission can run only `SLOWLOG GET` and `SLOWLOG RESET`.

You can run commands only on Redis databases.

### Permissions

| Permission name | Roles |
|-----------------|-------|
| execute_redis_or_memcached_command | admin<br />cluster_member<br />cluster_viewer<br />db_member |

### Request {#post-request}

#### Example HTTP request

```sh
POST /v1/bdbs/1/command
```

#### Example JSON body

```json
{
    "command": "SLOWLOG GET",
    "args": ["10"]
}
```

#### Headers

| Key | Value | Description |
|-----|-------|-------------|
| Host | cnm.cluster.fqdn | Domain name |
| Accept | application/json | Accepted media type |

#### URL parameters

| Field | Type | Description |
|-------|------|-------------|
| uid | integer | The unique ID of the database |

#### Request body

| Field | Type | Description |
|-------|------|-------------|
| command | string | The command to run, including its subcommand, such as `SLOWLOG GET` (required) |
| args | array of strings | The command's arguments (optional) |

Users other than admin must set `command` to `SLOWLOG GET` or `SLOWLOG RESET` and pass any other arguments in `args`.

### Response {#post-response}

Returns a JSON object with a `response` field that contains the command's reply.

For `SLOWLOG GET`, `response` is an array of slow log entries. Each entry has the following fields:

| Field | Type | Description |
|-------|------|-------------|
| id | integer | Unique ID of the slow log entry |
| start_time | integer | Time the command started, as a Unix timestamp in seconds |
| duration | integer | Time the command took to run, in microseconds |
| complexity | string | [Complexity info](/content/operate/rs/clusters/logging/redis-slow-log.md) for the command, or an empty string if there is none |
| command | string | The command and its arguments. The arguments of an `AUTH` command are masked. |

#### Example JSON body

```json
{
    "response": [
        {
            "id": 1,
            "start_time": 1765465200,
            "duration": 15230,
            "complexity": "",
            "command": "KEYS *"
        }
    ]
}
```

### Status codes {#post-status-codes}

| Code | Description |
|------|-------------|
| [200 OK](https://www.rfc-editor.org/rfc/rfc9110.html#name-200-ok) | The command ran successfully. |
| [400 Bad Request](https://www.rfc-editor.org/rfc/rfc9110.html#name-400-bad-request) | The request is empty or malformed, or the database returned an error for the command. |
| [403 Forbidden](https://www.rfc-editor.org/rfc/rfc9110.html#name-403-forbidden) | The user's role can't run this command, or the database isn't a Redis database. |
| [404 Not Found](https://www.rfc-editor.org/rfc/rfc9110.html#name-404-not-found) | The database doesn't exist. |
