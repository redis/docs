---
categories:
- docs
- develop
- stack
- oss
- rs
- rc
- oss
- kubernetes
- clients
description: Learn how to avoid disruptions during Redis server maintenance.
linkTitle: Smart client handoffs
title: Smart client handoffs
scope: overview
relatedPages:
- /develop/clients/redis-py/connect#connect-using-smart-client-handoffs-sch
- /develop/clients/nodejs/connect#connect-using-smart-client-handoffs-sch
- /develop/clients/ioredis/connect#connect-using-smart-client-handoffs-sch
- /develop/clients/lettuce/connect#connect-using-smart-client-handoffs-sch
- /develop/clients/jedis/connect#connect-using-smart-client-handoffs-sch
- /develop/clients/go/connect#connect-using-smart-client-handoffs-sch
- /develop/clients/dotnet/connect#connect-using-smart-client-handoffs-sch
topics:
- smart-client-handoffs
- resilience
weight: 50
aliases:
- /develop/clients/sce/
---

*Smart client handoffs (SCH)* is a feature of Redis Cloud and
Redis Software servers that lets them actively notify clients
about planned server maintenance shortly before it happens. This
lets a client reconnect or otherwise respond gracefully without significant
interruptions in service.

SCH is primarily useful when server software or hardware upgrades
are required. It provides two main features to help the
client avoid disruptions in service during the maintenance period:

-   **Relaxed timeouts**: Upgrades tend to impact the general performance of the server.
    Advance notification of the upgrade lets a client adjust its command
    timeouts to take this into account and avoid aborting commands too soon.
-   **Pre-handoffs**: Upgrades also involve migrating
    Redis shards to new nodes, which inevitably disconnects clients from
    existing nodes. However, with some advance warning of the disconnection,
    a client can buffer commands, connect to a new node, and then resume
    the buffered commands without aborting any of them. As a result, users
    see no disruption in service. These transparent reconnections to new endpoints
    are known as *pre-handoffs*.

> [!NOTE]
> SCH does not work with blocking connections.
> These include connections used for blocking operations like
> [`BLPOP`](/content/commands/blpop.md) and also
> [pub/sub](/content/develop/pubsub/_index.md) subscriptions.
> All non-blocking operations are safe to use with SCH.

## SCH support in Redis client libraries

SCH is enabled automatically on the client side during connection
if you select the [RESP3](/content/develop/reference/protocol-spec.md#resp-versions)
protocol, which is a requirement for SCH. However, you can
configure some parameters, such as the timeouts to use
during maintenance.

The following table lists the Redis client libraries that support SCH,
and the versions that added support for standard routing and for
[OSS Cluster API](/content/operate/rs/databases/configure/oss-cluster-api.md) connections.
Standard routing covers any connection that doesn't use the OSS Cluster API.

| Client | Standard routing | OSS Cluster API |
| :-- | :-- | :-- |
| [redis-py](/content/develop/clients/redis-py/connect.md#connect-using-smart-client-handoffs-sch) | v7.0.0 | v7.2.0 |
| [node-redis](/content/develop/clients/nodejs/connect.md#connect-using-smart-client-handoffs-sch) | v5.9.0 | v5.11.0 |
| [ioredis](/content/develop/clients/ioredis/connect.md#connect-using-smart-client-handoffs-sch) | v6.1.0 | - |
| [Lettuce](/content/develop/clients/lettuce/connect.md#connect-using-smart-client-handoffs-sch) | v7.0.0 | - |
| [Jedis](/content/develop/clients/jedis/connect.md#connect-using-smart-client-handoffs-sch) | v8.1.0 | v8.1.0 |
| [go-redis](/content/develop/clients/go/connect.md#connect-using-smart-client-handoffs-sch) | v9.16.0 | v9.18.0 |
| [StackExchange.Redis](/content/develop/clients/dotnet/connect.md#connect-using-smart-client-handoffs-sch) | v3.3.0 | v3.3.0 |

> [!NOTE]
> SCH is currently disabled when a client is configured for
> [Client-side geographic failover](/content/develop/clients/failover.md).
> Integration of the two features is planned for a future release.

## SCH support in Redis server products

### Redis Cloud

SCH is enabled by default on Redis Cloud. The level of support depends on how
you connect to the database and whether you use standard routing or the
[OSS Cluster API](/content/operate/rs/databases/configure/oss-cluster-api.md):

| Connection method | Standard routing | OSS Cluster API |
| :-- | :-- | :-- |
| [AWS PrivateLink](/content/operate/rc/security/aws-privatelink.md) | Relaxed timeouts and pre-handoffs | Relaxed timeouts only |
| [Google Cloud Private Service Connect](/content/operate/rc/security/private-service-connect.md) | Relaxed timeouts only | Not available |
| All other connection methods | Relaxed timeouts and pre-handoffs | Relaxed timeouts and pre-handoffs |

"Relaxed timeouts only" means that you still get the benefit of relaxed
timeouts during database version upgrades, but the connection doesn't support
pre-handoffs. Private Service Connect doesn't support the OSS Cluster API.

### Redis Software

You must enable SCH explicitly on self-managed Redis Software servers by using the
[v1/cluster](/content/operate/rs/references/rest-api/requests/cluster/_index.md)
REST API request. Both options below default to `false`. Each one applies to
databases with a different routing setup, so set the one that matches your databases
(or both):

| Option | Applies to |
| :-- | :-- |
| `client_maint_notifications` | Databases that use standard routing |
| `oss_cluster_client_maint_notifications` | Databases that use the [OSS Cluster API](/content/operate/rs/databases/configure/oss-cluster-api.md) |

A database checks only the option that matches its routing setup. For example, a
database with the OSS Cluster API enabled ignores `client_maint_notifications`.

The example below shows how to set both options to `true` using the
[`curl`](https://curl.se/) command line utility:

```bash
curl -k -X PUT -H "accept: application/json" \
    -H "content-type: application/json" \
    -u "test@redis.com:test123" \
    -d '{ "client_maint_notifications": true, "oss_cluster_client_maint_notifications": true }' \
    https://localhost:9443/v1/cluster
```

Redis Software uses relaxed timeouts to avoid command failures during
database version upgrades. SCH is supported for Redis Software from v8.0.2 on,
and OSS Cloud and OSS Cluster API from v8.0.16 on.

The degree of support for pre-handoffs depends on
the specific upgrade method you use, as detailed in the table below.

{{< embed-md "rs-sch-support.md" >}}

### Redis Enterprise for Kubernetes

SCH is supported for [Redis Software for Kubernetes](/content/operate/kubernetes/_index.md) when your application and the cluster run within the same Kubernetes pod network. You enable it with the `clientMaintenanceNotifications` field of the RedisEnterpriseCluster (REC) custom resource. See [Enable smart client handoffs (SCH)](/content/operate/kubernetes/networking/smart-client-handoffs.md) for instructions.

### Redis Open Source

SCH is not currently supported for [Redis Open Source](/content/operate/oss_and_stack/_index.md).
