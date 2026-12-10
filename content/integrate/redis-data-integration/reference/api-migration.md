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

Redis Data Integration (RDI) 2.4.0 removes most version 1 application programming interface (API) endpoints. Migrate clients to API v2 before upgrading. Removed routes return `404 Not Found`.

API v1 was deprecated in RDI 1.19.0. Only the [retained v1 endpoints](#retained-v1-endpoints) are available in RDI 2.4.0. See the [API reference](/content/integrate/redis-data-integration/reference/api-reference.md) for request and response models.

## What changes in API v2

API v2 scopes pipeline operations by name. Use `default` for an existing default pipeline, or the name of another pipeline. See [Multiple pipelines](/content/integrate/redis-data-integration/data-pipelines/multiple-pipelines.md) for naming rules and [Multiple sources](/content/integrate/redis-data-integration/data-pipelines/multiple-sources.md) for source names.

Operations return the current pipeline state instead of an action ID. Poll the pipeline's status to wait for an operation. Review request and response models when changing endpoints; replacing `/api/v1` with `/api/v2` alone is not enough.

## Endpoint mapping

The v1 endpoints in this table are removed in RDI 2.4.0.

| Removed API v1 endpoint | API v2 replacement |
| --- | --- |
| `GET /api/v1/pipelines` | `GET /api/v2/pipelines/{name}` |
| `POST /api/v1/pipelines` | `PUT /api/v2/pipelines/{name}` to create or replace a pipeline |
| `PATCH /api/v1/pipelines` | `PATCH /api/v2/pipelines/{name}` |
| `GET /api/v1/status` | `GET /api/v2/pipelines/{name}/status` |
| `POST /api/v1/pipelines/start` | `POST /api/v2/pipelines/{name}/start` |
| `POST /api/v1/pipelines/stop` | `POST /api/v2/pipelines/{name}/stop` |
| `POST /api/v1/pipelines/reset` | `POST /api/v2/pipelines/{name}/reset` |
| `GET /api/v1/monitoring/statistics` | `GET /api/v2/pipelines/{name}/metric-collections/{collection_name}` |
| `PUT /api/v1/pipelines/sources` and source subresources | `PATCH /api/v2/pipelines/{name}` with `config.sources` |
| `PUT /api/v1/pipelines/targets` and target subresources | `PATCH /api/v2/pipelines/{name}` with `config.targets` |
| `PUT /api/v1/pipelines/processors` and `PUT /api/v1/pipelines/processors/{prop}` | `PATCH /api/v2/pipelines/{name}` with `config.processors` |
| `PUT /api/v1/secrets` and `PUT /api/v1/secrets/{secret_name}` | `POST /api/v2/pipelines/{name}/secrets` to create a secret; `PUT` or `DELETE /api/v2/pipelines/{name}/secrets/{key}` to update or delete it |
| `PUT`, `PATCH`, or `DELETE /api/v1/pipelines/secret-providers/{name}` | `PATCH /api/v2/pipelines/{name}` with `config.secret-providers` |
| Source schemas, tables, columns, and metadata endpoints | `GET /api/v2/pipelines/{name}/source-schemas/{source_name}` with `schemas`, `tables`, and `details` query parameters |
| `POST /api/v1/pipelines/undeploy` | `PUT /api/v2/pipelines/{name}` with `{"config": {}}` |

Use the source metadata endpoint to inspect a configured source. Set `details` to `schemas`, `tables`, or `columns`. This endpoint does not replace the former [database discovery endpoint](#removed-endpoints-without-a-direct-replacement).

API v2 also provides dead-letter queue (DLQ) inspection, target flushing, and installation information. To delete a pipeline, use `DELETE /api/v2/pipelines/{name}`. This removes its components and RDI database keys, but keeps secrets and target records. Use `PUT /api/v2/pipelines/{name}` with `{"config": {}}` to keep an empty pipeline instead.

## Retained v1 endpoints

Keep these request paths when migrating to RDI 2.4.0. They have no API v2 equivalents.

| Endpoint | Purpose |
| --- | --- |
| `POST /api/v1/login` | Authenticate and obtain an access token when authentication is enabled. |
| `GET /api/v1/pipelines/config/templates/ingest/{db_type}` | Get a pipeline configuration template. |
| `GET /api/v1/pipelines/jobs/templates/ingest` | Get a job template. |
| `GET /api/v1/pipelines/config/schemas` | Get the pipeline configuration schema. |
| `GET /api/v1/pipelines/jobs/schemas` | Get the job schema. |
| `GET /api/v1/pipelines/jobs/functions` | List JMESPath functions. |
| `GET /api/v1/pipelines/strategies` | List pipeline strategies. |
| `POST /api/v1/pipelines/jobs/dry-run` | Test job transformations with supplied input data. |

Job dry runs remain available. The removed source and target connection tests are different operations.

## Removed endpoints without a direct replacement

| Removed endpoint | Migration action |
| --- | --- |
| `GET /api/v1/me` | Remove the request. API v2 has no endpoint that returns the authenticated user. |
| `GET /api/v1/actions/{action_id}` | [Poll pipeline status](#replace-action-polling-with-pipeline-status-polling). |
| `GET /api/v1/pipelines/sources/{source_name}/databases` | Obtain the database name from your database administrator. API v2 has no equivalent, including for Oracle pluggable database (PDB) discovery. |
| `POST /api/v1/pipelines/sources/dry-run`, `POST /api/v1/pipelines/targets/dry-run`, and `POST /api/v1/pipelines/target/dry-run` | Replace standalone connection tests with [validation of proposed pipeline changes](#validate-proposed-pipeline-changes), where applicable. |
| `POST /api/v1/trace/start` | Remove the request. API v2 has no tracing endpoint. |

### Validate proposed pipeline changes

To validate configuration changes without applying them, send `PUT /api/v2/pipelines/{name}?dry_run=true` or `PATCH /api/v2/pipelines/{name}?dry_run=true` with the proposed configuration in `config`. Keep `validate_tables=true` to check against source and target databases through the pipeline's Collector API. Use `validate_cdc=true` if you also need change data capture (CDC) checks.

These requests are not standalone connection tests. Database checks require an existing pipeline with its Collector API available. Creating a pipeline, including with `POST /api/v2/pipelines?dry_run=true`, checks the configuration itself but does not check it against the databases. An unchanged configuration can return without revalidation. See [Deploy a pipeline](/content/integrate/redis-data-integration/reference/cli/redis-di-deploy.md) for the corresponding command-line behavior.

## Replace action polling with pipeline-status polling

Remove calls to `GET /api/v1/actions/{action_id}`. With API v2, start an operation on a named pipeline, then poll `GET /api/v2/pipelines/{name}/status`. Accept a terminal status only when `current` is `true`.

This Bash example starts a pipeline and waits for `started` or `error`, with a polling timeout. It requires `curl` and `jq`. Set the installation address, access token, and pipeline name first.

```bash
RDI_URL='https://<rdi-api-host>'
RDI_TOKEN='<your-access-token>'
pipeline='<your-pipeline-name>'

curl --fail-with-body --silent --show-error --max-time 10 -X POST \
  "$RDI_URL/api/v2/pipelines/$pipeline/start" \
  -H "Authorization: Bearer $RDI_TOKEN" || exit 1

deadline=$((SECONDS + 120))
while (( SECONDS < deadline )); do
  status=$(curl --fail-with-body --silent --show-error --max-time 10 \
    "$RDI_URL/api/v2/pipelines/$pipeline/status" \
    -H "Authorization: Bearer $RDI_TOKEN") || exit 1
  phase=$(printf '%s' "$status" | jq -r '.status') || exit 1
  current=$(printf '%s' "$status" | jq -r '.current') || exit 1
  printf '%s\n' "$status"

  case "$current:$phase" in
    true:started) exit 0 ;;
    true:error) exit 1 ;;
    *) sleep 2 ;;
  esac
done

printf 'Timed out waiting for the pipeline to start\n' >&2
exit 1
```

A stop operation finishes at `stopped`. For create, update, and reset operations, wait for the state that matches whether the pipeline is active. Handle `error` as a failure, and set a timeout suitable for your operation. API v2 does not return an action ID.

## Migration steps

1. Find applications, scripts, and software development kits (SDKs) that use `/api/v1`.
2. Replace removed endpoints using the [endpoint mapping](#endpoint-mapping). Keep the [retained v1 paths](#retained-v1-endpoints) unchanged.
3. Add the pipeline name to pipeline-scoped requests. Use `default` for an existing default pipeline.
4. Check operation responses and poll pipeline status instead of an action ID.
5. Put source, target, processor, and secret-provider changes inside the request's `config` object. When using `PATCH`, omit sections that you do not want to change.
6. Address each secret by its key and the `db` query parameter. For example, replace `SOURCE_DB_PASSWORD` with `PASSWORD` and `db` naming the source. Replace `TARGET_DB_PASSWORD` with `PASSWORD` and `db=target`. The environment-variable references in an upgraded pipeline's configuration stay unchanged. See [Set secrets](/content/integrate/redis-data-integration/data-pipelines/deploy.md#set-secrets) and [Existing names are kept after an upgrade](/content/integrate/redis-data-integration/data-pipelines/multiple-sources.md#existing-names-are-kept-after-an-upgrade).
7. Test creating, updating, validating, starting, stopping, and resetting pipelines on a non-production RDI 2.4.0 installation before upgrading production applications. Include named pipelines, multiple sources, and deletion if your applications use them.

Authentication and the API base address do not change.
