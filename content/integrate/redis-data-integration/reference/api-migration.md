---
Title: Migrate from RDI API v1 to v2
aliases:
  - /integrate/redis-data-integration/ingest/reference/api-migration/
categories:
  - docs
  - integrate
  - rs
  - rdi
description: Migrate RDI API clients from API v1 to API v2
group: di
linkTitle: API migration
summary: Migrate existing RDI API clients from the deprecated API v1 to API v2.
type: integration
weight: 61
---

Redis Data Integration (RDI) 2.4.0 removes 35 application programming interface (API) v1 operations. Requests to these operations return `404 Not Found`. Migrate clients to API v2 before you upgrade. API v1 is deprecated as of RDI 1.19.0. The [remaining v1 endpoints](#api-v1-endpoints-available-in-rdi-240) stay available. See the [RDI API reference](/content/integrate/redis-data-integration/reference/api-reference.md) for request and response schemas.

## What changes in API v2

API v2 uses the pipeline resource to represent the current state of a pipeline. Operations update that resource and return its current state, so applications no longer need to poll a separate action ID. API v2 scopes related operations under a pipeline name in the request path.

> [!NOTE]
> RDI 2.2.0 supports multiple pipelines. A pipeline name must be 3 to 20 characters long, start
> with a lowercase letter, end with a letter or a digit, contain only lowercase letters, digits,
> and dashes, and not contain consecutive dashes. The name `rdi` is reserved. Requests for a
> non-default pipeline include its name in the path, and its ingress and metrics paths also start
> with that name. Use `default` for the pipeline previously managed through API v1. See
> [Multiple pipelines in one RDI installation](/content/integrate/redis-data-integration/data-pipelines/multiple-pipelines.md).

The API version is part of the uniform resource locator (URL). Update `/api/v1` requests to use `/api/v2` where a corresponding v2 endpoint is available. You should also review the request and response models, because they can differ between versions.

Use API v2 to manage sources and secrets, including [pipelines with several sources](/content/integrate/redis-data-integration/data-pipelines/multiple-sources.md).

## Endpoint mapping

The following v1 operations are removed in RDI 2.4.0. Use their v2 replacements:

| API v1 | API v2 |
| --- | --- |
| `GET /api/v1/pipelines` | `GET /api/v2/pipelines/{name}` |
| `POST /api/v1/pipelines` | `PUT /api/v2/pipelines/{name}` to create or replace a pipeline |
| `PATCH /api/v1/pipelines` | `PATCH /api/v2/pipelines/{name}` |
| `GET /api/v1/status` | `GET /api/v2/pipelines/{name}/status` |
| `POST /api/v1/pipelines/start` | `POST /api/v2/pipelines/{name}/start` |
| `POST /api/v1/pipelines/stop` | `POST /api/v2/pipelines/{name}/stop` |
| `POST /api/v1/pipelines/reset` | `POST /api/v2/pipelines/{name}/reset` |
| `GET /api/v1/monitoring/statistics` | `GET /api/v2/pipelines/{name}/metric-collections/{collection_name}` |
| `PUT /api/v1/pipelines/sources` and `PUT`, `PATCH`, or `DELETE /api/v1/pipelines/sources/{name}` | `PATCH /api/v2/pipelines/{name}` with `sources` in the configuration |
| `PUT /api/v1/pipelines/targets` and `PUT`, `PATCH`, or `DELETE /api/v1/pipelines/targets/{name}` | `PATCH /api/v2/pipelines/{name}` with `targets` in the configuration |
| `PUT /api/v1/pipelines/processors` and `PUT /api/v1/pipelines/processors/{prop}` | `PATCH /api/v2/pipelines/{name}` with `processors` in the configuration |
| `PUT /api/v1/secrets` and `PUT /api/v1/secrets/{secret_name}` | `POST /api/v2/pipelines/{name}/secrets` or `PUT /api/v2/pipelines/{name}/secrets/{key}`, with the `db` query parameter |
| `PUT`, `PATCH`, or `DELETE /api/v1/pipelines/secret-providers/{name}` | `PATCH /api/v2/pipelines/{name}` with `secret-providers` in the configuration |
| `GET /api/v1/pipelines/sources/{source_name}/schemas` | `GET /api/v2/pipelines/{name}/source-schemas/{source_name}` with `details=schemas` |
| `GET /api/v1/pipelines/sources/{source_name}/tables` | `GET /api/v2/pipelines/{name}/source-schemas/{source_name}` with `details=tables` |
| `GET /api/v1/pipelines/sources/{source_name}/metadata` and `GET /api/v1/pipelines/sources/{source_name}/columns` | `GET /api/v2/pipelines/{name}/source-schemas/{source_name}` with `details=columns` |
| `POST /api/v1/pipelines/undeploy` | `PUT /api/v2/pipelines/{name}` with an empty configuration |

For source metadata, use the `schemas` and `tables` query parameters to filter results. API v2 also adds endpoints for dead-letter queue (DLQ) inspection, target flushing, metric collections, and API information. See the [API reference](/content/integrate/redis-data-integration/reference/api-reference.md) for the complete list.

To delete a pipeline, use `DELETE /api/v2/pipelines/{name}`. The operation removes the pipeline components and RDI database keys, but keeps its secrets and target records. To keep an empty pipeline for a later deployment, use `PUT /api/v2/pipelines/{name}` with an empty configuration instead.

## Removed operations without a direct v2 equivalent

These operations are also removed in RDI 2.4.0:

| API v1 | Migration guidance |
| --- | --- |
| `GET /api/v1/pipelines/sources/{source_name}/databases` | No direct replacement. This operation returned the pluggable database (PDB) name for Oracle. API v2 source schema lookup does not list Oracle PDBs. |
| `POST /api/v1/pipelines/sources/dry-run`, `POST /api/v1/pipelines/targets/dry-run`, and `POST /api/v1/pipelines/target/dry-run` | No standalone connection test. Validate a pipeline configuration with `dry_run=true` on `POST /api/v2/pipelines`, `PUT /api/v2/pipelines/{name}`, or `PATCH /api/v2/pipelines/{name}`. |
| `GET /api/v1/actions/{action_id}` | Poll `GET /api/v2/pipelines/{name}/status` instead of an action ID. |
| `GET /api/v1/me` | No replacement for retrieving the authenticated user. Authentication still uses `POST /api/v1/login`. |
| `POST /api/v1/trace/start` | No replacement. Tracing is unsupported. |

## API v1 endpoints available in RDI 2.4.0

Only these eight v1 endpoints remain available:

| API v1 | Purpose |
| --- | --- |
| `POST /api/v1/login` | Authenticate clients, including API v2 clients. |
| `GET /api/v1/pipelines/config/templates/ingest/{db_type}` | Generate a pipeline configuration template. |
| `GET /api/v1/pipelines/jobs/templates/ingest` | Generate job templates. |
| `GET /api/v1/pipelines/config/schemas` | Retrieve the configuration schema. |
| `GET /api/v1/pipelines/jobs/schemas` | Retrieve job schemas. |
| `GET /api/v1/pipelines/jobs/functions` | List built-in and custom JMESPath functions. |
| `GET /api/v1/pipelines/strategies` | List pipeline strategies. |
| `POST /api/v1/pipelines/jobs/dry-run` | Run a job with test input. |

## Replace action polling with pipeline-status polling

Before RDI 2.4.0, a v1 pipeline operation returned an action ID that the client polled until the operation finished. This example applies only to those earlier releases:

```bash
# Start a pipeline with API v1
action=$(curl -sS -X POST "$RDI_URL/api/v1/pipelines/start" \
  -H "Authorization: Bearer $RDI_TOKEN" \
  | jq -r '.action_id')

# Poll the action until it completes
curl -sS "$RDI_URL/api/v1/actions/$action" \
  -H "Authorization: Bearer $RDI_TOKEN"
```

In API v2, the operation response contains the current pipeline state. Poll the pipeline's status while the operation is in progress:

```bash
pipeline=default

# Start the pipeline with API v2
curl -sS -X POST "$RDI_URL/api/v2/pipelines/$pipeline/start" \
  -H "Authorization: Bearer $RDI_TOKEN"

# Poll the pipeline status while the operation is in progress
while true; do
  status=$(curl -sS "$RDI_URL/api/v2/pipelines/$pipeline/status" \
    -H "Authorization: Bearer $RDI_TOKEN")
  phase=$(printf '%s' "$status" | jq -r '.status')
  current=$(printf '%s' "$status" | jq -r '.current')
  printf '%s\n' "$status"

  case "$current:$phase" in
    true:started|true:error) break ;;
    *) sleep 2 ;;
  esac
done
```

Note:

- The successful state depends on the operation. For a stop, reset, update, or create operation, wait for the corresponding successful state returned by the API. For example, wait for `stopped` instead of `started` for a stop operation.
- Only accept a terminal status when `current` is `true`. When it is `false`, the status is outdated, so continue polling.
- Always handle `error` as a failed operation. Use the status values documented by the API response for the operation you are performing to check for errors.
- Do not expect an action ID from API v2.

## Migrate your API client

1. Find the applications, scripts, and software development kits (SDKs) in your environment that use `/api/v1`.
2. Replace removed v1 operations using the [endpoint mapping](#endpoint-mapping).
3. Check the pipeline response, or call `GET /api/v2/pipelines/{name}/status`, instead of polling an action ID.
4. Use `POST /api/v2/pipelines`, `PUT /api/v2/pipelines/{name}`, or `PATCH /api/v2/pipelines/{name}` to update source, target, processor, and secret-provider settings as needed. When using `PATCH`, omit the configuration sections that you do not want to change.
5. Change secret requests to address a secret by a database-independent key and a `db` parameter. Where a v1 request set `SOURCE_DB_PASSWORD`, a v2 request sets the `PASSWORD` key with `db` naming the source, and `TARGET_DB_PASSWORD` becomes the `PASSWORD` key with `db=target`. See [Set secrets](/content/integrate/redis-data-integration/data-pipelines/deploy.md#set-secrets). The environment variable that `config.yaml` references is unchanged for a source that existed before RDI supported multiple sources; see [Existing names are kept after an upgrade](/content/integrate/redis-data-integration/data-pipelines/multiple-sources.md#existing-names-are-kept-after-an-upgrade).
6. Use `GET /api/v2/pipelines/{name}/metric-collections/{collection_name}` for monitoring and `GET /api/v2/pipelines/{name}/source-schemas/{source_name}` for source metadata.
7. Test creating, updating, validating, starting, stopping, resetting, and deleting a pipeline on a non-production RDI 2.4.0 installation before you upgrade production.

Authentication and the API base URL do not change. The migration requires updates to the endpoint paths, pipeline scoping, request models, and operation status handling.
