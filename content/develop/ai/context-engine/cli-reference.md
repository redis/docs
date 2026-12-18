---
alwaysopen: false
categories:
- docs
- develop
- ai
description: Every iris CLI command on one page, grouped by service, with the credentials each one needs and examples for common tasks.
hideListLinks: true
linktitle: CLI reference
title: iris CLI reference
weight: 8
---

The `iris` command-line interface (CLI) ships in the [`redis-iris`](https://pypi.org/project/redis-iris/) package. This page lists every command it has, grouped by service, so you can see what the CLI can do before you open a service's guide. To install it and connect it to Redis Cloud or a self-managed deployment, see [SDK and CLI setup](/content/develop/ai/context-engine/sdk-and-cli.md).

Each command's options are in its help, which is always current for the version you have installed:

```bash
iris agent-memory namespaces create --help
```

## Command shape

Every command reads the same way. Shared options go before the service name, and the command's own arguments and options go after the verb:

```bash
iris [shared options] <service> <noun> <verb> [arguments] [options]
iris --json agent-memory namespaces create support-floor --reuse
```

| Shared option | What it does |
|:--------------|:-------------|
| `--json` | Print one JSON value on stdout, and errors as one JSON value on stderr. |
| `--no-input` | Never prompt. Commands that would ask, such as `delete`, need `--yes`. |
| `--profile NAME` | Use a profile from the configuration file. |
| `--config FILE` | Read configuration from `FILE`. |
| `--project ID` | Scope control-plane commands to one Redis Cloud project. |
| `-v` | Log each request's method, URL, and status on stderr. |

## Credentials

Commands take one of two kinds of credential. The tables in [Every command](#every-command) show which one each command takes.

| Credential | Used by | On Redis Cloud | On a self-managed deployment |
|:-----------|:--------|:---------------|:-----------------------------|
| Admin | `service` commands, Agent Memory `memory-types`, `databases` and `extractors`, Agent Playbooks `clear` and `extraction`, Context Gateway `upstream` and `policy`, and `identity keys` | A Redis Cloud API key pair, `REDIS_CLOUD_API_KEY` and `REDIS_CLOUD_API_SECRET` | The service token, `IRIS_<SERVICE>_SERVICE_TOKEN` |
| API key | Everything else: memories, namespaces, FAQs, skills, proposals, tools, intents, and matching | The service's API key, `IRIS_<SERVICE>_API_KEY` | The same |

An API key command also needs the service's URL and resource ID, such as `IRIS_AGENT_MEMORY_URL` and `IRIS_AGENT_MEMORY_STORE_ID`. `service create --write-env .env` writes all three. For a resource you created in the console, `service env ID --write .env` writes the URL and ID; it runs on Redis Cloud without the API key pair. Your agent uses the same variables, so a command that works in your shell works for the agent.

## The same verbs in every service

Each service is created and connected with the same `service` verbs, so you can learn them once:

| Command | Common options | What it does |
|:--------|:---------------|:-------------|
| `service create` | `--name`, `--dry-run`, `--reuse`, `--write-env PATH`, `--expires` | Create the resource, create its API key, and write its URL, ID, and key to a file. The key is never printed. |
| `service key ID` | `--write PATH`, `--expires` | Create another API key and write it to a file. |
| `service env ID` | `--write PATH` | Write the URL and ID of a resource that already exists. |
| `service check ID` | `--env-file PATH` | Check every hop from the CLI to the resource, and stop at the first one that fails. |
| `service delete ID` | `--yes` | Delete the resource. An Agent Memory store is deleted with everything in it. A Playbook with extraction bindings or a Gateway with Upstreams is refused, and the error names each one. |

Context Gateway's `service create` has no `--dry-run`, and its `service check` has no `--env-file`.

```bash
iris agent-memory service create --name support-memory --dry-run
iris agent-memory service create --name support-memory --write-env .env
iris agent-memory service check "$IRIS_AGENT_MEMORY_STORE_ID" --env-file .env
```

## Common tasks

### Agent Memory

```bash
iris agent-memory namespaces create support-floor --reuse          # a shared namespace
iris agent-memory namespaces list --scope shared
iris agent-memory memories move mem-1 mem-2 --namespace support-floor
iris agent-memory memories search "how this customer wants answers" --owner cust-1042 --prompt
iris agent-memory memories forget --owner cust-1042 --yes          # erase one customer
```

`memories search --prompt` prints the block an agent would add to its prompt for that owner. See [Namespaces](/content/develop/ai/context-engine/agent-memory/namespaces/_index.md).

### Agent Playbooks

```bash
iris agent-playbooks faqs plan ./faqs --publish changed --detailed-exitcode   # exit 2 if changes are pending
iris agent-playbooks faqs sync ./faqs --publish changed --prune
iris agent-playbooks faqs import ./faqs --dry-run
iris agent-playbooks proposals accept PRP_ID --publish
```

### Context Gateway

```bash
iris context-gateway upstream add --name github --endpoint "$MCP_URL" --bearer-secret env:GITHUB_TOKEN
iris context-gateway connect --client claude-code --write .mcp.json
iris context-gateway tools list
```

### Intent Router

```bash
iris intent-router intents add --file intents.yaml
iris intent-router match "I lost my card" --router-id "$IRIS_INTENT_ROUTER_ID" --min-score 0.5 --limit 3
```

### Identity

```bash
iris identity keys list --product intent
iris identity keys rotate KEY_ID --env IRIS_INTENT_ROUTER_API_KEY --write .env --grace 1h
```

## Every command

Each row is one noun and its verbs. A row without a noun lists commands directly under the service, such as `iris agent-memory health`.

<!-- Generated from the iris 1.6.0 command tree: 144 commands. -->

### `iris agent-memory` ([guide](/content/develop/ai/context-engine/agent-memory/_index.md))

| Noun | Commands | Credentials |
|:-----|:---------|:------------|
| `service` | create · list · show · env · key · check · delete | Admin |
| `memory-types` | list · show · create | Admin |
| `databases` | list | Admin |
| `extractors` | list · show · create · delete | Admin |
| `namespaces` | list · show · create · update · delete · search | API key |
| `memories` | list · search · move · forget | API key |
| `sessions` | list · show | API key |
| (none) | health | API key |

### `iris agent-playbooks` ([guide](/content/develop/ai/context-engine/agent-playbooks/_index.md))

| Noun | Commands | Credentials |
|:-----|:---------|:------------|
| `service` | create · list · show · key · env · check · update · credentials show · credentials set · delete | Admin |
| `faqs` | list · show · versions · search · validate · plan · sync · push · import · imports list · imports show · export · publish · withdraw · delete | API key |
| `skills` | list · show · versions · search · validate · plan · sync · push · export · publish · withdraw · resource get · delete | API key |
| (none) | clear | Admin |
| (none) | discover · health · stats | API key |
| `proposals` | list · show · resource · search · create · evidence · replace · accept · dismiss · restore · purge | API key |
| `extraction` | bind · delete · enable · list · pause · show | Admin |

### `iris context-gateway` ([guide](/content/develop/ai/context-engine/context-gateway/_index.md))

| Noun | Commands | Credentials |
|:-----|:---------|:------------|
| `service` | list · show · create · env · key · update · delete · diagnose · check | Admin |
| `upstream` | list · show · add · update · enable · disable · refresh · tools · delete | Admin |
| `policy` | list · set · clear | Admin |
| `tools` | list · search · call | API key |
| `handle` | page · query · count · aggregate · describe · release | API key |
| (none) | connect · health | API key |

### `iris intent-router` ([guide](/content/develop/ai/context-engine/intent-router/_index.md))

| Noun | Commands | Credentials |
|:-----|:---------|:------------|
| `service` | list · show · create · env · key · update · delete · models · check | Admin |
| `intents` | list · show · update · delete · add | API key |
| `examples` | list · show · add · delete | API key |
| (none) | match · clear · health | API key |

### `iris identity`

| Noun | Commands | Credentials |
|:-----|:---------|:------------|
| `keys` | list · show · revoke · rotate | Admin |

## JSON output and errors

With `--json`, a command prints one JSON value on stdout. A failure prints one JSON value on stderr instead, `{"error": {"code", "message", "details"}}`, and nothing on stdout. Errors never include a credential's value.

| Exit code | Meaning |
|:----------|:--------|
| `0` | Success. |
| `1` | The request failed, for example `not_found`, `resource_exists`, `unauthenticated` (HTTP 401), or `forbidden` (HTTP 403). |
| `2` | The command was refused before any request, for example `input_error` or `configuration_error`. |

Run the command again with `-v` to see each request it sent.
