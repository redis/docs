---
title: Plan a Flex deployment for Redis Software
alwaysopen: false
categories:
- docs
- operate
- rs
description: Hardware requirements, sizing guidelines, best practices, and limitations for Flex databases on Redis Software.
hideListLinks: true
linkTitle: Plan deployment
weight: 10
---

Review the following hardware requirements, sizing guidelines, best practices, and known limitations before you deploy a Redis Software cluster for Flex databases.

## Checklist

Before you deploy Flex, verify:

```checklist {id="rs-flex-list"}
- [ ] You have locally attached NVMe or SSD dedicated to Flex data and keys.
- [ ] The flash capacity is greater than the total provisioned database size.
- [ ] Your working set is much smaller than the total dataset and fits a high-RAM hit-rate pattern.
```

## Version requirements

To create Flex databases, you need:

- Redis Software cluster version 8.0.2-17 or later

- Redis database version 8.2 or later

## Hardware requirements

When planning a Flex deployment, consider the following flash drive requirements:

- Flash storage must be locally attached. Network-attached storage (NAS), storage area networks (SAN), or solutions such as AWS Elastic Block Storage (EBS) are not supported.

- Flash storage must be dedicated to Flex database data and keys. It should not be used for durability, binaries, or persistence.

- For the best performance, the SSDs should be NVMe based. NVMe Gen 5 or Gen 4 is recommended. Gen 3 is also supported, but not recommended for best performance.

- Flash storage must be greater than the total provisioned database size to account for write buffers, space amplification, and more. Flash space should be approximately three times the total memory limit of all Flex databases on the node. Because you can increase a database's memory limit after creation, size flash storage for the expected peak memory limit.

See the general Redis Software [hardware requirements](/content/operate/rs/installing-upgrading/install/plan-deployment/hardware-requirements.md) for additional requirements.

## Sizing guidelines

Size your Redis Flex databases based on data volume, shard count, RAM-to-flash ratio, and CPU allocation to balance capacity, throughput, and latency.

### Shard size

Flex databases consist of shards—independent data partitions that handle a portion of the dataset and request load. Each shard runs as a self-contained Redis process with dedicated memory, CPU, and flash resources.

Use these standard building blocks to plan capacity:

- 50 GB per shard

- Allocate 1 vCPU per shard

For example, a 1 TB dataset requires 20 shards, with 50 GB per shard.

### CPU allocation

Throughput capacity scales with both CPU cores and the RAM-to-flash ratio. At minimum, allocate 1 vCPU per 50 GB shard.

### RAM-to-flash ratio

The RAM-to-flash ratio directly affects throughput and latency:

- More RAM increases throughput and lowers latency.

- Less RAM lowers throughput and increases latency, but reduces cost.

Actual performance can vary based on your data model, commands, and network latency.

Databases that use Redis Search need more RAM. See [Plan memory and performance](/content/operate/rs/flex/search.md#plan-memory-and-performance) for Redis Search on Flex.

## Feature and data type compatibility

| Data type/feature | Flex support |
|------------------|--------------|
| [Active-Active databases](/content/operate/rs/databases/active-active/_index.md) | <span title="Not supported">&#x274c;</span>Not supported |
| [JSON](/content/develop/data-types/json/_index.md) | <span title="Supported">&#x2705;</span> Supported |
| [Probabilistic data structures](/content/develop/data-types/_index.md#probabilistic-data-types) | <span title="Supported">&#x2705;</span> Supported |
| [Redis Search](/content/operate/rs/flex/search.md) | <span title="Supported">&#x2705;</span> Supported |
| Standard [Redis data types](/content/develop/data-types/_index.md) | <span title="Supported">&#x2705;</span> Supported |
| [Time series](/content/develop/data-types/timeseries/_index.md) | <span title="Not supported">&#x274c;</span>Not supported |

## Best practices

- Store small keys and values when possible. Avoid objects larger than 10 KB, which can reduce performance because the entire value moves between RAM and flash.

- Start with a balanced ratio, such as 20% RAM to 80% flash, and monitor latency and throughput metrics.

- Increase RAM percentage if 99th-percentile latency exceeds your target or cache hit rates drop.

- Decrease RAM percentage if memory utilization is high but latency remains stable to lower cost and improve efficiency.

- Re-evaluate the ratio of RAM to flash periodically as dataset size and access patterns evolve.

## Known limitations

- Flex databases cannot store keys or values larger than 4GB in flash storage. Larger keys or values will be stored in RAM only, and warnings will appear in the Redis logs:

    ```sh
    # WARNING: key too big for disk driver, size: 4703717276, key: subactinfo:htable
    ```

## Next steps

- [Get started](/content/operate/rs/flex/get-started.md): Configure Flex on your cluster.
- [Scale your deployment](/content/operate/rs/flex/scale.md): Learn scaling strategies.