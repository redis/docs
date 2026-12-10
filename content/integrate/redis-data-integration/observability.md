---
Title: Observability
aliases:
- /integrate/redis-data-integration/ingest/observability/
- /integrate/redis-data-integration/ingest/data-transformation/observability/
alwaysopen: false
categories:
- docs
- integrate
- rs
- rdi
description: Learn how to monitor RDI
group: di
hideListLinks: false
linkTitle: Observability
summary: Redis Data Integration keeps Redis in sync with the primary database in near
  real time.
type: integration
weight: 40
---

RDI reports metrics about its operation using
[Prometheus exporter endpoints](https://prometheus.io/docs/instrumenting/exporters/).
You can connect to the endpoints with
[Prometheus](https://prometheus.io/docs/prometheus/latest/getting_started/)
to query the metrics and plot simple graphs or with
[Grafana](https://grafana.com/) to produce more complex visualizations and
dashboards.

RDI exposes the following endpoints:
- **Collector metrics**: CDC collector performance and connectivity
- **Stream processor metrics**: Data processing performance and throughput. The exposed metrics depend on the [stream processor implementation](/content/integrate/redis-data-integration/architecture/_index.md#stream-processor-implementations) used by the pipeline:
  - The classic processor exposes the metrics described in [Stream processor metrics](#stream-processor-metrics) through the `rdi-metrics-exporter` service.
  - The Flink processor exposes the metrics described in [Flink processor metrics](#flink-processor-metrics) directly from its JobManager and TaskManager pods. The `rdi-metrics-exporter` service is not deployed for Flink-based pipelines.
- **Operator metrics**: Kubernetes operator health and Pipeline resource states

The sections below explain these sets of metrics in more detail.
See the
[architecture overview](/content/integrate/redis-data-integration/architecture/_index.md#overview)
for an introduction to these concepts.

> [!NOTE]
> If you don't use Prometheus or Grafana, you can still see
> RDI metrics with the RDI monitoring screen in Redis Insight or with the
> [`redis-di describe`](/content/integrate/redis-data-integration/reference/cli/redis-di-describe.md)
> command from the CLI.

## Accessing the metrics

The way you access the metrics endpoints depends on whether you are using a VM installation or a Helm installation for RDI. The sections below describe the correct approach for each installation type.

### VM Installation

You can use the CLI to determine the metrics endpoints instead of assembling them yourself.
The `Components` section of
[`redis-di describe`](/content/integrate/redis-data-integration/reference/cli/redis-di-describe.md)
has a `Metrics Endpoints` column listing each component's externally-reachable metrics URLs,
so a pipeline with several sources shows the URL of every collector. Pass a pipeline name, as in
`redis-di describe orders`, for a pipeline other than `default`.

To get the endpoints of every pipeline at once, for example in a script, run
`redis-di list -o json` or send a `GET /api/v2/pipelines` request. The `external_endpoints`
field of each component in the response lists its URLs.

RDI discovers these endpoints from each component's `Ingress` resources, so a component
without an ingress has none, and the list is empty until the ingress controller assigns an
address to the ingress.

For VM installations, the metrics are available by default on the following endpoints:
- Collector metrics: `https://<RDI_HOST>:<RDI_HTTPS_PORT>/collector-<source>/metrics`, where `<source>` is
  the source name from `config.yaml`. Each source has its own collector, so a pipeline with
  several sources has one endpoint per source.
- Stream processor metrics: `https://<RDI_HOST>:<RDI_HTTPS_PORT>/processor/metrics` (Flink processor)
  or `https://<RDI_HOST>:<RDI_HTTPS_PORT>/metrics` (classic processor).
- Operator metrics: `https://<RDI_HOST>:<RDI_HTTPS_PORT>/operator/metrics`

Above, `<RDI_HTTPS_PORT>` is the HTTPS port you specified when installing RDI, or 443 if you kept the default.

For a pipeline other than `default`, the paths start with the pipeline name. For a pipeline named
`orders`, they are `/orders/collector-mysql/metrics` for a source named `mysql`,
`/orders/processor/metrics` for the Flink processor, and `/orders/metrics-exporter/metrics` for
the classic processor.

RDI does not include a Prometheus server in a VM installation, so add a scrape job to your own
Prometheus server for each endpoint. The metrics do not identify the pipeline by themselves, so
add a `pipeline` label to the jobs of each pipeline to filter its metrics in your queries and
dashboards. For example, for the `orders` pipeline:

```yaml
scrape_configs:
  - job_name: rdi-orders-collector-mysql
    scheme: https
    metrics_path: /orders/collector-mysql/metrics
    tls_config:
      ca_file: <path to the CA certificate of the RDI HTTPS endpoint>
    static_configs:
      - targets: ["<RDI_HOST>:<RDI_HTTPS_PORT>"]
        labels:
          pipeline: orders
  - job_name: rdi-orders-processor
    scheme: https
    metrics_path: /orders/processor/metrics
    tls_config:
      ca_file: <path to the CA certificate of the RDI HTTPS endpoint>
    static_configs:
      - targets: ["<RDI_HOST>:<RDI_HTTPS_PORT>"]
        labels:
          pipeline: orders
```

If the RDI HTTPS endpoint uses a self-signed certificate, set `insecure_skip_verify: true` in
`tls_config` instead of `ca_file`. Add the jobs of a pipeline when you create it, and remove them
when you delete it. See
[Multiple pipelines in one RDI installation](/content/integrate/redis-data-integration/data-pipelines/multiple-pipelines.md#monitor-each-pipeline)
for more information.

Please note that for RDI versions prior to 1.16.0 the collector metrics are not accessible.

### Helm installation

For Helm installations, the metrics are available via autodiscovery in the K8s cluster. Follow the steps below to use them:
1. Make sure you have the Prometheus Operator installed in your K8s cluster (see the
   [Prometheus Operator installation guide](https://prometheus-operator.dev/docs/getting-started/installation/) for more information about this).

2. Update your values.yaml file to enable metrics for the operator, collector and stream processor components.

    - For the collector, update the `collector` section, under the `dataPlane` section:
        ```yaml
        dataPlane:
          collector:
            # Enable service monitor
            serviceMonitor:
              enabled: true

              # Make sure to label the ServiceMonitor so that Prometheus can discover it
              labels:
                release: prometheus
        ```

    - For the RIOT-X Snowflake collector, which RDI uses for Snowflake sources, enable the `ServiceMonitor` resource under `operator.dataPlane.riotxCollector.riotx`:
        ```yaml
        operator:
          dataPlane:
            riotxCollector:
              riotx:
                serviceMonitor:
                  enabled: true
                  labels:
                    release: prometheus
        ```

    - For the stream processor, update the `rdiMetricsExporter` section:
        ```yaml
        rdiMetricsExporter:
          # Enable service monitor
          serviceMonitor:
            enabled: true

            # Make sure to label the ServiceMonitor so that Prometheus can discover it
            labels:
              release: prometheus
        ```

    - For the operator, update the `operator` section:
        ```yaml
        operator:
          prometheus:
            enabled: true
            labels:
              release: prometheus
          metrics:
            enabled: true
        ```

    - For the Flink processor, enable the JobManager and TaskManager `ServiceMonitor` resources under `operator.dataPlane.flinkProcessor`:
        ```yaml
        operator:
          dataPlane:
            flinkProcessor:
              jobManager:
                serviceMonitor:
                  enabled: true
                  labels:
                    release: prometheus
              taskManager:
                serviceMonitor:
                  enabled: true
                  labels:
                    release: prometheus
        ```

> [!NOTE]
> The Prometheus service discovery loop runs at regular intervals. This means that after deploying or updating RDI with the above configuration, it may take a few minutes for Prometheus to discover the new ServiceMonitors and start scraping metrics from the RDI components.

For Debezium collectors, RIOT-X Snowflake collectors, Flink collectors, Flink processors, and the classic processor
metrics exporter, RDI adds a `pipeline` label to the ServiceMonitor metrics. Use this label to select metrics for a specific
pipeline, such as `pipeline="orders"`, or `pipeline="default"` for the `default` pipeline.

To reach the RIOT-X Snowflake collector metrics from outside the cluster, set
`operator.dataPlane.riotxCollector.riotx.ingress.enabled` to `true`. The ingress serves the metrics at
`/collector-<source>/metrics`, where `<source>` is the source name from `config.yaml`. See
[Configure ingresses for several pipelines](/content/integrate/redis-data-integration/data-pipelines/multiple-pipelines.md#configure-ingresses-for-several-pipelines)
for the paths of a pipeline other than `default`.

## Collector metrics

The collector metrics depend on the type of the source. Debezium collectors report the
[Debezium collector metrics](#debezium-collector-metrics). The RIOT-X Snowflake collector
reports the [Snowflake collector metrics](#snowflake-collector-metrics).

### Debezium collector metrics

These metrics are divided into three groups:

- **Pipeline state**: metrics about the pipeline mode and connectivity
- **Data flow counters**: counters for data breakdown per source table
- **Processing performance**: processing speed of RDI micro batches

The following table lists all collector metrics and their descriptions:

| Metric | Type | Description | Alerting Recommendations |
|:--|:--|:--|:--|
| **Schema History Metrics** | | | |
| `ChangesApplied` | Counter | Total number of schema changes applied during recovery and runtime | Informational - monitor for trends |
| `ChangesRecovered` | Counter | Number of changes that were read during the recovery phase | Informational - monitor for trends |
| `MilliSecondsSinceLastAppliedChange` | Gauge | Number of milliseconds since the last change was applied | Informational - monitor for trends |
| `MilliSecondsSinceLastRecoveredChange` | Gauge | Number of milliseconds since the last change was recovered from the history store | Informational - monitor for trends |
| `RecoveryStartTime` | Gauge | Time in epoch milliseconds when recovery started (-1 if not applicable) | Informational - monitor for trends |
| **Connection and State Metrics** | | | |
| `Connected` | Gauge | Whether the collector is currently connected to the database (1=connected, 0=disconnected) | **Critical Alert**: Alert if value = 0 (disconnected) |
| **Queue Metrics** | | | |
| `CurrentQueueSizeInBytes` | Gauge | Current size of the collector's internal queue in bytes | Informational - monitor for trends |
| `MaxQueueSizeInBytes` | Gauge | Maximum configured size of the collector's internal queue in bytes | Informational - use for capacity planning |
| `QueueRemainingCapacity` | Gauge | Remaining capacity of the collector's internal queue | Informational - monitor for trends |
| `QueueTotalCapacity` | Gauge | Total capacity of the collector's internal queue | Informational - use for capacity planning |
| **Streaming Performance Metrics** | | | |
| `MilliSecondsBehindSource` | Gauge | Number of milliseconds the collector is behind the source database (-1 if not applicable) | Informational - monitor for trends and business SLA requirements |
| `MilliSecondsSinceLastEvent` | Gauge | Number of milliseconds since the collector processed the most recent event (-1 if not applicable) | Informational - monitor for trends in active systems |
| `NumberOfCommittedTransactions` | Counter | Number of committed transactions processed by the collector | Informational - monitor for trends |
| `NumberOfEventsFiltered` | Counter | Number of events filtered by include/exclude list rules | Informational - monitor for trends |
| **Event Counters** | | | |
| `TotalNumberOfCreateEventsSeen` | Counter | Total number of CREATE (INSERT) events seen by the collector | Informational - monitor for trends |
| `TotalNumberOfDeleteEventsSeen` | Counter | Total number of DELETE events seen by the collector | Informational - monitor for trends |
| `TotalNumberOfEventsSeen` | Counter | Total number of events seen by the collector | Informational - monitor for trends |
| `TotalNumberOfUpdateEventsSeen` | Counter | Total number of UPDATE events seen by the collector | Informational - monitor for trends |
| `NumberOfErroneousEvents` | Counter | Number of events that caused errors during processing | **Critical Alert**: Alert if > 0 (indicates processing failures) |
| **Snapshot Metrics** | | | |
| `RemainingTableCount` | Gauge | Number of tables remaining to be processed during snapshot | Informational - monitor snapshot progress |
| `RowsScanned` | Counter | Number of rows scanned per table during snapshot (reported per table) | Informational - monitor snapshot progress |
| `SnapshotAborted` | Gauge | Whether the snapshot was aborted (1=aborted, 0=not aborted) | **Critical Alert**: Alert if value = 1 (snapshot failed) |
| `SnapshotCompleted` | Gauge | Whether the snapshot completed successfully (1=completed, 0=not completed) | Informational - monitor snapshot completion |
| `SnapshotDurationInSeconds` | Gauge | Total duration of the snapshot process in seconds | Informational - monitor for performance trends |
| `SnapshotPaused` | Gauge | Whether the snapshot is currently paused (1=paused, 0=not paused) | Informational - monitor snapshot state |
| `SnapshotPausedDurationInSeconds` | Gauge | Total time the snapshot was paused in seconds | Informational - monitor snapshot state |
| `SnapshotRunning` | Gauge | Whether a snapshot is currently running (1=running, 0=not running) | Informational - monitor snapshot state |
| `TotalTableCount` | Gauge | Total number of tables included in the snapshot | Informational - use for progress calculation |

> [!NOTE]
> Many metrics include context labels that specify the phase (`snapshot` or `streaming`), database name, and other contextual information. Metrics with a value of `-1` typically indicate that the measurement is not applicable in the current state.

### Snowflake collector metrics

RDI 2.4.0 and later report these metrics. The RIOT-X Snowflake collector reports them separately
for each table of the source. Every `riot_cdc_*` metric has these labels:

- `connector`: always `snowflake`
- `source`: the source name from `config.yaml`
- `table`: the table name, qualified with its database and schema, such as `MYDB.PUBLIC.ORDERS`

To get an aggregated value for the whole source, combine the tables in your query, for example
`max by (source) (riot_cdc_source_lag_seconds)`.

The following table lists the Snowflake collector metrics and their descriptions:

| Metric | Type | Description | Alerting Recommendations |
|:--|:--|:--|:--|
| **Connection and State Metrics** | | | |
| `riot_cdc_source_connected` | Gauge | Whether the collector's last request to Snowflake for the table succeeded (1=connected, 0=disconnected) | **Critical Alert**: Alert if value = 0 for more than 10 polling intervals (30 seconds by default) |
| `riot_cdc_source_pending` | Gauge | Whether the last check found changes in Snowflake that the collector has not fetched yet (1=pending, 0=none) | Informational - monitor for trends |
| `riot_cdc_source_last_probe_age_seconds` | Gauge | Number of seconds since the collector last read from Snowflake for the table: a successful check for changes, a fetch of changes, or a row. Before the first read, the number of seconds since the collector started | **Critical Alert**: Alert if value > 120 while no snapshot is running (the collector has stopped reading the table) |
| **Streaming Performance Metrics** | | | |
| `riot_cdc_source_lag_seconds` | Gauge | Upper bound on the number of seconds the collector is behind the Snowflake table (0 when it has caught up) | Informational - monitor for trends and business SLA requirements |
| `riot_cdc_last_event_age_seconds` | Gauge | Number of seconds since the collector read the most recent change event of the table (`NaN` until it reads the first change event after it starts) | Informational - monitor for trends in active systems |
| `riot_cdc_fetch_seconds` | Timer | Time to prepare a batch of changes in Snowflake and start reading it, by `status` label (`success` or `failure`). Reported as the `riot_cdc_fetch_seconds_count`, `riot_cdc_fetch_seconds_sum`, and `riot_cdc_fetch_seconds_max` series | Informational - use for performance analysis |
| **Event Counters** | | | |
| `riot_cdc_events_total` | Counter | Number of change events read from Snowflake, by `op` label (`create`, `update`, or `delete`). Snapshot rows are not included | Informational - monitor for trends |
| `riot_cdc_errors_total` | Counter | Number of failed operations, by `stage` label (`probe`, `fetch`, `read`, `write`, `checkpoint`, or `cleanup`) | **Warning Alert**: Alert if the `probe` or `fetch` count keeps increasing for more than 10 minutes |
| `riot_cdc_backpressure_total` | Counter | Number of write attempts rejected because the Redis stream of the table in the RDI database holds more than `streamLimit` entries. Every attempt counts, including repeated attempts for the same change events | Don't alert - the counter can increase in normal operation under load. Review it when the lag grows |
| **Snapshot Metrics** | | | |
| `riot_cdc_snapshot_running` | Gauge | Whether the snapshot of the table is running (1=running, 0=not running) | Informational - monitor snapshot state |
| `riot_cdc_snapshot_completed` | Gauge | Whether the snapshot of the table has completed (1=completed, 0=not completed) | Informational - monitor snapshot completion |
| `riot_cdc_snapshot_skipped` | Gauge | Whether the snapshot is turned off with `snapshot: NEVER` (1=skipped, 0=not skipped) | Informational - monitor snapshot state |
| `riot_cdc_snapshot_aborted` | Gauge | Whether the snapshot of the table stopped before it completed (1=aborted, 0=not aborted) | Don't alert - the collector stops after an aborted snapshot and restarts the snapshot when it resumes |
| `riot_cdc_snapshot_rows_total` | Counter | Number of snapshot rows read from Snowflake | Informational - monitor snapshot progress |
| `riot_cdc_snapshot_rows_expected` | Gauge | Number of rows in the snapshot (`NaN` while unknown). Divide `riot_cdc_snapshot_rows_total` by this value for the snapshot progress | Informational - use for progress calculation |
| `riot_cdc_snapshot_duration_seconds` | Gauge | Duration of the running or completed snapshot in seconds (0 if the snapshot completed before the collector last started, or if it is turned off) | Informational - monitor for performance trends |
| **Connection Pool Metrics** | | | |
| `hikaricp_connections_active` | Gauge | Number of connections to Snowflake in use | Informational - monitor for trends |
| `hikaricp_connections_idle` | Gauge | Number of open connections to Snowflake that are not in use | Informational - monitor for trends |
| `hikaricp_connections_pending` | Gauge | Number of threads waiting for a connection | Informational - monitor for trends |
| `hikaricp_connections_max` | Gauge | Maximum number of connections in the pool | Informational - use for capacity planning |
| `hikaricp_connections_timeout_total` | Counter | Number of requests that timed out waiting for a connection | Informational - monitor for trends |
| `hikaricp_connections_acquire_seconds` | Timer | Time to get a connection from the pool | Informational - use for performance analysis |

> [!NOTE]
> **Additional information about Snowflake collector metrics:**
>
> - The metrics exist only while the collector runs, and the counters start from 0 each time it starts. Use `rate()` or `increase()` on the counters in your queries and alerts.
> - Snowflake changes carry no commit time, so the collector measures the lag for each batch of changes, not for each change. Treat `riot_cdc_source_lag_seconds` as a conservative upper bound. The lag is 0 while the last check found no changes. While the table changes, expect peaks of at least one polling interval, even when the collector keeps up. The lag also stays 0 after the collector starts until it writes the first batch, so it doesn't show the snapshot or the changes made while the collector was stopped.
> - The collector checks each table for changes at the interval set in `advanced.riotx.poll`, which is 3 seconds by default. Lower the interval to reduce the latency. See [Advanced configuration options](/content/integrate/redis-data-integration/data-pipelines/prepare-dbs/snowflake.md#advanced-configuration-options).
> - Snowflake reports the net change of each row since the previous batch. Several updates of a row between two batches count as one `update` event, and a row that is inserted and then deleted is not counted. The series for an `op` value appears with its first event.
> - The stages of `riot_cdc_errors_total` are `probe` (checking a table for changes), `fetch` (preparing a batch of changes in Snowflake), `read` (reading the rows of a batch), `write` (writing change events to the RDI database), `checkpoint` (saving the offset), and `cleanup` (removing the temporary table of a batch). Every failed attempt counts, including retries.
> - The collector pauses writing to the RDI database while the Redis stream of a table holds more than `advanced.riotx.streamLimit` entries (10,000 by default), and counts each rejected attempt in `riot_cdc_backpressure_total`. Under load, the counter can increase regularly while the pipeline is healthy. Use it to explain a growing lag. See [Performance tuning](/content/integrate/redis-data-integration/data-pipelines/prepare-dbs/snowflake.md#performance-tuning).
> - The connection pool metrics are the standard HikariCP metrics of the collector's Snowflake connection pool. They have the label `pool="snowflake"` and no `table` label.

## Stream processor metrics

The metrics in this section are reported by the *classic* stream processor and
exposed through the `rdi-metrics-exporter` service. For pipelines that use
the [Flink processor](/content/integrate/redis-data-integration/architecture/_index.md#stream-processor-implementations),
see [Flink processor metrics](#flink-processor-metrics) instead.

RDI reports metrics during the two main phases of the ingest pipeline, the *snapshot*
phase and the *change data capture (CDC)* phase. (See the
[pipeline lifecycle](/content/integrate/redis-data-integration/data-pipelines/_index.md)
docs for more information). The table below shows the full set of metrics that
RDI reports with their descriptions.

| Metric Name | Metric Type | Metric Description | Alerting Recommendations |
|-------------|-------------|--------------------|-----------------------|
| `incoming_records_total` | Counter | Total number of incoming records processed by the system | Informational - monitor for trends |
| `incoming_records_created` | Gauge | Timestamp when the incoming records counter was created | Informational - no alerting needed |
| `processed_records_total` | Counter | Total number of records that have been successfully processed | Informational - monitor for trends |
| `rejected_records_total` | Counter | Total number of records that were rejected during processing | **Critical Alert**: Alert if > 0 (indicates processing failures) |
| `filtered_records_total` | Counter | Total number of records that were filtered out during processing | Informational - monitor for trends |
| `rdi_engine_state` | Gauge | Current state of the RDI engine with labels for `state` (e.g., STARTED, RUNNING) and `sync_mode` (e.g., SNAPSHOT, STREAMING) | **Critical Alert**: Alert if state indicates failure or error condition |
| `rdi_version_info` | Gauge | Version information for RDI components with labels for `cli` and `engine` versions | Informational - use for version tracking |
| `monitor_time_elapsed_total` | Counter | Total time elapsed (in seconds) since monitoring started | Informational - use for uptime tracking |
| `monitor_time_elapsed_created` | Gauge | Timestamp when the monitor time elapsed counter was created | Informational - no alerting needed |
| `rdi_incoming_entries` | Gauge | Count of incoming events by `data_source` and `operation` type (pending, inserted, updated, deleted, filtered, rejected) | Informational - monitor for trends, alert only on "rejected" > 0 |
| `rdi_stream_event_latency_ms` | Gauge | Latency in milliseconds of the oldest event in each data stream, labeled by `data_source` | Informational - monitor based on business SLA requirements |
| **Processor Performance Total Metrics** | | | |
| `rdi_processed_batches_total` | Counter | Total number of processed batches | Informational - use for data ingestion and load tracking |
| `rdi_processor_batch_size_total` | Counter | Total batch size across all processed batches | Informational - use for throughput analysis |
| `rdi_processor_read_time_ms_total` | Counter | Total read time in milliseconds across all batches | Informational - use for performance analysis |
| `rdi_processor_transform_time_ms_total` | Counter | Total transform time in milliseconds across all batches | Informational - use for performance analysis |
| `rdi_processor_write_time_ms_total` | Counter | Total write time in milliseconds across all batches | Informational - use for performance analysis |
| `rdi_processor_process_time_ms_total` | Counter | Total process time in milliseconds across all batches | Informational - use for performance analysis |
| `rdi_processor_ack_time_ms_total` | Counter | Total acknowledgment time in milliseconds across all batches | Informational - use for performance analysis |
| `rdi_processor_total_time_ms_total` | Counter | Sum of the total `read_time`, `process_time` and `ack_time` values in milliseconds across all batches | Informational - use for performance analysis |
| `rdi_processor_rec_per_sec_total` | Gauge | Total records per second across all batches | Informational - use for throughput analysis |
| **Processor Performance Last Batch Metrics** | | | |
| `rdi_processor_batch_size_last` | Gauge | Last batch size processed | Informational - use for real-time monitoring |
| `rdi_processor_read_time_ms_last` | Gauge | Last batch read time in milliseconds | Informational - use for real-time performance monitoring |
| `rdi_processor_transform_time_ms_last` | Gauge | Last batch transform time in milliseconds | Informational - use for real-time performance monitoring |
| `rdi_processor_write_time_ms_last` | Gauge | Last batch write time in milliseconds | Informational - use for real-time performance monitoring |
| `rdi_processor_process_time_ms_last` | Gauge | Last batch process time in milliseconds | Informational - use for real-time performance monitoring |
| `rdi_processor_ack_time_ms_last` | Gauge | Last batch acknowledgment time in milliseconds | Informational - use for real-time performance monitoring |
| `rdi_processor_total_time_ms_last` | Gauge | Last batch total time in milliseconds | Informational - use for real-time performance monitoring |
| `rdi_processor_rec_per_sec_last` | Gauge | Last batch records per second | Informational - use for real-time throughput monitoring |

> [!NOTE]
> **Additional information about stream processor metrics:**
>
> - Where the metric name has the `rdi_` prefix, this will be replaced by the Kubernetes namespace name if you supplied a custom name during installation. The prefix is always `rdi_` for VM installations.
> - Metrics with the `_created` suffix are automatically generated by Prometheus for counters and gauges to track when they were first created.
> - The `rdi_incoming_entries` metric provides a detailed breakdown for each data source by operation type. The `data_source` label identifies the data stream the value belongs to, as the stream's key without the `data:` prefix (for example, `{rdi}:mysql.inventory.customers`). The key contains the source name, so you can break the metric down per source. Sources that existed before the upgrade to a version that supports multiple sources do not have the source segment in the key.
> - The `rdi_stream_event_latency_ms` metric helps monitor data freshness and processing delays.
> - The processor performance metrics are divided into two categories:
>   - **Total metrics**: Accumulate values across all processed batches for historical analysis
>   - **Last batch metrics**: Show real-time performance data for the most recently processed batch

## Flink processor metrics

The Flink processor exposes Prometheus metrics directly from its JobManager
and TaskManager pods. The `rdi-metrics-exporter` service is not deployed for
Flink-based pipelines, and the metrics described in
[Stream processor metrics](#stream-processor-metrics) are not available.

The full set of metrics returned by the Flink processor is large and includes
every metric emitted by the underlying Flink runtime (job, task, operator,
JVM, network, and connector metrics). See the
[Flink metrics documentation](https://nightlies.apache.org/flink/flink-docs-release-2.0/docs/ops/metrics/)
for the full reference of Flink-emitted metrics, and the
[Flink Prometheus reporter](https://nightlies.apache.org/flink/flink-docs-release-2.0/docs/deployment/metric_reporters/#prometheus)
docs for the naming scheme.

Configure Prometheus to scrape these metrics by enabling the JobManager and
TaskManager `ServiceMonitor` resources under `operator.dataPlane.flinkProcessor`,
as shown in [Helm installation](#helm-installation) above.

### Useful metrics

In addition to the standard Flink metrics, the Flink processor emits a small
set of RDI-specific metrics that cover record counters, source/target
connectivity, and stream backlog. These metrics, together with a curated
subset of native Flink metrics, are surfaced through the
[RDI API v2 metric collections endpoint](/content/integrate/redis-data-integration/reference/api-reference.md)
and are the recommended starting point for dashboards and alerts.

**RDI-emitted metrics** (per pipeline):

| Metric | Description |
|---|---|
| `flink_jobmanager_job_operator_coordinator_stream_type_rdiRecords` | Per-stream record counters. Labels: `stream`, `type` (one of `incoming`, `inserted`, `updated`, `deleted`, `filtered`, `rejected`). |
| `flink_jobmanager_job_operator_coordinator_enumerator_stream_type_rdiRecords` | Per-stream backlog and freshness. Labels: `stream`, `type` (`pending` for stream length, `lastArrival` for the epoch-millisecond timestamp of the last entry). |
| `flink_taskmanager_job_task_operator_rdi_connected` | Source or target connection status (`1` = connected, `0` = disconnected). Filter by `operator_name` equal to `Source:_source` for the source and matching the regex `.*:target:_Writer$` for target writers; treat the source or target as connected if any subtask reports `1`. |
| `flink_taskmanager_job_task_operator_rdi_lastModified` | Epoch-millisecond timestamp of the last successful write to the target Redis database. Filter by `operator_name` matching `.*:target:_Writer$` and take the maximum across subtasks. |
| `flink_taskmanager_job_task_operator_pendingAck` | Number of records emitted by the source but awaiting checkpoint completion before being acknowledged. Sum across subtasks. |

**Native Flink metrics** used by the API:

| Metric | Description |
|---|---|
| `flink_taskmanager_job_task_operator_numRecordsInPerSecond` | Per-operator throughput. For source throughput, filter by `operator_name` equal to `Source:_source` and sum across subtasks. For sink throughput, filter by `operator_name` matching `.*:target:_Writer$` and sum across subtasks and across all target writers. |
| `flink_taskmanager_job_task_busyTimeMsPerSecond` | Time the task spends actively processing records (ms/s). Average across subtasks of the main chained task; exclude the `dlq:_Writer` task. |
| `flink_taskmanager_job_task_idleTimeMsPerSecond` | Time the task spends waiting for input (ms/s). Average across subtasks of the main chained task; exclude the `dlq:_Writer` task. |
| `flink_taskmanager_job_task_backPressuredTimeMsPerSecond` | Time the task spends back-pressured because the downstream cannot keep up (ms/s). Average across subtasks of the main chained task; exclude the `dlq:_Writer` task. |
| `flink_jobmanager_job_lastCheckpointDuration` | Duration of the most recent checkpoint (ms). |
| `flink_jobmanager_job_lastCheckpointSize` | Persisted size of the most recent checkpoint (bytes). |
| `flink_jobmanager_job_numberOfCompletedCheckpoints` | Total number of completed checkpoints. |
| `flink_jobmanager_job_numberOfFailedCheckpoints` | Total number of failed checkpoints. |
| `flink_jobmanager_job_<status>Time` | Time spent in each job state (ms), where `<status>` is one of `running`, `restarting`, `failing`, `cancelling`, `initializing`, `created`, or `deploying`. The metric for the current state is non-zero; all others are zero. Use this to derive both the current job status and the time spent in it. |
| `flink_jobmanager_job_numRestarts` | Total number of job restarts since submission. |

> [!NOTE]
> Flink runtime metric names follow Flink's own naming scheme rather
> than the `rdi_` prefix used by the classic processor. When you build
> dashboards that should work for both processors, query the two metric sets
> separately.

## Operator metrics

The RDI operator exposes Prometheus metrics at the `/metrics` endpoint to monitor the health and state of the operator itself and the Pipeline resources it manages.

The endpoint for operator metrics is `https://<RDI_HOST>/operator/metrics` (or the operator service endpoint in Kubernetes environments).

### Operator metric types

Most of the metrics exposed by the RDI operator are standard controller-runtime [metrics](https://book.kubebuilder.io/reference/metrics-reference).
The metrics that are relevant for RDI operations are listed in the table below:

| Metric Name | Metric Type | Metric Description | Alerting Recommendations |
|-------------|-------------|-------------------|-------------------------|
| `rdi_operator_pipeline_phase` | Gauge | Current phase of each Pipeline resource with labels for `namespace`, `name`, and `phase` (Active, Inactive, Pending, Resetting, Error) | **Critical Alert**: Alert if the phase is "Error" for periods longer than 2 minutes |
| `rdi_operator_is_leader` | Gauge | Leadership status of the operator instance (1 = leader, 0 = not leader) with label for `instance_id` | Informational - monitor to ensure that the correct RDI instance is the leader in HA or DR deployments |

### Understanding operator metrics

**Pipeline phase tracking**: The `rdi_operator_pipeline_phase` metric helps you monitor the lifecycle state of each RDI Pipeline resource. Each pipeline reports its current phase (Active, Inactive, Pending, Resetting, or Error) as a gauge value of `1`, while all other phases for that pipeline are set to `0`. This allows you to track phase transitions and identify pipelines that are stuck in error states.

**Leader election**: In high availability (HA) or disaster recovery (DR) deployments with multiple RDI instances, the `rdi_operator_is_leader` metric indicates which RDI instance is actively managing Pipeline resources. Only one RDI instance should have a value of `1` at any time, while all other instances should report `0`. This metric is useful for troubleshooting leader election issues in HA or DR deployments.

### Accessing operator metrics

In Kubernetes deployments, you can configure Prometheus to scrape operator metrics by enabling the Prometheus ServiceMonitor in your Helm values:

```yaml
operator:
  prometheus:
    enabled: true
    labels:
      release: prometheus
```
**Note:** The ServiceMonitor resources must be labelled correctly for metrics to be auto-scraped by Prometheus. The correct label is configured in Prometheus, by default it is `release: prometheus`.
You can also expose the metrics endpoint externally using an Ingress:

```yaml
operator:
  ingress:
    enabled: true
    hosts:
      - operator.example.com
    pathPrefix: ""
```

Then access metrics at `https://operator.example.com/operator/metrics`.

## Recommended alerting strategy

The alerting strategy described in the sections below focuses on system failures and data integrity issues that require immediate attention. Most other metrics are informational, so you should monitor them for trends rather than trigger alerts.

### Critical alerts (immediate response required)

These are the only alerts that require immediate action:

**Debezium collector alerts:**
- `Connected = 0`: Database connectivity has been lost. RDI cannot function without a database connection.
- `NumberOfErroneousEvents > 0`: Errors are occurring during data processing. This indicates data corruption or processing failures.
- `SnapshotAborted = 1`: The snapshot process has failed, so the initial sync is incomplete.

**Snowflake collector alerts:**
- `riot_cdc_source_connected = 0` for more than 10 polling intervals, which is 30 seconds with the default `poll` of 3 seconds: The collector can't reach Snowflake. Don't wait for more than 5 minutes, because the collector stops when its checks for changes have failed for 5 minutes.
- `riot_cdc_source_last_probe_age_seconds > 120 and riot_cdc_snapshot_running == 0`: The collector has stopped reading a table, even if it still reports the table as connected. If 10 polling intervals are longer than 2 minutes, use them as the threshold. The alert leaves out the snapshot, because the value grows while Snowflake copies the table for the snapshot. It can fire once while the collector fetches a very large batch of changes, for example after a long snapshot or after the collector was stopped for a long time.
- `absent(riot_cdc_source_connected{pipeline="<pipeline>"})` for more than 5 minutes: The collector reports no table metrics, which happens when it fails each time it starts. When a table fails, the collector stops for every table of the source and Kubernetes restarts it. The values of the `riot_cdc_*` metrics can't show a collector that keeps failing, because the metrics are missing while it is down and start from 0 when it restarts. This alert can miss a collector that fails only after it has run for a while.
- On a Helm installation with [kube-state-metrics](https://github.com/kubernetes/kube-state-metrics) only: `increase(kube_pod_container_status_restarts_total{namespace="<rdi-namespace>", container="riotx"}[15m]) > 2`: The collector keeps restarting. Unlike the `absent()` alert, this alert also detects a collector that fails only after it has run for a while.

Don't alert on `riot_cdc_snapshot_aborted`, unlike `SnapshotAborted` for Debezium collectors. It is 1 only until the collector stops, and the collector restarts the snapshot when it resumes.

When a Snowflake collector keeps failing, the pipeline status in
[`redis-di describe`](/content/integrate/redis-data-integration/reference/cli/redis-di-describe.md)
shows its error message, which names the cause.

**Processor alerts:**
- `rejected_records_total > 0`: Records are being rejected. This indicates data quality issues or processing failures.
- `rdi_engine_state`: Alert only if the state indicates a clear failure condition (not just "not running").

**Operator alerts:**
- `rdi_operator_pipeline_phase` with `phase="Error"` for more than 2 minutes: A Pipeline resource has entered an error state and requires investigation.
- No leader in HA or DR setups: If both RDI instances report `rdi_operator_is_leader = 0` for more than 2 minutes, the RDI pipeline is not active. 
- Multiple leaders in HA or DR setups: If both RDI instances report `rdi_operator_is_leader = 1`, RDI is in a "split brain" state.

### Warning alerts (investigate soon)

This alert reports a problem that the Snowflake collector retries by itself. If the problem lasts, the collector stops and Kubernetes restarts it.

**Snowflake collector alerts:**
- `increase(riot_cdc_errors_total{stage=~"probe|fetch"}[10m]) > 0` for more than 10 minutes: Requests to Snowflake keep failing.

### Important monitoring (but not alerts)

You should monitor these metrics on dashboards and review them regularly, but they don't require automated alerts:

- **Queue metrics**: Queue utilization can vary widely and hitting 0% or 100% capacity may be normal during certain operations.
- **Latency metrics**: Lag and processing times depend heavily on business requirements and normal operational patterns.
- **Event counters**: Event rates naturally vary based on application usage patterns.
- **Snapshot progress**: Snapshot duration and progress depend on data size, so you should typically monitor them manually.
- **Schema changes**: Schema change frequency is highly application-dependent.

### Key principles for RDI alerting

- **Alert on failures, not performance**: Focus alerts on system failures rather than performance degradation.
- **Business context matters**: Latency and throughput requirements vary significantly between organizations.
- **Establish baselines first**: Monitor metrics for weeks before you set any threshold-based alerts.
- **Avoid alert fatigue**: If you see too many non-critical alerts, you are less likely to take truly critical issues seriously.
- **Use dashboards for trends**: Most metrics are better suited for dashboard monitoring than alerting

### Monitoring best practices

- **Dashboard-first approach**: Use Grafana dashboards to visualize trends and patterns.
- **Baseline establishment**: Monitor your specific workload for 2-4 weeks before you consider adding more alerts.
- **Business SLA alignment**: Only create alerts for metrics that directly impact your business SLA requirements.
- **Manual review**: Don't use automated alerts to review metric trends. Instead, schedule regular business reviews to check them manually.

## RDI logs

RDI uses [fluentd](https://www.fluentd.org/) and
[logrotate](https://linux.die.net/man/8/logrotate) to ship and rotate logs
for its Kubernetes (K8s) components.
So whenever a containerized component is removed by the RDI operator process or by K8s,
the logs are available for you to inspect.
By default, RDI stores logs in the host VM file system at `/opt/rdi/logs`, with the logs of each
pipeline in a `pipelines/<pipeline>/` directory and the logs of the control plane in a
`control-plane/` directory. See [RDI logs](/content/integrate/redis-data-integration/troubleshooting.md#rdi-logs)
for the names of the log files.
The logs are recorded at the minimum `INFO` level and get rotated when they reach 20 mebibytes (MiB).
RDI retains the last five log rotated files by default.
Logs are in a straightforward text format, which lets you analyze them with several different observability tools.
You can change the default log settings using the
[`redis-di configure-rdi`](/content/integrate/redis-data-integration/reference/cli/redis-di-configure-rdi.md)
command.

## Dump support package

If you ever need to send a comprehensive set of forensics data to Redis support then you should
run the
[`redis-di dump-support-package`](/content/integrate/redis-data-integration/reference/cli/redis-di-dump-support-package.md)
command from the CLI. See
[Troubleshooting](/content/integrate/redis-data-integration/troubleshooting.md#dump-support-package)
for more information.
