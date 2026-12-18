---
title: Build with an agent
linkTitle: Build with an agent
alwaysopen: false
categories:
- docs
- getting started
description: Connect AI agents to Redis documentation and give them Redis-specific skills.
weight: 60
aliases:
- /develop/getting-started/build-with-an-agent/
---

Redis publishes four agent-facing tools that work alongside the client libraries covered elsewhere in these docs:

- [Redis Docs MCP](#redis-docs-mcp) — a hosted server that lets any MCP-compatible agent search, fetch, and ask questions against the Redis documentation itself.
- [Redis Cloud remote MCP](#redis-cloud-remote-mcp) - a hosted server that lets an agent manage your Redis Cloud account.
- [Redis MCP server](/content/integrate/redis-mcp/_index.md) — a server you run yourself that lets an agent read, write, and query data in your own Redis database.
- [Agent Skills](#agent-skills) — packaged instructions that teach a coding agent Redis-specific patterns (data modeling, connections, search, security, and more).

To connect a database and set up your coding agent in one step, see [Set up a project with one command](#set-up-a-project-with-one-command).

## Set up a project with one command

The `redisctl init` command prepares a project for Redis and for your coding agent. It connects a database, installs the [Redis agent skills](#agent-skills), and registers the [Redis Model Context Protocol (MCP) server](/content/integrate/redis-mcp/_index.md) with your agent. It needs Node.js 18 or later.

To set up a project:

1. In the root of your project, preview what the command will do. This step writes nothing:

    ```sh
    npx @redis/redisctl init --dry-run
    ```

1. Run the command:

    ```sh
    npx @redis/redisctl init
    ```

1. Answer the prompts. Choose where the database comes from: Redis Cloud (the default), a local Redis, or a connection string you paste. Then choose which coding agents to configure. For Redis Cloud, the command opens your browser so you can sign in the first time.

1. Start your coding agent in the project directory. It picks up the skills and the MCP server.

The command detects your language, package manager, and framework, and it detects which of Claude Code, Cursor, VS Code, and Codex you have. When it finishes, it checks the connection with `PING` and a `SET`/`GET` round trip.

### Files the command writes

| File | Contents |
|------|----------|
| `.env` | The `REDIS_URL` connection string. This is the only file that holds the credentials, and the command adds it to `.gitignore` first. |
| `.env.example` | A placeholder `REDIS_URL` that is safe to commit. |
| `.agents/skills/` | The Redis agent skills. When Claude Code is the only agent, they go in `.claude/skills/`. |
| `.agents/skills/redis-project-setup/SKILL.md` | A skill with the facts about this project: the client code for your language, which database it uses, and `redis-cli` commands. It holds no credentials. |
| `.mcp.json` | The Redis MCP server entry for Claude Code. |
| `.cursor/mcp.json` | The Redis MCP server entry for Cursor. |
| `.vscode/mcp.json` | The Redis MCP server entry for VS Code. |

The command also installs the Redis client package for your language. Codex gets the skills but no MCP file, because Codex reads its MCP servers from your user configuration.

The [Redis MCP server](/content/integrate/redis-mcp/_index.md) that the command registers connects your agent to the database in this project. The server runs through `uvx`, or through Docker when `uvx` is missing. The launcher also runs through `sh`. On Windows, use WSL or put the `sh` from Git Bash on your `PATH`. To run the server yourself or configure other clients, see [Install the server](/content/integrate/redis-mcp/install.md) and [Configure client apps](/content/integrate/redis-mcp/client-conf.md).

### Common options

| Option | Meaning |
|--------|---------|
| `--dry-run` | Print the plan and write nothing. |
| `--cloud` | Use a Redis Cloud database. The command reuses the database named by `--name`, lets you pick one, or creates one on the free Essentials plan. |
| `--name <name>` | With `--cloud`, the database to reuse, or the name of a new one. |
| `--url <redis-url>` | Use an existing database with a `redis://` or `rediss://` URL. |
| `--agent <name>` | Configure specific agents: `claude`, `cursor`, `vscode`, `codex`, or `all`. Repeat the option or separate names with commas. |
| `--no-skills` | Skip the Redis agent skills. The `redis-project-setup` skill is still written. |
| `--defaults` | Take the defaults instead of asking. With no database option, this creates a local Docker container. |

To see every option, run `npx @redis/redisctl init --help`. If you run the command again, it keeps your existing setup. It replaces a `redis` entry in an MCP config only when the entry differs, and it leaves other servers in the file alone.

## Redis Docs MCP

[`redis.io/mcp`](https://redis.io/mcp) is a public, read-only [Model Context Protocol](https://modelcontextprotocol.io/introduction) server that serves the Redis documentation to any MCP client. It requires no API key or sign-up.

> [!NOTE]
> This is a different server from the [Redis MCP server](/content/integrate/redis-mcp/_index.md) (`mcp-redis`). `mcp-redis` is a self-hosted server that connects an agent to *your own* Redis database, so it can run commands against your data. The Redis Docs MCP server has no access to any Redis instance except Redis's own documentation index.


### Connect a client

Add the server to your MCP client's configuration:

```json
{
  "mcpServers": {
    "redis-docs": {
      "url": "https://redis.io/mcp"
    }
  }
}
```

## Redis Cloud remote MCP

The [Redis Cloud remote MCP server](/content/integrate/redis-mcp/remote-cloud-mcp.md) at `https://cloud.mcp.redis.io/mcp` lets an agent manage the resources in your Redis Cloud account, such as subscriptions, databases, and Agent Memory stores. It signs in with your Redis Cloud API keys.

To set it up, open the [Agents page](https://cloud.redis.io/#/agents/mcp) in the Redis Cloud console. It shows the configuration for your agent and links to where you create your API keys. For manual setup, limits, and troubleshooting, see [Redis Cloud remote MCP server](/content/integrate/redis-mcp/remote-cloud-mcp.md).

## Agent skills

[`redis/agent-skills`](https://github.com/redis/agent-skills) is Redis's published collection of [Agent Skills](https://agentskills.io/) — packaged instructions and resources that extend a coding agent's knowledge of Redis-specific patterns. Once installed, an agent automatically applies the relevant skill when it detects a matching task; you don't invoke them manually.

| Skill | Covers |
|-------|--------|
| `redis-core` | Data structures, key naming strategies, memory management, TTLs, and when to use JSON versus Hash |
| `redis-connections` | Connection pooling, multiplexing, pipelining, and client-side caching |
| `redis-search` | Full-text search schemas, aggregation queries, and vector similarity (HNSW/FLAT) for RAG pipelines |
| `redis-semantic-cache` | Caching LLM responses with LangCache and configurable similarity thresholds |
| `redis-clustering` | Cluster operations using hash tags and replica reads |
| `redis-security` | Authentication, TLS encryption, ACL policies, and network security |
| `redis-observability` | Monitoring with `INFO`, `SLOWLOG` analysis, and Redis Insight |
| `iris-development` | Agent Memory provisioning and long-term memory search |

### Install

Install the full collection with the [Agent Skills CLI](https://agentskills.io/):

```sh
npx skills add redis/agent-skills
```

Or install it as a plugin in your agent tool of choice:

- **Claude Code**: `/plugin marketplace add redis/agent-skills`
- **Cursor**: `/add-plugin redis`
- **ChatGPT/Codex**: use the package under [`plugins/redis-development/`](https://github.com/redis/agent-skills/tree/main/plugins/redis-development) in the repository

## See also

- [Redis MCP server](/content/integrate/redis-mcp/_index.md) — connect an agent to your own Redis database
- [Redis client libraries](/content/develop/clients/_index.md)
- [Redis for AI agents](/content/develop/get-started/redis-in-ai.md)
