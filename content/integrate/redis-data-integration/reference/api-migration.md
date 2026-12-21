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
summary: Migrate RDI clients to API v2 before upgrading to RDI 2.4.0.
type: integration
weight: 61
---

Redis Data Integration (RDI) 2.4.0 removes most endpoints of its application programming interface (API) v1. Migrate clients to API v2 before upgrading. RDI returns `404 Not Found` for the removed endpoints.

API v1 was deprecated in RDI 1.19.0. Only the [retained v1 endpoints](#retained-v1-endpoints) are available in RDI 2.4.0. See the [API reference](/content/integrate/redis-data-integration/reference/api-reference.md) for request and response models.

## What changes in API v2

API v2 scopes pipeline operations by name. Use `default` for an existing default pipeline, or the name of another pipeline. See [Multiple pipelines](/content/integrate/redis-data-integration/data-pipelines/multiple-pipelines.md) for naming rules and [Multiple sources](/content/integrate/redis-data-integration/data-pipelines/multiple-sources.md) for source names.

Operations return the current pipeline state instead of an action ID. Poll the pipeline's status to wait for an operation. Check the request and response models for each endpoint you migrate. They differ between API versions.

## Endpoint mapping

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
| `PUT /api/v1/secrets` and `PUT /api/v1/secrets/{secret_name}` | `POST /api/v2/pipelines/{name}/secrets` to create a secret, and `PUT` or `DELETE /api/v2/pipelines/{name}/secrets/{key}` to update or delete it |
| `PUT`, `PATCH`, or `DELETE /api/v1/pipelines/secret-providers/{name}` | `PATCH /api/v2/pipelines/{name}` with `config.secret-providers` |
| Source schemas, tables, columns, and metadata endpoints | `GET /api/v2/pipelines/{name}/source-schemas/{source_name}` with `schemas`, `tables`, and `details` query parameters |
| `POST /api/v1/pipelines/undeploy` | `PUT /api/v2/pipelines/{name}` with `{"config": {}}` |

Use the source metadata endpoint to inspect a configured source. Set `details` to `schemas`, `tables`, or `columns`.

API v2 also provides dead-letter queue (DLQ) inspection, target flushing, and installation information. To delete a pipeline, use `DELETE /api/v2/pipelines/{name}`. RDI removes the pipeline components and their keys from the RDI database. It keeps the pipeline secrets and target records.

## Retained v1 endpoints

Keep using these v1 endpoints in RDI 2.4.0.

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

## Removed endpoints without a direct replacement

| Removed endpoint | Migration action |
| --- | --- |
| `GET /api/v1/me` | Remove the request. |
| `GET /api/v1/actions/{action_id}` | [Poll pipeline status](#replace-action-polling-with-pipeline-status-polling). |
| `GET /api/v1/pipelines/sources/{source_name}/databases` | Set the database name in the source configuration. For an Oracle pluggable database (PDB), set `database.pdb.name` to the PDB name. |
| `POST /api/v1/pipelines/sources/dry-run`, `POST /api/v1/pipelines/targets/dry-run`, and `POST /api/v1/pipelines/target/dry-run` | Replace standalone connection tests with [validation of proposed pipeline changes](#validate-proposed-pipeline-changes), where applicable. |
| `POST /api/v1/trace/start` | Remove the request. |

### Validate proposed pipeline changes

To check a proposed configuration without applying it, send `PUT` or `PATCH /api/v2/pipelines/{name}?dry_run=true` with the changes in `config`. For changes to an existing pipeline, keep `validate_tables=true` to check against the source and target databases. Add `validate_cdc=true` to check the change data capture (CDC) settings. When you create a pipeline, RDI checks only the configuration.

## Replace action polling with pipeline-status polling

Remove calls to `GET /api/v1/actions/{action_id}`. With API v2, start an operation on a named pipeline, then poll `GET /api/v2/pipelines/{name}/status`. Accept a terminal status only when `current` is `true`.

This Bash example starts a pipeline and waits for `started` or `error`, with a polling timeout. It requires `curl` and `jq`. Set the installation address, access token, and pipeline name first.

```bash
RDI_URL='https://<rdi-api-host>'
RDI_TOKEN='<your-access-token>'
pipeline='<your-pipeline-name>'

start_and_wait() {
  curl --fail-with-body --silent --show-error --max-time 10 -X POST \
    "$RDI_URL/api/v2/pipelines/$pipeline/start" \
    -H "Authorization: Bearer $RDI_TOKEN" || return 1

  deadline=$((SECONDS + 120))
  while (( SECONDS < deadline )); do
    status=$(curl --fail-with-body --silent --show-error --max-time 10 \
      "$RDI_URL/api/v2/pipelines/$pipeline/status" \
      -H "Authorization: Bearer $RDI_TOKEN") || return 1
    phase=$(printf '%s' "$status" | jq -r '.status') || return 1
    current=$(printf '%s' "$status" | jq -r '.current') || return 1
    printf '%s\n' "$status"

    case "$current:$phase" in
      true:started) return 0 ;;
      true:error) return 1 ;;
      *) sleep 2 ;;
    esac
  done

  printf 'Timed out waiting for the pipeline to start\n' >&2
  return 1
}

start_and_wait
```

For a stop operation, wait for `stopped`. For create, update, and reset operations, wait for `started` if the pipeline is active or `stopped` if it is inactive. Treat `error` as a failure and choose a timeout that fits the operation.

## Migration steps

1. Find applications, scripts, and software development kits (SDKs) that use `/api/v1`.
2. Replace removed endpoints using the [endpoint mapping](#endpoint-mapping). Keep the [retained v1 paths](#retained-v1-endpoints) unchanged.
3. Add the pipeline name to pipeline-scoped requests. Use `default` for an existing default pipeline.
4. Check operation responses and poll pipeline status instead of an action ID.
5. Put source, target, processor, and secret provider changes inside the request's `config` object. When using `PATCH`, omit sections that you do not want to change.
6. In RDI 2.0.0 and later, address each secret by its key and the `db` query parameter. For example, replace `SOURCE_DB_PASSWORD` with `PASSWORD` and `db` naming the source. Replace `TARGET_DB_PASSWORD` with `PASSWORD` and `db=target`. The environment variable references in an upgraded pipeline's configuration stay unchanged. See [Set secrets](/content/integrate/redis-data-integration/data-pipelines/deploy.md#set-secrets) and [Existing names are kept after an upgrade](/content/integrate/redis-data-integration/data-pipelines/multiple-sources.md#existing-names-are-kept-after-an-upgrade).
7. Test your clients on a non-production installation before switching production clients to API v2. You can test the mapped endpoints on the `default` pipeline starting with RDI 1.19.0. Test multiple sources on RDI 2.0.0 or later. To test named pipelines or pipeline deletion as described here, use RDI 2.2.0 or later.

Authentication and the API base address do not change.
