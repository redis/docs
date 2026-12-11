---
Title: Cluster paths requests
alwaysopen: false
categories:
- docs
- operate
- rs
description: Requests to get the directory paths in the cluster configuration
headerRange: '[1-2]'
linkTitle: paths
weight: $weight
---

| Method | Path | Description |
|--------|------|-------------|
| [GET](#get-cluster-paths) | `/v1/cluster/paths` | Get the directory paths in the cluster configuration |

## Get cluster paths {#get-cluster-paths}

```sh
GET /v1/cluster/paths
```

Gets the absolute directory paths in the cluster configuration, such as the installation, configuration, log, and storage directories. If you installed Redis Software to [custom directories](/content/operate/rs/installing-upgrading/install/customize-install-directories.md), the response shows those paths.

#### Required permissions

| Permission name |
|-----------------|
| [view_cluster_info](/content/operate/rs/references/rest-api/permissions.md#view_cluster_info) |

### Request {#get-request}

#### Example HTTP request

```sh
GET /v1/cluster/paths
```

#### Request headers

| Key | Value | Description |
|-----|-------|-------------|
| Host | cnm.cluster.fqdn | Domain name |
| Accept | application/json | Accepted media type |

### Response {#get-response}

Returns a JSON object that maps each path name to its absolute path. The response includes every absolute path in the cluster configuration. The following example shows part of a response for a cluster installed to the default directories.

#### Example JSON body

```json
{
    "bigstoredatadir": "/var/opt/redislabs/flash",
    "bindir": "/opt/redislabs/bin",
    "cnmlibdir": "/opt/redislabs/lib/cnm",
    "cnmlogdir": "/var/opt/redislabs/log",
    "confdir": "/etc/opt/redislabs",
    "ephemeralconfdir": "/etc/opt/redislabs",
    "ephemeraldatadir": "/var/opt/redislabs/tmp"
}
```

### Status codes {#get-status-codes}

| Code | Description |
|------|-------------|
| [200 OK](https://www.rfc-editor.org/rfc/rfc9110.html#name-200-ok) | No error |
