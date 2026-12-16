---
Title: Redis Software release notes 8.2.x
alwaysopen: false
categories:
- docs
- operate
- rs
compatibleOSSVersion: Redis 8.8, 8.6, 8.4, 8.2, 8.0, 7.4, 7.2, 6.2
description: Database-scoped management roles. Data path command auditing.
hideListLinks: true
linkTitle: 8.2.x releases
toc: 'true'
weight: 66
---

> [!NOTE]
> Redis database version 8.0 is a short-term support (STS) release and reaches end of life on December 1, 2026.
> Redis database version 8.4 is a short-term support (STS) release and reaches end of life on January 1, 2027.
> Redis database version 6.2 is a long-term support (LTS) release and reaches end of life on April 1, 2027. See
> [database version support models](/content/operate/rs/installing-upgrading/product-lifecycle.md#database-version-support-models).
>
> After those dates, databases running these versions no longer receive security patches or
> bug fixes on any Redis Software cluster version, and support for
> version-specific issues is limited per your subscription agreement.
>
> Upgrade affected databases to a supported database version. Upgrading from
> Redis 6.2 to Redis 7.2 or later includes the
> [Redis 7.2 breaking changes](/content/operate/rs/release-notes/rs-7-2-4-releases/rs-7-2-4-52.md#redis-72-breaking-changes).
> See the [database version end-of-life schedule](/content/operate/rs/installing-upgrading/product-lifecycle.md#database-version-end-of-life-schedule)
> and [Upgrade a Redis Software database](/content/operate/rs/installing-upgrading/upgrading/upgrade-database.md).

​[​Redis Software version 8.2](https://redis.io/downloads/#Redis_Software) is now available!

## Highlights

This version offers:

- Database-scoped management roles

- Data path command auditing

- FIPS 140-3 support

## Detailed release notes

For more detailed release notes, select a build version from the following table:

{{<table-children columnNames="Version&nbsp;(Release&nbsp;date)&nbsp;,Major changes,Redis Open Source compatibility" columnSources="LinkTitle,Description,compatibleOSSVersion" enableLinks="LinkTitle">}}

## Version changes

### Breaking changes

Redis Software version 8.2.0 introduces the following breaking changes:

- **Local import from Redis Software system directories is no longer supported.** To improve security, database imports that use the `mount_point` source can no longer read files from Redis Software system directories, including `/opt/redislabs`, `/var/opt/redislabs`, `/etc/opt/redislabs`, and any of their subdirectories.

    - Import operations that reference files in these directories now fail.

    - Store import files in a non-system location accessible to Redis Software before you start the import.

- **`smtp_password` is now a write-only field in the Cluster API.** To improve security, the API no longer returns the SMTP password in responses to `GET /v1/cluster`, and the Cluster Manager UI no longer reads or displays the existing password.

    - Applications or scripts that previously expected `smtp_password` to be returned by the Cluster API no longer receive this field.

    - When you update SMTP settings, the existing password cannot be retrieved. To change the SMTP password, provide a new password as part of the update request.

- **Custom module upload is disabled by default.** To improve security, custom (user-defined) module uploads are now disabled by default. A new cluster setting, `allow_modules_upload`, controls access to the custom module upload APIs. When this setting is disabled (the default), requests to `POST /v2/modules/user-defined` and `POST /v2/local/modules/user-defined/artifacts` return `403 modules_upload_disabled`, regardless of user role.

    - To enable custom module uploads, set `allow_modules_upload` to `true` with a `PUT /v1/cluster` request.

    - Applications or automation that call the custom module upload APIs directly receive a `403 modules_upload_disabled` response until the setting is enabled.

    - Existing functionality for listing, deleting, and loading modules is unchanged.

### New package requirements

Redis Software 8.2.0 adds these system packages to its installation requirements:

| Operating system | New required packages |
|------------------|-----------------------|
| RHEL | `boost-serialization`, `curl`, `hostname`, `iptables`, `logrotate`, `sudo` |
| Amazon Linux | `curl`, `iptables`, `logrotate`, `sudo` |
| Ubuntu | `curl`, `hostname`, `logrotate`, `sudo` |

If your hosts install packages only from a private repository mirror, add these packages to the mirror before you upgrade from an earlier version. To list every dependency for a release, see [Offline installation](/content/operate/rs/installing-upgrading/install/offline-installation.md#install-required-dependency-packages).

### Reserved ports

Make sure the following ports are open before upgrading Redis Software.

The following port was added as a reserved port in Redis Software version 8.0.18; however, it is optional instead of reserved in Redis Software version 8.0.20-44:

| Port | Process name | Usage |
|------|--------------|-------|
| 3357 | reconciliation_tree_grpc | Internal communication |

Ports reserved as of Redis Software version 7.22.0:

| Port | Process name | Usage | 
|------|--------------|-------|
| 3346 | cluster_api_internal | Cluster API internal port |
| 3351 | cluster_watchdog_grpc_api | Cluster watchdog now supports gRPC |
| 3352 | grpc_service_mesh | gRPC communication between nodes |
| 3353 | local_grpc_service_mesh | Local gRPC services |
| 3354 | grpc_gossip_envoy | gRPC gossip protocol communication between nodes |
| 3355 | authentication_service | Authentication service internal port |

Ports reserved as of Redis Software version 7.8.2:

| Port | Process name | Usage | 
|------|--------------|-------|
| 3347 | cert_exporter | Reports cluster certificate metrics |
| 3348 | process_exporter | Reports process metrics for DMC and Redis processes |
| 3349 | cluster_wd_exporter | Reports cluster watchdog metrics |
| 3350 | db_controller | Internode communication |
| 9091 | node_exporter | Reports host node metrics related to CPU, memory, disk, and more |
| 9125 | statsd_exporter | Reports push metrics related to the DMC and syncer, and some cluster and node metrics |

See [Ports and port ranges used by Redis Software](/content/operate/rs/networking/port-configurations.md#ports-and-port-ranges-used-by-redis-software) for a complete list.

### Deprecations

#### API deprecations

- The `db_conns_auditing` cluster policy and database configuration field is deprecated. Use the `audit_settings.audit_mode` field instead. Setting `db_conns_auditing` to `true` is equivalent to setting `audit_mode` to `connection`. See [Audit events](/content/operate/rs/security/audit-events.md) for the current auditing configuration.

- The `gradual_src_mode`, `gradual_sync_mode`, and `gradual_sync_max_shards_per_source` parameters are deprecated. Use `gradual_sync_policy` instead. You can set it with [`rladmin tune db`](/content/operate/rs/references/cli-utilities/rladmin/tune.md) or the REST API.

    > [!WARNING]
    > Upgrading to Redis Software version 8.2 can overwrite these settings. Contact Redis Support before you upgrade if any of them differ from these values:
    >
    > - `gradual_sync_mode`: `auto` or `enabled`
    > - `gradual_src_mode`: `disabled`
    > - `gradual_src_max_sources`: `1`
    > - `gradual_sync_max_shards_per_source`: `1`
    >
    > To check the current values, run [`rladmin info db`](/content/operate/rs/references/cli-utilities/rladmin/info.md#info-db).

- The `old_password` field in `POST /v1/users/password` and `PUT /v1/users/password` requests is deprecated and ignored. It was optional and had no effect when adding or resetting a password, so you can remove it from these requests. `old_password` is still required for `DELETE /v1/users/password`, which uses it to identify the password to delete.

- The following REST API fields, deprecated since Redis Software version 6.4.2, are removed in this release:

    - `use_ipv6` (cluster object) — use `use_external_ipv6` instead.

    - `redis_cleanup_job_settings` (job scheduler object) — use `persistence_cleanup_scan_interval` instead.

#### Internal monitoring and v1 Prometheus metrics deprecation

The existing [internal monitoring engine](/content/operate/rs/monitoring/v1_monitoring.md) is deprecated. We recommend transitioning to the new [metrics stream engine](/content/operate/rs/monitoring/metrics_stream_engine/_index.md) for improved performance, enhanced integration capabilities, and modernized metrics streaming.

V1 Prometheus metrics are deprecated but still available. To transition to the new metrics stream engine, either migrate your existing dashboards using [this guide](/content/operate/rs/references/metrics/prometheus-metrics-v1-to-v2.md) or use [new preconfigured dashboards](/content/integrate/prometheus-with-redis-enterprise/_index.md#grafana-dashboards-for-redis-software).

As part of the transition to the metrics stream engine, some internal cluster manager alerts were deprecated in favor of external monitoring solutions. See the [alerts transition plan](/content/operate/rs/references/alerts/alerts-v1-to-v2.md) for guidance.

### REST API changes

| **Build** | **Object or request** | **Field** | **Change** | **Description** |
|---|---|---|---|---|
| [8.2.0-25](/content/operate/rs/release-notes/rs-8-2-releases/rs-8-2-0-25.md#rest-api-changes) | [Cluster](/content/operate/rs/references/rest-api/objects/cluster/_index.md) | `state_machine_smart_client_handoffs_delay_ms` | Change | Minimum changed from 0 to 1. |
| [8.2.0-25](/content/operate/rs/release-notes/rs-8-2-releases/rs-8-2-0-25.md#rest-api-changes) | [Cluster](/content/operate/rs/references/rest-api/objects/cluster/_index.md) | `smtp_use_tls` | Removed | Use `smtp_tls_mode` instead. |
| [8.2.0-25](/content/operate/rs/release-notes/rs-8-2-releases/rs-8-2-0-25.md#rest-api-changes) | [Update database](/content/operate/rs/references/rest-api/requests/bdbs/_index.md#put-bdbs) | `maxclients` | Change | Can be set lower than the current value, down to the minimum the database configuration requires. Previously, a value lower than the current value returned an error. |
| [8.2.6-25](/content/operate/rs/release-notes/rs-8-2-releases/rs-8-2-6-25.md#rest-api-changes) | [Create database v2](/content/operate/rs/references/rest-api/requests/bdbs/_index.md#post-bdbs-v2) | `node_uid` in `recovery_plan.original_bdb_shards` | Change | No longer required for each shard. |
| [8.2.6-25](/content/operate/rs/release-notes/rs-8-2-releases/rs-8-2-6-25.md#rest-api-changes) | [Create database](/content/operate/rs/references/rest-api/requests/bdbs/_index.md#post-bdbs-v1), [update database](/content/operate/rs/references/rest-api/requests/bdbs/_index.md#put-bdbs) | `bigstore_ram_size` | Change | For Redis Flex databases, returns `406 Not Acceptable` with the error code `insufficient_resources` if the RAM per shard, counting replica shards, would be less than 50 MB. |

### Supported platforms

The following table provides a snapshot of supported platforms as of this Redis Software release. See the [supported platforms reference](/content/operate/rs/references/supported-platforms.md) for more details about operating system compatibility.

<span title="Check mark icon">&#x2705;</span> Supported – The platform is supported for this version of Redis Software and Redis Stack modules.

<span title="Warning icon" class="font-serif">:warning:</span> Deprecation warning – The platform is still supported for this version of Redis Software, but support will be removed in a future release.

| Redis Software<br />major versions | 8.2 | 8.0 | 7.22 | 7.8 | 7.4 | 7.2 | 6.4 | 6.2 |
|---------------------------------|:-----:|:-----:|:-----:|:-----:|:-----:|:-----:|:-----:|:-----:|
| **Release date** | Jul 2026 | Oct 2025 | May 2025 | Nov 2024 | Feb 2024 | Aug 2023 | Feb 2023 | Aug 2021 |
| [**End-of-life date**](/content/operate/rs/installing-upgrading/product-lifecycle.md#endoflife-schedule) | Determined after<br />next major release | Jul 2028 | Oct 2027 | May 2027 | Nov 2026 | Feb 2026 | Aug 2025 | Feb 2025 |
| **Platforms** | | | | | | | | |
| RHEL 9 &<br />compatible distros<sup>[1](#table-note-1)</sup> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | – | – | – |
| RHEL 9<br />FIPS mode<sup>[5](#table-note-5)</sup> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | – | – | – | – |
| RHEL 8 &<br />compatible distros<sup>[1](#table-note-1)</sup> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> |
| RHEL 7 &<br />compatible distros<sup>[1](#table-note-1)</sup> | – | – | – | – | – | <span title="Deprecated" class="font-serif">:warning:</span> | <span title="Deprecated" class="font-serif">:warning:</span> | <span title="Deprecated" class="font-serif">:warning:</span> |
| Ubuntu 22.04<sup>[2](#table-note-2)</sup> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | – | – | – | – |
| Ubuntu 20.04<sup>[2](#table-note-2)</sup> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | – |
| Ubuntu 18.04<sup>[2](#table-note-2)</sup> | – | – | – | – | <span title="Deprecated" class="font-serif">:warning:</span> | <span title="Deprecated" class="font-serif">:warning:</span> | <span title="Deprecated" class="font-serif">:warning:</span> | <span title="Deprecated" class="font-serif">:warning:</span> |
| Ubuntu 16.04<sup>[2](#table-note-2)</sup> | – | – | – | – | – | <span title="Deprecated" class="font-serif">:warning:</span> | <span title="Deprecated" class="font-serif">:warning:</span> | <span title="Deprecated" class="font-serif">:warning:</span> |
| Amazon Linux 2023<sup>[6](#table-note-6)</sup> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | – | – | – | – | – | – |
| Amazon Linux 2 | – | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | – |
| Amazon Linux 1 | – | – | – | – | – | <span title="Deprecated" class="font-serif">:warning:</span> | <span title="Deprecated" class="font-serif">:warning:</span> | <span title="Deprecated" class="font-serif">:warning:</span> |
| Kubernetes<sup>[3](#table-note-3)</sup> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> |
| Docker<sup>[4](#table-note-4)</sup> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> |

1. <a name="table-note-1"></a>The RHEL-compatible distributions CentOS, CentOS Stream, Alma, and Rocky are supported if they have full RHEL compatibility. Oracle Linux running the Red Hat Compatible Kernel (RHCK) is supported, but the Unbreakable Enterprise Kernel (UEK) is not supported.

2. <a name="table-note-2"></a>The server version of Ubuntu is recommended for production installations. The desktop version is only recommended for development deployments.

3. <a name="table-note-3"></a>See the [Redis Enterprise for Kubernetes documentation](/content/operate/kubernetes/reference/supported_k8s_distributions.md) for details about support per version and Kubernetes distribution.

4. <a name="table-note-4"></a>[Docker images](/content/operate/rs/installing-upgrading/quickstarts/docker-quickstart.md) of Redis Software are certified for development and testing only.

5. <a name="table-note-5"></a>Supported only if [FIPS was enabled during RHEL installation](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/9/html/security_hardening/switching-rhel-to-fips-mode_security-hardening#proc_installing-the-system-with-fips-mode-enabled_switching-rhel-to-fips-mode) to ensure FIPS compliance.

6. <a name="table-note-6"></a>Amazon Linux 2023 support was added in Redis Software version 8.0.20.

## Known issues

- RS155734: Endpoint availability metrics do not work as expected due to a calculation error.

- RS219531: Upgrading a cluster from Redis Software version 7.2.x or 7.4.x to version 8.2.0 can fail. After the first node is upgraded, a node that still runs the earlier version can lose its replication link to the cluster configuration store. `rladmin` then reports `CCS ERROR: REPLICATION LINK DOWN`, and the upgrade of the next node fails with `Failed to sync with master ccs`.

    To upgrade a Redis Software 7.2.x or 7.4.x cluster, first upgrade it to Redis Software version 8.0.x, and then upgrade to version 8.2.0.

- RS227568: A Redis Flex shard can fail to load its restart file during a hot restart, including a restart during an upgrade. The shard log shows `pre-loading RDB failed (restart.rdb): Invalid argument`, and the shard stays unavailable. If this happens during an upgrade, the upgrade can stall and retrying can also fail the paired shard. Databases without replication can be unavailable for an extended period while data reloads from the AOF. Applies only to databases using Redis Flex (Redis on Flash).

    If a Flex shard stays down or an upgrade stalls, [contact Redis Support](https://redis.io/support/) before retrying. A fix is planned for an upcoming release. This note will be updated when it is available.

## Known limitations

#### Redis Search query failures during rolling upgrades across the 8.4 version boundary

Redis Search queries can fail during a rolling upgrade when a cluster contains shards running Redis versions earlier than 8.4 and shards running Redis version 8.4 or later, due to an internal protocol change introduced in version 8.4. This issue affects only clusters where `parallel_shards_upgrade` has been changed from its default value of `0`. If both conditions apply, expect Redis Search downtime until all nodes are upgraded.

#### Trim ACKED not supported for Active-Active 8.4 databases

For Active-Active databases running Redis database version 8.4, the `ACKED` option is not supported for trimming commands.

#### Rolling upgrade limitation for clusters with custom or deprecated modules

Due to module handling changes introduced in Redis Software version 8.0, upgrading a cluster that contains custom or deprecated modules, such as RedisGraph and RedisGears v2, can become stuck when adding a new node to the cluster during a rolling upgrade.

#### Module commands limitation during Active-Active database upgrades to Redis 8.0

When upgrading an Active-Active database to Redis version 8.0, you cannot use module commands until all Active-Active database instances have been upgraded. Currently, these commands are not blocked automatically.

#### Redis 8.0 database cannot be created with flash

You cannot create a Redis 8.0 database with flash storage enabled. Create a Redis 8.0 database with RAM-only storage instead, or use Redis 8.2 for flash-enabled (Redis Flex) databases.

#### New Cluster Manager UI limitations

The following legacy UI features are not yet available in the new Cluster Manager UI:

- Purge an Active-Active instance.

    Use [`crdb-cli crdb purge-instance`](/content/operate/rs/references/cli-utilities/crdb-cli/crdb/purge-instance.md) instead.

- Search and export the log.

#### SCAN results can be inconsistent during a rolling upgrade in OSS Cluster API mode

During a rolling upgrade with Smart client handoffs (SCH) enabled, when some slot's shards have migrated to a different node but are still reachable from their original node, results of the `SCAN` command might be inconsistent: it might show some of the keys, it might show keys that are not reachable from that node, or it might show no keys. When the slot migration is done, this issue will fix itself.
