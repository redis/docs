---
title: Create and manage databases
alwaysopen: false
categories:
- docs
- operate
- ultra
description: Create a Redis or Redis Terra database, change its size, monitor it, and connect to it.
linkTitle: Databases
weight: 10
---

Create a database from the quick create dialog, or customize its cloud, region, network, and capacity first. After it's created, you can rename it, resize it, watch its metrics, and connect to it.

## Create a database

Quick create picks a cloud, region, and network for you. If your account has no network in that region yet, the console creates one.

1. In the [Ultra console](https://cloud.redis.io/#/ultra), select **Databases** > **New database**. If your account has no resources yet, you can also select **Create Redis** or **Create Redis Terra** on the **Overview** page.
1. Select a **Project**. The account's default project is selected for you.
1. Enter a **Database name**.
1. Under **Type**, select **Redis** or **Redis Terra**. If you started from a **Create Redis** or **Create Redis Terra** button, the type is already set.
1. Review the summary: dataset size, performance, replicas, cloud and region, network, and estimated price.
1. Select **Create Redis** or **Create Redis Terra**.

During the preview, your account gets one free database, and you don't need a payment method to create it. Redis notifies you before billing starts.

<!-- TODO: Confirm what happens when an account creates a second database during the preview. The console doesn't enforce the one-database limit. -->

The database moves through **Configuring network**, **Provisioning database**, and **Database ready**.

### Customize settings

To choose the cloud, region, network, and capacity yourself, select **Customize settings** in the quick create dialog. To leave the create page, select **Back**.

The full create page has these sections:

- **Cloud configuration**: the **Database name**, **Project**, **Cloud vendor**, and **Region**. The console lists only the clouds and regions available to your account.
- **Network**: select **Use existing** to place the database on a network you already have in the region, or **Create new** to create one. See [Create a network](/content/operate/ultra/networking.md#create-a-network) for the **Network name** and **Deployment CIDR** rules.
- **Database type**: the **Type**, then the **Memory architecture**: **In-memory** or **Flex (tiered memory)**.
- **Capacity**: the **Dataset size**, the **Performance tier**, the **Search workers per shard**, and the **Replicas**.
- **Advanced settings**: the clustering mode, shard count, and availability zones.

| Setting | Values |
|---|---|
| **Dataset size** | 1 GiB to 10 GiB for in-memory databases, and 1 GiB to 100 GiB for Flex. Defaults: 1 GiB for Redis, 10 GiB for Redis Terra. |
| **Performance tier** | **Standard** (10% RAM), **Enhanced** (20% RAM), or **Extreme** (40% RAM). Flex only. In-memory databases use **Enhanced**. |
| **Search workers per shard** | **Default**, 2, 4, 6, 8, 16, or 24. More workers raise query throughput for Redis Search. |
| **Replicas** | 1 for Redis and 2 for Redis Terra. You can't change it. |
| **Clustering mode** | **Redis Cluster**. **Non-clustered** isn't available. |
| **Shards count** | **Auto**. |
| **Availability zones** | **Single zone**. **Multi-AZ** isn't available. |

<!-- TODO: Confirm with the product team that Redis databases can use Flex. The form allows it, but the type copy describes Redis as in-memory. -->

The **Total resources** card shows the RAM, vCPU, connections, and bandwidth that the settings give you. The **Total price** is an estimate. During the preview, it shows $0.

<!-- TODO: The console's prices, vCPU, connection, and bandwidth figures are client-side estimates. Confirm what we can say about pricing before publishing, and don't add numbers here until then. -->

Select **Create database**.

## View your databases

The **Databases** page lists the databases in the project selected in the **Project** menu at the top of the console. To see another project's databases, select it from that menu.

Select **Cards** or **Table** to change the view, and use **Search databases** to find a database. Each database's menu has **Connect**, **Edit**, and **Delete database**.

## Change a database

You can change a database's name and dataset size. You can't change its type, memory architecture, performance tier, search workers per shard, replicas, availability zones, or advanced settings after creation.

1. Select **Databases**, then select the database.
1. Select the **Configuration** tab.
1. To rename the database, select **Edit database name**.
1. Change the **Dataset size**. The price card shows the current price, the new price, and the difference. If you make the database smaller than its saved size, make sure the new size can hold your current data.
1. Select **Save changes**, or select **Discard** to keep the current settings.

You can't edit a database while it's provisioning, updating, or deleting.

## Monitor a database

The **Metrics** tab charts the database's activity. Select a time range of 1 hour, 6 hours, 24 hours, or 7 days. While **Auto-refresh** is on, the charts refresh every 30 seconds.

| Section | Redis | Redis Terra |
|---|---|---|
| Effectiveness | Yes | No |
| Performance | Yes | Yes |
| Capacity | Yes | Yes |
| Availability | No | Yes |
| Resources | Yes | Yes |

Both types chart command latency, operations, memory utilization, evictions, CPU utilization, and connected clients. Redis also charts total keys and expired keys. Redis Terra also charts used memory, network throughput, and replication lag, health, and traffic.

Metrics appear after the database is ready to report them.

## Connect to a database

Select **Connect** in the database header, or from the database's menu on the **Databases** page. **Connect** is available once the database's endpoint is ready.

The **Connect to** dialog shows the database's **Connection string** and has these tabs:

- **Endpoints**: the database's endpoint, to copy into your application.
- **Clients**: code snippets for Node.js (node-redis), Python (redis-py), Go (go-redis), and .NET (StackExchange).
- **Terminal**: a Redis CLI (`redis-cli`) command that connects to the database.
- **Coding agents**: a command that adds the database's connection to your project and gives your coding agents Redis skills. Select **Simulate** to see which files change, or **Execute** to change them.

Select **Done** to close the dialog.

The database's **Connectivity** tab shows its **Endpoint** and its **Network**. The endpoint stays the same through resizes and failover, and appears once the database is active. Select **Manage network** to open the network on the **Networking** page.

If you reach the database from your own virtual private cloud (VPC), the **Connectivity** tab also shows:

- **Prometheus endpoint**: the address for scraping the database's metrics with Prometheus.
- **Private DNS hosted-zone ID**: on AWS, the Route 53 private hosted zone that resolves the endpoint. You associate it with your VPC when you [set up VPC peering](/content/operate/ultra/networking.md#set-up-vpc-peering).

<!-- TODO: For databases reached over VPC peering, the connection string has <username> and <password> placeholders. Find out how a user gets the password, and add a step here. -->
<!-- TODO: Confirm where the Prometheus endpoint is reachable from (peered VPCs only?) and whether it needs authentication. -->

### Known limitation: go-redis on a public endpoint

After some failovers, a go-redis client that connects through a public endpoint keeps sending requests to the old primary. Requests for the keys of that shard can fail for 30 to 40 seconds, until the client reloads the cluster topology. By default, go-redis reloads the topology every 60 seconds.

To shorten this time to about 15 seconds, set `ClusterStateReloadInterval` to 1 second in the client's options:

```go
client := redis.NewClusterClient(&redis.ClusterOptions{
    // Your other options, such as Addrs, Password, and TLSConfig.
    ClusterStateReloadInterval: time.Second,
})
```

With this setting, each client sends about 50 more `CLUSTER SHARDS` commands per minute.

## Delete a database

Deleting a database can't be undone.

1. Select **Databases**, then select the database.
1. Select the **Security** tab.
1. Under **Danger zone**, select **Delete this database**.
1. Type the database name to confirm, then select **Delete**.

You can also select **Delete database** from the menu in the database header.
