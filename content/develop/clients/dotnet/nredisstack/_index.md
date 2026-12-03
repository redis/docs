---
aliases: /develop/connect/clients/dotnet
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
description: Access Redis Open Source modules
linkTitle: NRedisStack extensions
title: NRedisStack extensions guide
weight: 30
---

[NRedisStack](https://github.com/redis/NRedisStack) is a library that builds upon [StackExchange.Redis](https://github.com/StackExchange/StackExchange.Redis) and provides an API for the extended set of Redis data types and features, such as [JSON](/content/develop/data-types/json/_index.md), [Redis search](/content/develop/ai/search-and-query/_index.md),
[probabilistic data types](/content/develop/data-types/probabilistic/_index.md), and [Time series](/content/develop/data-types/timeseries/_index.md).
The sections below explain how to install `NRedisStack`. Note that this also installs
`StackExchange.Redis` as a dependency, so you don't need to install it as a separate step.

`NRedisStack` requires a running Redis server. For production apps, provision
a hosted Redis resource such as [Redis Cloud](/content/operate/rc/_index.md) or
[Azure Managed Redis](https://learn.microsoft.com/en-us/azure/redis/overview). For
local development and testing, you can also run Redis Open Source locally. See
[Install Redis Open Source](/content/operate/oss_and_stack/install/_index.md)
for installation instructions.

> [!NOTE]
> You can also access Redis with an object-mapping client interface. See
> [Redis OM for .NET](/content/integrate/redisom-for-net/_index.md)
> for more information.

## Install

Using the `dotnet` CLI, run:

```bash
dotnet add package NRedisStack
```

## Redis Open Source modules

To access Redis Open Source capabilities, use the appropriate interface like this:

```cs
IBloomCommands bf = db.BF();    // Bloom filter commands
ICuckooCommands cf = db.CF();  // Cuckoo filter commands
ICmsCommands cms = db.CMS();   // Count-min sketch commands
ITopKCommands topk = db.TOPK(); // Top-K commands
ITdigestCommands tdigest = db.TDIGEST(); // T-digest commands
ISearchCommands ft = db.FT();  // Redis search commands
IJsonCommands json = db.JSON(); // JSON commands
ITimeSeriesCommands ts = db.TS(); // Time series commands
```

From `NRedisStack` 1.9.0, the same prefixes also work on a database that is
async-only: the wrapper that `WithRetry()` returns, a batch, or a transaction.
They return the async command classes, such as `JsonCommandsAsync` and
`SearchCommandsAsync`. Before 1.9.0, you had to construct these classes
yourself, for example `new JsonCommandsAsync(db)`.

```cs
// WithRetry() is in the StackExchange.Redis.Availability namespace.
IDatabaseAsync retrying = db.WithRetry(RetryPolicy.Default);
var json = retrying.JSON();    // JsonCommandsAsync

IBatch batch = db.CreateBatch();
Task<bool> set = batch.JSON().SetAsync("user:1", "$", new { name = "Paul" });
batch.Execute();
```

## More information

See the other pages in this section for more information and examples.
