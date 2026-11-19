---
title: Redis Ultra
alwaysopen: false
categories:
- docs
- operate
- ultra
description: Run your cache, primary database, and agent context on one Redis platform.
linkTitle: Redis Ultra
hideListLinks: true
weight: 25
bannerText: Redis Ultra is currently in preview. Features and behavior are subject to change.
bannerChildren: true
---

{{< ultra-layers >}}

Redis Ultra is a next-generation managed Redis platform, now in preview. It runs your cache, your primary database, and your agents' context on one platform at Redis latency, so you run one system instead of several.

<!-- TODO: Access to the Ultra console is enabled per account. Confirm how a preview customer gets access, and add it here. -->

## What is Redis Ultra?

Redis Ultra is one platform for cache, data, and agent workloads that:

- **Replaces separate systems**: one platform holds your cache, your primary database, and the session state, memory, and other context your agents read on every turn
- **Adds agent context with Redis Iris**: Redis Iris gives your agents memory, approved answers, governed access to business data, and turn-by-turn tracing. See [Redis Iris](/content/develop/ai/context-engine/_index.md).
- **Grows past RAM with Redis Flex**: tiering keeps hot data in RAM and extends it with local Non-Volatile Memory Express (NVMe) solid-state drives (SSDs), so a database holds up to 4 TiB at Redis speed. The console calls this **Tiered memory**.
- **Sizes the database for you**: quick create picks the cloud, region, network, and capacity, and you can customize any of them
- **Keeps your data private**: databases have private endpoints that you reach from your own virtual private cloud (VPC) over VPC peering
- **Keeps endpoints stable**: a database's endpoint stays the same when you resize it and through failover
- **Organizes your work**: projects group your databases, and roles control what each person on your team can do

## Why use Redis Ultra?

Agents multiply every read, write, and context lookup, and Redis Ultra is built for that load. It keeps your agents and apps fast as you scale, and you pay less as your data grows. Redis Ultra is an AI-first platform designed for security and performance.

<!-- TODO: "You pay less as your data grows": the console's per-GiB estimates are lower for tiered memory, but they're placeholders, and the price per GiB doesn't fall with size. Confirm the claim and what it rests on with the product team before publishing. -->
<!-- TODO: "Fast as you scale": the console has no autoscaling; you resize a database yourself. Confirm the claim with the product team. -->

One rule decides the type. If the data can be rebuilt from another source, choose Redis. If it can't, choose Redis Terra.

<div class="grid grid-cols-1 md:grid-cols-2 gap-6 my-6">
  <div class="p-5 border border-redis-pen-300 rounded-lg">
    <h3 class="text-redis-ink-900 font-semibold mb-3">Redis</h3>
    <ul class="space-y-1 text-redis-pen-600">
      <li>Evictable, ephemeral state</li>
      <li>Highly available, with eventual consistency</li>
      <li>A cache in front of a slower database</li>
      <li>Session and token state that's read on every request</li>
    </ul>
  </div>
  <div class="p-5 border border-redis-pen-300 rounded-lg">
    <h3 class="text-redis-ink-900 font-semibold mb-3">Redis Terra</h3>
    <ul class="space-y-1 text-redis-pen-600">
      <li>A durable system of record</li>
      <li>Consistent for idempotent commands, with reads at cache speed</li>
      <li>Persistent storage for AI-scale apps</li>
      <li>A primary database for apps that can't wait on disk</li>
    </ul>
  </div>
</div>

Either type also handles real-time counters and leaderboards, with sorted sets and atomic counters for ranking, rate limiting, and quotas, and queues and streams that hand work between services.

## Database types

You choose a database's type when you create it, and you can't change it later.

| | Redis | Redis Terra |
|---|---|---|
| Consistency | Eventual | Strong (for idempotent commands) |
| Durability | No | Yes |
| Default memory architecture | In-memory | Tiered memory |
| Replicas | 1 | 2 |

Both types can use either memory architecture:

- **In-memory** keeps all data in RAM, up to 1 TiB per database.
- **Tiered memory** uses Redis Flex to extend RAM with SSDs, up to 4 TiB per database.

<!-- TODO: These pages present Redis Iris as part of Redis Ultra, but Iris services aren't in the Ultra console yet. Confirm when Iris is available in Ultra before publishing. -->
<!-- TODO: Confirm "at Redis latency" and "at Redis speed" for tiered memory with the product team. -->
<!-- TODO: The console labels this option Tiered memory. Confirm with the product team that Redis Flex is the right name for it in Ultra. -->

For sizing and the other settings, see [Create and manage databases](/content/operate/ultra/databases.md).

## Next steps

Learn [how Redis Ultra works](/content/operate/ultra/concepts/_index.md), from the building blocks to choosing and sizing a database, or try the [interactive demo](/content/operate/ultra/concepts/interactive-demo.md).
