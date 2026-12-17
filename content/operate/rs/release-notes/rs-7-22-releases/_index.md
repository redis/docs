---
Title: Redis Software release notes 7.22.x
alwaysopen: false
categories:
- docs
- operate
- rs
compatibleOSSVersion: Redis 7.4, 7.2, 6.2
description: Diagnostic logging service. Call home client to send daily usage statistics to Redis. Usage reports in support packages. Revamp database API. Migration status API. Two-dimensional rack awareness. New version for actions API. Additional REST API enhancements.
hideListLinks: true
linkTitle: 7.22.x releases
toc: 'true'
weight: 68
---

> [!NOTE]
> Redis database version 6.2 is a long-term support (LTS) release and reaches end of life on April 1, 2027. See
> [database version support models](/content/operate/rs/installing-upgrading/product-lifecycle.md#database-version-support-models).
>
> After that date, databases running Redis 6.2 no longer receive security patches or
> bug fixes on any Redis Software cluster version, and support for
> 6.2-specific issues is limited per your subscription agreement.
>
> Upgrade Redis 6.2 databases to a supported database version. Upgrading from
> Redis 6.2 to Redis 7.2 or later includes the
> [Redis 7.2 breaking changes](/content/operate/rs/release-notes/rs-7-2-4-releases/rs-7-2-4-52.md#redis-72-breaking-changes).
> See the [database version end-of-life schedule](/content/operate/rs/installing-upgrading/product-lifecycle.md#database-version-end-of-life-schedule)
> and [Upgrade a Redis Software database](/content/operate/rs/installing-upgrading/upgrading/upgrade-database.md).

​​Redis Software version 7.22 is now available!

## Highlights

This version offers:

- Performance improvements

- Diagnostic logging service

- Call home client to send daily usage statistics to Redis

- Usage reports in support packages

- Revamp database API

- Migration status API

- Two-dimensional rack awareness

- New version for actions API

- Additional REST API enhancements

## Detailed release notes

For more detailed release notes, select a build version from the following table:

{{<table-children columnNames="Version&nbsp;(Release&nbsp;date)&nbsp;,Major changes,Redis Open Source compatibility" columnSources="LinkTitle,Description,compatibleOSSVersion" enableLinks="LinkTitle">}}

## Version changes

- The fully qualified domain name is now validated using the FQDN library instead of a regex during cluster creation.

### Breaking changes

- Redis Software installation script changes:

    - Added `--skip-updating-env-path` option to [`install.sh`](/content/operate/rs/installing-upgrading/install/install-script.md).

    - Added `skip_updating_env_path` parameter to the [installation answers file](/content/operate/rs/installing-upgrading/install/manage-installation-questions.md#configure-file-to-answer).

### Reserved ports

Make sure the following ports are open before upgrading Redis Software.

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

See [Ports and port ranges used by Redis Software](/content/operate/rs/networking/port-configurations.md#ports-and-port-ranges-used-by-redis-enterprise-software) for a complete list.

### Deprecations

#### API deprecations

- Deprecated [`GET /v1/bdbs/<uid>/actions/optimize_shards_placement`](/content/operate/rs/references/rest-api/requests/bdbs/actions/optimize_shards_placement.md#get-bdbs-actions-optimize-shards-placement) REST API request. Use [`PUT /v1/bdbs/<uid>/actions/revamp?dry_run=true`](/content/operate/rs/references/rest-api/requests/bdbs/actions/revamp.md#put-bdbs-actions-revamp) to get an optimized shard placement blueprint for a database instead.

- Deprecated the `data_files` option for the `recovery_plan` specified in [`POST /v2/bdbs`](/content/operate/rs/references/rest-api/requests/bdbs/_index.md#post-bdbs-v2) requests. Use the new `original_bdb_shards` option to recover a database from the provided list of shards instead.

- Deprecated [`PUT /v1/cluster/update_cert`](/content/operate/rs/references/rest-api/requests/cluster/certificates/_index.md#put-cluster-update_cert) REST API requests as of Redis Software version 7.22.2. Use [`PUT /v1/cluster/certificates`](/content/operate/rs/references/rest-api/requests/cluster/certificates/_index.md#put-cluster-certificates) to update cluster certificates instead.

#### Internal monitoring and v1 Prometheus metrics deprecation

The existing [internal monitoring engine](/content/operate/rs/monitoring/v1_monitoring.md) is deprecated. We recommend transitioning to the new [metrics stream engine](/content/operate/rs/monitoring/metrics_stream_engine/_index.md) for improved performance, enhanced integration capabilities, and modernized metrics streaming.

V1 Prometheus metrics are deprecated but still available. To transition to the new metrics stream engine, either migrate your existing dashboards using [this guide](/content/operate/rs/references/metrics/prometheus-metrics-v1-to-v2.md) now, or wait to use new preconfigured dashboards when they become available in a future release.

### REST API changes

| **Build** | **Object or request** | **Field** | **Change** | **Description** |
|---|---|---|---|---|
| [7.22.0-95](/content/operate/rs/release-notes/rs-7-22-releases/rs-7-22-0-95.md#rest-api-changes) | [Node](/content/operate/rs/references/rest-api/objects/node.md) | `rack_id` | Change | Must start with a letter, end with a letter or digit, and contain only letters, digits, hyphens (`-`), and underscores (`_`). |
| [7.22.0-95](/content/operate/rs/release-notes/rs-7-22-releases/rs-7-22-0-95.md#rest-api-changes) | [Update database](/content/operate/rs/references/rest-api/requests/bdbs/_index.md#put-bdbs) | `shard_key_regex` | Change | Changing the hashing policy to or from standard hashing no longer requires the `flush` action. Changing from one custom hashing policy to another still requires it. |
| [7.22.0-95](/content/operate/rs/release-notes/rs-7-22-releases/rs-7-22-0-95.md#rest-api-changes) | [Upgrade database](/content/operate/rs/references/rest-api/requests/bdbs/upgrade.md#post-bdbs-upgrade) | | Change | Returns `409 Conflict` with the error code `object_modified` instead of `500 Internal Server Error` if the database changes while the upgrade starts. |
| [7.22.2-20](/content/operate/rs/release-notes/rs-7-22-releases/rs-7-22-2-20.md#rest-api-changes) | All `GET` requests | | Change | Fields that were never set are returned with their default values. Previously, these fields were left out of the response. |
| [7.22.2-55](/content/operate/rs/release-notes/rs-7-22-releases/rs-7-22-2-55.md#rest-api-changes) | [Update cluster certificates](/content/operate/rs/references/rest-api/requests/cluster/certificates/_index.md#put-cluster-certificates) | `ccs_internode_encryption`, `data_internode_encryption` | Change | Returns `400 Bad Request` with the error code `unsupported_certificate_public_key` if a certificate in the chain uses a key type other than RSA. |
| [7.22.2-79](/content/operate/rs/release-notes/rs-7-22-releases/rs-7-22-2-79.md#rest-api-changes) | [Update cluster certificates](/content/operate/rs/references/rest-api/requests/cluster/certificates/_index.md#put-cluster-certificates) | `ccs_internode_encryption` | Change | Returns `400 Bad Request` if the leaf certificate doesn't include both the TLS client authentication and TLS server authentication extended key usages. |

### Supported platforms

The following table provides a snapshot of supported platforms as of this Redis Software release. See the [supported platforms reference](/content/operate/rs/references/supported-platforms.md) for more details about operating system compatibility.

<span title="Check mark icon">&#x2705;</span> Supported – The platform is supported for this version of Redis Software and Redis Stack modules.

<span title="Warning icon" class="font-serif">:warning:</span> Deprecation warning – The platform is still supported for this version of Redis Software, but support will be removed in a future release.

| Redis Software<br />major versions | 8.0 | 7.22 | 7.8 | 7.4 | 7.2 | 6.4 | 6.2 |
|---------------------------------|:-----:|:-----:|:-----:|:-----:|:-----:|:-----:|:-----:|
| **Release date** | Oct 2025 | May 2025 | Nov 2024 | Feb 2024 | Aug 2023 | Feb 2023 | Aug 2021 |
| [**End-of-life date**](/content/operate/rs/installing-upgrading/product-lifecycle.md#endoflife-schedule) | Determined after<br />next major release | Oct 2027 | May 2027 | Nov 2026 | Feb 2026 | Aug 2025 | Feb 2025 |
| **Platforms** | | | | | | | |
| RHEL 9 &<br />compatible distros<sup>[1](#table-note-1)</sup> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | – | – | – |
| RHEL 9<br />FIPS mode<sup>[5](#table-note-5)</sup> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | – | – | – | – |
| RHEL 8 &<br />compatible distros<sup>[1](#table-note-1)</sup> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> |
| RHEL 7 &<br />compatible distros<sup>[1](#table-note-1)</sup> | – | – | – | – | <span title="Deprecated" class="font-serif">:warning:</span> | <span title="Deprecated" class="font-serif">:warning:</span> | <span title="Deprecated" class="font-serif">:warning:</span> |
| Ubuntu 22.04<sup>[2](#table-note-2)</sup> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | – | – | – | – |
| Ubuntu 20.04<sup>[2](#table-note-2)</sup> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | – |
| Ubuntu 18.04<sup>[2](#table-note-2)</sup> | – | – | – | <span title="Deprecated" class="font-serif">:warning:</span> | <span title="Deprecated" class="font-serif">:warning:</span> | <span title="Deprecated" class="font-serif">:warning:</span> | <span title="Deprecated" class="font-serif">:warning:</span> |
| Ubuntu 16.04<sup>[2](#table-note-2)</sup> | – | – | – | – | <span title="Deprecated" class="font-serif">:warning:</span> | <span title="Deprecated" class="font-serif">:warning:</span> | <span title="Deprecated" class="font-serif">:warning:</span> |
| Amazon Linux 2 | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | – |
| Amazon Linux 1 | – | – | – | – | <span title="Deprecated" class="font-serif">:warning:</span> | <span title="Deprecated" class="font-serif">:warning:</span> | <span title="Deprecated" class="font-serif">:warning:</span> |
| Kubernetes<sup>[3](#table-note-3)</sup> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> |
| Docker<sup>[4](#table-note-4)</sup> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> | <span title="Supported">&#x2705;</span> |

1. <a name="table-note-1"></a>The RHEL-compatible distributions CentOS, CentOS Stream, Alma, and Rocky are supported if they have full RHEL compatibility. Oracle Linux running the Red Hat Compatible Kernel (RHCK) is supported, but the Unbreakable Enterprise Kernel (UEK) is not supported.

2. <a name="table-note-2"></a>The server version of Ubuntu is recommended for production installations. The desktop version is only recommended for development deployments.

3. <a name="table-note-3"></a>See the [Redis Enterprise for Kubernetes documentation](/content/operate/kubernetes/reference/supported_k8s_distributions.md) for details about support per version and Kubernetes distribution.

4. <a name="table-note-4"></a>[Docker images](/content/operate/rs/installing-upgrading/quickstarts/docker-quickstart.md) of Redis Software are certified for development and testing only.

5. <a name="table-note-5"></a>Supported only if [FIPS was enabled during RHEL installation](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/9/html/security_hardening/switching-rhel-to-fips-mode_security-hardening#proc_installing-the-system-with-fips-mode-enabled_switching-rhel-to-fips-mode) to ensure FIPS compliance.

## Known issues

- RS131972: Creating an ACL that contains a line break in the Cluster Manager UI can cause shard migration to fail due to ACL errors.

- RS155734: Endpoint availability metrics do not work as expected due to a calculation error.

- RS156391: The `job_scheduler`'s memory usage can increase significantly when the diagnostic logging service is enabled.


## Known limitations

#### Upload modules before OS upgrade

If the cluster contains any databases that use modules, you must upload module packages for the target OS version to a node in the existing cluster before you upgrade the cluster's operating system.

See [Upgrade a cluster's operating system](/content/operate/rs/installing-upgrading/upgrading/upgrade-os.md) for detailed upgrade instructions.

#### New Cluster Manager UI limitations

The following legacy UI features are not yet available in the new Cluster Manager UI:

- Purge an Active-Active instance.

    Use [`crdb-cli crdb purge-instance`](/content/operate/rs/references/cli-utilities/crdb-cli/crdb/purge-instance.md) instead.

- Search and export the log.

#### RedisGraph prevents upgrade to RHEL 9 

You cannot upgrade from a prior RHEL version to RHEL 9 if the Redis Software cluster contains a RedisGraph module, even if unused by any database. The [RedisGraph module has reached end-of-life](https://redis.com/blog/redisgraph-eol/) and is completely unavailable in RHEL 9.

#### Query results might include hash keys with lazily expired fields

If one or more fields of a hash key expire after an `FT.SEARCH` or `FT.AGGREGATE` query begins, Redis does not account for these lazily expired fields. As a result, keys with expired fields might still be included in the query results, leading to potentially incorrect or inconsistent results.

#### Active defragmentation does not stop mid-key for JSON

Active defragmentation does not stop mid-key for JSON data. Large keys are defragmented in full, which might cause latency spikes.
