---
Title: redis-di get-setting
linkTitle: redis-di get-setting
description: Gets a setting of the RDI instance
weight: 10
alwaysopen: false
categories: ["redis-di"]
url: '/integrate/redis-data-integration/2.2.2/reference/cli/redis-di-get-setting/'
---

Gets one runtime setting of the RDI instance.

## Usage

```
redis-di get-setting <name> [flags]
```

## Options

| Option           | Description                                          |
| :--------------- | :--------------------------------------------------- |
| `-o`, `--output` | Output format: `table` (default), `json`, or `yaml`. |

This command also accepts the
[global options](/content/integrate/redis-data-integration/2.2.2/reference/cli/redis-di.md#global-options).

See [RDI instance settings](/content/integrate/redis-data-integration/2.2.2/reference/instance-settings.md)
for the available settings and what each one does.

## Example

```bash
redis-di get-setting standby_mode
```
