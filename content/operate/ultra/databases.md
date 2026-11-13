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

Create a database from the quick create dialog, or customize its cloud, region, network, and capacity first. After it's created, you can rename it, resize it, watch its metrics, and connect to it from a peered virtual private cloud (VPC).

## Create a database

Quick create picks a cloud, region, and network for you. If your account has no network in that region yet, the console creates one.

1. In the Ultra console, select **Databases** > **New database**. You can also select **Create Redis** or **Create Redis Terra** on the **Overview** page.
1. Select a **Project**. The account's default project is selected for you.
1. Enter a **Database name**.
1. Under **Type**, select **Redis** or **Redis Terra**. If you started from a **Create Redis** or **Create Redis Terra** button, the type is already set.
1. Review the summary: dataset size, performance, replicas, cloud and region, network, and estimated price.
1. Select **Create Redis** or **Create Redis Terra**.

    If your account has no payment method, the button reads **Continue to payment**. Select it, add a card, and the console creates the database. See [Add a payment method](/content/operate/ultra/billing.md#add-a-payment-method).

    If you don't have permission to add a payment method, the console shows **A payment method is required to create a database.** Ask an account administrator to add one.

The database moves through **Configuring network**, **Provisioning database**, and **Database ready**.

### Customize settings

To choose the cloud, region, network, and capacity yourself, select **Customize settings** in the quick create dialog. To leave the create page, select **Back**.

The create page doesn't take a payment method. Add one first: see [Add a payment method](/content/operate/ultra/billing.md#add-a-payment-method).

The full create page has these sections:

- **Cloud configuration**: the **Database name**, **Project**, **Cloud vendor**, and **Region**. The console lists only the clouds and regions available to your account.
- **Network**: select **Use existing** to place the database on a network you already have in the region, or **Create new** to create one. See [Create a network](/content/operate/ultra/networking.md#create-a-network) for the **Network name** and **Deployment CIDR** rules.
- **Database type**: the **Type**, then the **Memory architecture**: **In-memory** or **Tiered memory**.
- **Capacity**: the **Dataset size**, the **Performance tier**, and the **Replicas**.
- **Advanced settings**: the clustering mode, shard count, and availability zones.

| Setting | Values |
|---|---|
| **Dataset size** | 1 GiB to 1 TiB for in-memory databases, and 1 GiB to 4 TiB for tiered memory. Defaults: 64 GiB for Redis, 1.5 TiB for Redis Terra. |
| **Performance tier** | **Standard** (10% RAM), **Enhanced** (20% RAM), or **Extreme** (40% RAM). Tiered memory only. In-memory databases use **Enhanced**. |
| **Replicas** | 1 for Redis and 2 for Redis Terra. You can't change it. |
| **Clustering mode** | **Redis Cluster**. **Non-clustered** isn't available. |
| **Shards count** | **Auto**. |
| **Availability zones** | **Single zone**. **Multi-AZ** isn't available. |

<!-- TODO: Confirm with the product team that Redis databases can use tiered memory. The form allows it, but the type copy describes Redis as in-memory. -->

The **Total resources** card shows the RAM, vCPU, connections, and bandwidth that the settings give you. The **Total price** is an estimate.

<!-- TODO: The console's prices, vCPU, connection, and bandwidth figures are client-side estimates. Confirm what we can say about pricing before publishing, and don't add numbers here until then. -->

Select **Create database**.

## Change a database

You can change a database's name, dataset size, and, for tiered memory, its performance tier. You can't change its type, memory architecture, replicas, availability zones, or advanced settings after creation.

1. Select **Databases**, then select the database.
1. Select the **Configuration** tab.
1. To rename the database, select **Edit database name**.
1. Change the **Dataset size** or **Performance tier**. The price card shows the current price, the new price, and the difference.
1. Select **Save changes**, or select **Discard** to keep the current settings.

You can't edit a database while it's provisioning, updating, or deleting.

## Monitor a database

The **Metrics** tab charts the database's activity. Select a time range of 1 hour, 6 hours, 24 hours, or 7 days. The charts refresh every 30 seconds.

| Section | Redis | Redis Terra |
|---|---|---|
| Effectiveness | Yes | No |
| Performance | Yes | Yes |
| Capacity | Yes | Yes |
| Availability | No | Yes |
| Resources | Yes | Yes |

The charts include command latency, operations, memory utilization, used memory, total keys, evictions, expired keys, CPU utilization, connected clients, network throughput, and, for Redis Terra, replication lag, health, and traffic.

Metrics appear after the database is ready to report them.

## Connect to a database

Databases have a private endpoint only. Connect to it from a VPC that's peered with the database's network. See [Set up VPC peering](/content/operate/ultra/networking.md#set-up-vpc-peering).

The **Connectivity** tab shows:

- **Private endpoint**: the address your application connects to. It stays the same through resizes and failover. It appears once the database is active.
- **Prometheus endpoint**: the address for scraping the database's metrics with Prometheus.
- **Private DNS hosted-zone ID**: on AWS, the Route 53 private hosted zone that resolves the private endpoint. You associate it with your VPC when you [set up VPC peering](/content/operate/ultra/networking.md#set-up-vpc-peering).
- **Network**: the network the database runs in, and its VPC peering. Select **Manage network** to open it on the **Networking** page.

<!-- TODO: The console doesn't show database credentials. Find out how a user gets the password for the private endpoint, and add a step here. -->
<!-- TODO: Confirm where the Prometheus endpoint is reachable from (peered VPCs only?) and whether it needs authentication. -->

## Delete a database

Deleting a database can't be undone.

1. Select **Databases**, then select the database.
1. Select the **Security** tab.
1. Under **Danger zone**, select **Delete this database**.
1. Type the database name to confirm, then select **Delete**.

You can also select **Delete database** from the menu in the database header.
