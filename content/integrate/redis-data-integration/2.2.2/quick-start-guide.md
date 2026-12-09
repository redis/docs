---
Title: Quickstart
linkTitle: Quickstart
description: Get started with a simple pipeline example
weight: 10
alwaysopen: false
categories: ["redis-di"]
url: '/integrate/redis-data-integration/2.2.2/quick-start-guide/'
---

In this tutorial you will learn how to install RDI and set up a pipeline to ingest live data from a [PostgreSQL](https://www.postgresql.org/) database into a Redis database.

## Prerequisites

- A Redis Enterprise database that will serve as the pipeline target. The dataset that will be ingested is
  quite small in size, so a single shard database should be enough. RDI also needs to maintain its
  own database on the cluster to store state information. *This requires Redis Enterprise v6.4 or greater*.
- [Redis Insight](/content/develop/tools/insight/_index.md)
  to edit your pipeline
- A virtual machine (VM) with one of the following operating systems:  
  {{< embed-md "rdi-os-reqs-2-2-2.md" >}}

## Overview

The following diagram shows the structure of the pipeline we will create (see
the [architecture overview](/content/integrate/redis-data-integration/2.2.2/architecture/_index.md#overview) to learn how the pipeline works):

![Application writes to a database, RDI tracks the changes and updates Redis, and the application reads from Redis](/images/rdi/ingest/ingest-qsg.webp)

Here, the RDI *collector* tracks changes in PostgreSQL and writes them to streams in the 
RDI database in Redis. The *stream processor* then reads data records from the RDI
database streams, processes them, and writes them to the target.

### Install PostgreSQL

We provide a [Docker](https://www.docker.com/) image for an example PostgreSQL
database that we will use for the tutorial. Follow the
[instructions on our Github page](https://github.com/Redislabs-Solution-Architects/rdi-quickstart-postgres/tree/main)
to download the image and start serving the database. The database, which is
called `chinook`, has the [schema and data](https://www.kaggle.com/datasets/samaxtech/chinook-music-store-data?select=schema_diagram.png) for an imaginary online music store
and is already set up for the RDI collector to use.

### Install RDI

Install RDI using the instructions in the
[VM installation guide](/content/integrate/redis-data-integration/2.2.2/installation/install-vm.md).

RDI will create the pipeline template for your chosen source database type at
`/opt/rdi/config`. You will need this pathname later when you prepare the pipeline for deployment
(see [Prepare the pipeline](#prepare-the-pipeline) below).

At the end of the installation, RDI CLI will prompt you to set the access secrets
for both the source PostgreSQL database and the target Redis database. RDI needs these to
run the pipeline.

Use the Redis Enterprise Cluster Manager UI to create the RDI database with the following requirements:

{{< embed-md "rdi-db-reqs-2-2-2.md" >}}

### Prepare the pipeline

During the installation, RDI placed the pipeline templates at `/opt/rdi/config`.
If you go to that folder and run the `ll` command, you will see the pipeline
configuration file, `config.yaml`, and the `jobs` folder (see the page about
[Pipelines](/content/integrate/redis-data-integration/2.2.2/data-pipelines/_index.md) for more information). Use Redis Insight to open
the `config.yaml` file and then edit the following settings:

- Set the `host` to `localhost` and the `port` to 5432.
- Under `tables`, specify the `Track` table from the source database.
- Add the details of your target database to the `target` section.

At this point, the pipeline is ready to deploy.

This tutorial uses one source database, but a pipeline can capture from several source databases
into the same Redis target. See
[Multiple sources in one pipeline](/content/integrate/redis-data-integration/2.2.2/data-pipelines/multiple-sources.md) for more information.

### Create a context (optional) {#create-context}

To manage and inspect RDI, you can use the
[`redis-di`](/content/integrate/redis-data-integration/2.2.2/reference/cli/_index.md)
CLI tool, which has several commands for different purposes. Most of these commands connect to
the RDI API, which you specify with the `--api-url` option. You can avoid typing this and the other
connection options repeatedly by saving them in a *context*.

When you activate a context, its saved connection options are used automatically whenever
you use `redis-di`. If you have more than one RDI installation, you can create a context
for each of them and select the one you want to be active using its unique name.

To create a context, use the
[`redis-di set-context`](/content/integrate/redis-data-integration/2.2.2/reference/cli/redis-di-set-context.md)
command. For a VM installation, the API has the same hostname or IP address as your RDI VM and uses
the default HTTPS port 443:

```bash
redis-di set-context <unique-context-name> --api-url https://<host> --user <user>
```

You can save a few other options, such as a CA certificate (`--cacert`) if the API uses a private
certificate (see the
[reference page](/content/integrate/redis-data-integration/2.2.2/reference/cli/redis-di-set-context.md)
for details). When you have created a context, use
[`redis-di use-context`](/content/integrate/redis-data-integration/2.2.2/reference/cli/redis-di-use-context.md)
to activate it:

```bash
redis-di use-context <context name>
```

There are also subcommands to
[list](/content/integrate/redis-data-integration/2.2.2/reference/cli/redis-di-list-contexts.md)
and [delete](/content/integrate/redis-data-integration/2.2.2/reference/cli/redis-di-delete-context.md)
contexts.

### Deploy the pipeline

You can deploy the pipeline with the following command:

```bash
redis-di deploy --dir <path to pipeline folder>
```

where the path is the one you supplied earlier during the installation. (You may also need
to supply the `--api-url` option if you are not using a
[context](#create-context) as described above.) RDI first
validates your pipeline and then deploys it if the configuration is correct.

You can also use [Redis Insight](/content/develop/tools/insight/rdi-connector.md)
to deploy the pipeline, by adding a connection to the RDI API
endpoint (which has the same hostname or IP address as your RDI VM and uses the default HTTPS port 443) and then clicking the **Deploy** button.

Once the pipeline is running, you can use Redis Insight to view the data flow using the
pipeline metrics. You can also connect to your target database to see the keys that RDI has written there.

See [Deploy a pipeline](/content/integrate/redis-data-integration/2.2.2/data-pipelines/deploy.md)
for more information about deployment settings.

### View RDI's response to data changes

Once the pipeline has loaded a *snapshot* of all the existing data from the source,
it enters *change data capture (CDC)* mode (see the
[architecture overview](/content/integrate/redis-data-integration/2.2.2/architecture/_index.md#overview)
and the
[ingest pipeline lifecycle](/content/integrate/redis-data-integration/2.2.2/data-pipelines/_index.md#pipeline-lifecycle)
for more information
).

To see the RDI pipeline working in CDC mode:
 
- Create a simulated load on the source database
  (see [Generating load on the database](https://github.com/Redislabs-Solution-Architects/rdi-quickstart-postgres?tab=readme-ov-file#generating-load-on-the-database)
  to learn how to do this).
- Run
  [`redis-di describe`](/content/integrate/redis-data-integration/2.2.2/reference/cli/redis-di-describe.md)
  to see the flow of records. To watch it update live, pair the command with `watch`, for example
  `watch -n 1 redis-di describe`.
- Use [Redis Insight](/content/develop/tools/insight/_index.md) to look at the data in the target database.
