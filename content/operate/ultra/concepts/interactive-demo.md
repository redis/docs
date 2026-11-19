---
title: Redis Ultra interactive demo
alwaysopen: false
categories:
- docs
- operate
- ultra
description: Compare the benefits of Redis Ultra over using separate systems for agent turns, database types, and sizing ratios.
linkTitle: Interactive demo
weight: 10
---

{{< ultra-demo >}}

The demo has three steps:

1. **The big picture**: one turn of a support agent reads a session, the agent's memory, an order, and a tool result. Play it on separate systems, then on Redis Ultra, where every lookup stays on one platform.
1. **Choose a type**: pick a workload and see which database type the rule chooses. If the data can be rebuilt from another source, choose Redis. If it can't, choose Redis Terra.
1. **Size it with Redis Flex**: set the dataset size, memory architecture, and performance tier, and see how the dataset splits between RAM and solid-state drives (SSDs).

The demo runs in your browser and doesn't create a database. The separate systems in the first step are generic, and the sizes, tiers, and RAM shares match the Ultra console. To learn more, see [How Redis Ultra works](/content/operate/ultra/concepts/_index.md).
