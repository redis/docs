---
Title: Rejected records
alwaysopen: false
categories:
- docs
- integrate
- rs
- rdi
description: Learn how RDI stores records that cannot be processed.
group: di
linkTitle: Rejected records
summary: Redis Data Integration stores records that cannot be processed in a dead letter queue.
type: integration
weight: 45
url: '/integrate/redis-data-integration/2.2.2/data-pipelines/rejected-records/'
---

Redis Data Integration (RDI) sends records that it cannot process to a dead letter
queue (DLQ). In the Redis Cloud UI, these records are called **rejected records**.

Rejected records help you understand which source tables are affected and why
specific records could not continue through the pipeline. They are intended for
troubleshooting and support, not for normal pipeline operation.

## When records are rejected

RDI can reject a record when it cannot safely transform or write the change event.
Common causes include:

- The incoming change event is malformed or missing required metadata.
- A transformation job fails while processing the record.
- A target write fails, for example because the target key already has an incompatible data type.

By default, RDI stores rejected records instead of silently dropping them. You can
change this behavior with the `processors.error_handling` setting. See the
[pipeline configuration file](/content/integrate/redis-data-integration/2.2.2/data-pipelines/pipeline-config.md)
for more information.

## How RDI stores rejected records

RDI stores rejected records in the RDI database as capped Redis streams. Each DLQ
stream corresponds to a source table and tracks the records rejected for that
table.

A DLQ stream is named after the source data stream it corresponds to, with a `dlq:` prefix:

```text
dlq:data:{rdi}:<source>.<qualified_table_name>
```

Above, `<qualified_table_name>` is the qualified table name: `<database>.<table>`
for MySQL and MariaDB, `<database>.<collection>` for MongoDB, `<schema>.<table>` for Oracle,
PostgreSQL, Snowflake, and Spanner, and `<database>.<schema>.<table>` for SQL Server.

For example, rejected records for the `public.users` table of a source named `postgresql`
are stored in `dlq:data:{rdi}:postgresql.public.users`, and those for the `dbo.users` table of
the `inventory` database of a source named `sqlserver` are stored in
`dlq:data:{rdi}:sqlserver.inventory.dbo.users`.

These examples show the keys of the `default` pipeline. The keys of any other pipeline contain
its hash tag instead of `{rdi}`, such as `dlq:data:{orders_f2t}:postgresql.public.users`. See
[Name your pipelines](/content/integrate/redis-data-integration/2.2.2/data-pipelines/multiple-pipelines.md#name-your-pipelines).

The dead-letter queue endpoints and the CLI report table names are in the same form,
so you can easily attribute a rejected record to the source it came from. Sources that existed
before the upgrade to RDI v2.0.0 or above do not have the source segment
in the key because these earlier RDI versions did not support multiple sources.

Some RDI versions or configurations can use a hash-tagged variant such as
`dlq:{data:rdi:<qualified_table_name>}`. To find all DLQ streams in the
RDI database, scan for stream keys that start with `dlq:`.

The maximum number of records stored per DLQ stream is controlled by
`processors.dlq_max_messages`. When the stream reaches the configured limit,
older entries are evicted as newer entries are added.

## What to inspect

Start with the rejected count for each affected table, then inspect a sample
record from the table with the highest count or the table that matters most to
your application.

Useful fields include:

- The affected table.
- The rejection time.
- The rejected operation. RDI stores this as an `opcode` value such as `c`,
  `u`, `d`, `r`, `t`, or `m`. See [Using the operation code](/content/integrate/redis-data-integration/2.2.2/data-pipelines/transform-examples/redis-opcode-example.md)
  for the operation labels.
- The rejection reason.
- The transformation job or operation, when the failure happened during transformation.

> [!NOTE]
> Rejected records can contain source data when you inspect them directly in the
> RDI database. Treat DLQ contents as sensitive customer data. The Redis Cloud UI
> uses the RDI DLQ API and shows a sanitized set of troubleshooting metadata. It
> does not show the original record payload or every field stored in the
> corresponding DLQ stream.

## Resolve rejected records

Use the rejection reason to identify the likely fix:

- If a transformation job failed, update the job configuration and deploy the pipeline change.
- If target writes failed because of incompatible existing keys, update the target data or key mapping.
- If records are malformed, inspect the source connector and source database change data capture configuration.

RDI does not automatically replay records from the DLQ after you fix the cause.
If you need existing source data to be processed again, reset the pipeline after
applying the fix. See [Reset data pipeline](/content/operate/rc/rdi/view-edit.md#reset-data-pipeline)
for Redis Cloud, or use the appropriate self-managed RDI reset workflow.

## CLI and API access

For self-managed RDI, use the [`redis-di list-dlqs`](/content/integrate/redis-data-integration/2.2.2/reference/cli/redis-di-list-dlqs.md)
command to see the dead-letter queues and the
[`redis-di list-dlq-records`](/content/integrate/redis-data-integration/2.2.2/reference/cli/redis-di-list-dlq-records.md)
command (also available as `redis-di get-rejected`) to inspect the rejected records of a queue.

For Redis Cloud RDI, connect to the RDI database and inspect the corresponding
DLQ streams directly when you need details that are not shown in the Redis Cloud
UI.

RDI API v2 also includes DLQ inspection endpoints. See the
[API reference](/content/integrate/redis-data-integration/2.2.2/reference/api-reference.md)
for endpoint details.
