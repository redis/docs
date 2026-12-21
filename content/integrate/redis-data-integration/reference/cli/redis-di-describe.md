---
Title: redis-di describe
linkTitle: redis-di describe
description: Describes a pipeline with its status
weight: 10
alwaysopen: false
categories: ["redis-di"]
aliases:
  - /integrate/redis-data-integration/reference/cli/redis-di-status/
---

Describes a pipeline, combining its configuration with its runtime status, components, errors, and
metrics in a human-readable, sectioned layout. `status` is an alias for this command.

The RDI version is not shown here, because it is a property of the API connection rather than of the
pipeline; use [`info`](/content/integrate/redis-data-integration/reference/cli/redis-di-info.md)
to see it.

## Usage

```
redis-di describe [pipeline] [flags]
```

The pipeline name is an optional argument that defaults to `default`.

## Options

This command takes only the
[global options](/content/integrate/redis-data-integration/reference/cli/redis-di.md#global-options).

## Example

```bash
redis-di describe
redis-di status my-pipeline
```

To watch the status update live, pair the command with `watch`:

```bash
watch -n 1 redis-di describe
```

The output has a section for each part of the pipeline. The example below shows a pipeline with
two sources, `mysql` and `postgresql`:

```
Name:     default
Active:   yes
Status:   started
Current:  yes

Sources:
  Name        Type  Db Type     Connection              Sync Mode  Connected
  ----        ----  -------     ----------              ---------  ---------
  mysql       cdc   mysql       <mysql-host>:3306       streaming  yes
  postgresql  cdc   postgresql  <postgresql-host>:5432  streaming  yes

Targets:
  Name    Db Type  Connection                 Connected
  ----    -------  ----------                 ---------
  target  redis    <redis-target-host>:12000  yes

Processor:
  Type:  flink

Jobs:
  Name                Server Name  Db / Schema  Table      Transformations  Outputs  Connections
  ----                -----------  -----------  -----      ---------------  -------  -----------
  billing_job         postgresql   public       customers  1                1        target
  customers_hash_job  mysql        inventory    customers  0                1        target
  orders_job          mysql        inventory    orders     1                1        target

Components:
  Name                  Type                Version    Status   Metrics Endpoints
  ----                  ----                -------    ------   -----------------
  collector-api         collector-api       <version>  started
  collector-mysql       debezium-collector  <version>  started  https://<rdi-host>:443/collector-mysql/metrics
  collector-postgresql  debezium-collector  <version>  started  https://<rdi-host>:443/collector-postgresql/metrics
  flink-processor       flink-processor     <version>  started  https://<rdi-host>:443/processor/metrics

Statistics:
  Name                         Incoming  Pending  Inserted  Updated  Deleted  Filtered  Rejected  Last Arrival
  ----                         --------  -------  --------  -------  -------  --------  --------  ------------
  mysql.inventory.customers    4         0        4         0        0        0         0         2026-06-18T13:42:44Z
  mysql.inventory.orders       12        0        12        0        0        0         0         2026-06-18T13:42:51Z
  postgresql.public.customers  7         0        7         0        0        0         0         2026-06-18T13:42:49Z
```

The `Sync Mode` and `Connected` columns of the `Sources` section come from the collector
metrics of each source, and are empty while the collector reports no metrics, for example while
it starts. A Snowflake source reports its metrics for each table, so RDI combines them:

- `Connected` is `yes` only if every table is connected.
- `Sync Mode` is `snapshot` while the snapshot of any table is running or aborted, and
  `streaming` once the snapshot of every table has completed or is skipped.

The `Metrics Endpoints` column shows the externally-reachable metrics URLs of each component,
which RDI discovers from the component's `Ingress` resources. It is empty for a component that
has no ingress, or while the ingress controller has not assigned an address yet. See
[Accessing the metrics](/content/integrate/redis-data-integration/observability.md#accessing-the-metrics) for more information.
