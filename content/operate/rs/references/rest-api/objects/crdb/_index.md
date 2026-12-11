---
Title: CRDB object
alwaysopen: false
categories:
- docs
- operate
- rs
description: An object that represents an Active-Active database
hideListLinks: true
linkTitle: crdb
weight: $weight
---

An object that represents an Active-Active database.

| Name | Type/Value | Description |
|------|------------|-------------|
| guid | string | The global unique ID of the Active-Active database |
| causal_consistency | boolean | Enables causal consistency across CRDT instances |
| default_db_config| [CRDB database_config]({{< relref "/operate/rs/references/rest-api/objects/crdb/database_config" >}}) object | Default database configuration applied to all instances in the CRDB object. In most cases, instances should use the same configuration. If you need to override `default_db_config` or add configuration values for specific instances, you can use `db_config` in individual [instance objects]({{< relref "/operate/rs/references/rest-api/objects/crdb/instance_info" >}}). For a list of which settings must be identical across all instances and which to set per instance, see the [CRDB database config object]({{<relref "/operate/rs/references/rest-api/objects/crdb/database_config">}}) reference. |
| encryption | boolean | Encrypt communication |
| featureset_version | integer | Active-Active database active FeatureSet version
| instances | array of [CRDB instance_info]({{< relref "/operate/rs/references/rest-api/objects/crdb/instance_info" >}}) objects | |
| local_databases | object | Mapping of instance IDs for local databases to local BDB IDs<br />{{<code>}}[{
  "bdb_uid": string,
  "id": integer
}, ...] {{</code>}} |
| managed_by | string | The component that manages the Active-Active database |
| modules | object | Modules used by the Active-Active database<br />{{<code>}}[{
  "featureset_version": integer,
  "module_name": string
}, ...] {{</code>}} |
| name | string | Name of Active-Active database. Each participating cluster also uses it as the local database name, unless `default_db_config` or the instance's `db_config` sets a `name`. A local database name must be 1-64 characters, use only letters, digits, and hyphens, and start and end with a letter or digit. |
| protocol_version | integer | Active-Active database active protocol version |
| <span class="break-all">volatile_config_fields</span> | array of strings | A list of database configuration fields that will be set even if unchanged |
