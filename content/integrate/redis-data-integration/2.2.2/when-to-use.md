---
Title: When to use RDI
alwaysopen: false
categories:
- docs
- integrate
- rs
- rdi
description: Understand when (and when not) to use RDI.
group: di
hideListLinks: false
linkTitle: When to use RDI
summary: Redis Data Integration keeps Redis in sync with the primary database in near
  real time.
type: integration
tocEmbedHeaders: true
weight: 5
url: '/integrate/redis-data-integration/2.2.2/when-to-use/'
---

RDI is designed to support apps that must use a disk-based database as the system of record
but must also be fast and scalable. This is a common requirement for mobile and web
apps with a rapidly-growing number of users; the performance of the main database is fine at first
but it will soon struggle to handle the increasing demand without a cache.

## Guidelines for using RDI

Use the information in the sections below to determine whether RDI is a good fit for your architecture.

```decision-tree
```

{{< embed-md "rdi-when-to-use-2-2-2.md" >}}

> [!NOTE]
> The throughput and data-size limits above apply to the
> [Flink processor](/content/integrate/redis-data-integration/2.2.2/architecture/classic-vs-flink.md),
> which RDI 1.18.0 introduced and which is the default processor from RDI 2.0.0.
> The classic processor supports about half of each limit.

{{< embed-md "rdi-when-not-to-use-2-2-2.md" >}}

### Decision tree for using RDI

Use the decision tree below to determine whether RDI is a good fit for your architecture:

{{< embed-md "rdi-when-to-use-dec-tree-2-2-2.md" >}}
