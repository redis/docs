---
Title: Build a support agent with MCP
alwaysopen: false
categories:
- docs
- operate
- rc
description: Have your coding agent set up Redis Cloud and Redis Agent Memory for a customer support agent through MCP, then run the agent and a notebook playground.
hideListLinks: true
linkTitle: Agent builder
weight: 38
---

Choose your coding agent and language, and the builder gives you everything to stand up a customer support agent that remembers each customer. Your coding agent does most of the setup through the [Redis Cloud remote MCP server](/content/integrate/redis-mcp/remote-cloud-mcp.md): it creates a free Redis Cloud Essentials database and a Redis Agent Memory store for you.

The builder runs in your browser. It doesn't call Redis Cloud, and it never asks for your keys.

## Before you begin

You need:

- A Redis Cloud account with the [Redis Cloud API enabled](/content/operate/rc/api/get-started/enable-the-api.md), and an API account key and API user key for a user with the Owner role. See [Manage API keys](/content/operate/rc/api/get-started/manage-api-keys.md).
- A coding agent that supports Streamable HTTP, custom request headers, and MCP elicitation. The Redis Cloud MCP server uses elicitation to ask you to approve the Agent Memory store.
- An API key for an OpenAI-compatible model provider, for the support agent's replies.
- Python 3.11 or later, or Node.js 22 or later.

## Build your agent

{{< rc-agent-builder >}}

## What gets set up, and by whom

| Step | Who does it | How |
|---|---|---|
| Connect the MCP servers | You | Copy the configuration from **1. Connect**. |
| Create a free Essentials database | Your coding agent | The Redis Cloud MCP server. No confirmation needed. |
| Create the Agent Memory store | Your coding agent | The Redis Cloud MCP server. You approve the change in your client. |
| Create the store's API key | You | In the Redis Cloud console. See [Create an API key](/content/operate/iris/agent-memory/view-service.md#create-an-api-key). |
| Write `.env`, `.env.example`, and the agent code | Your coding agent | From the setup prompt in **2. Set up**, which includes the agent code. You add the keys to `.env` yourself. |
| Try the store | You | Run the notebook from **4. Notebook**. |

The Redis Cloud MCP server manages Essentials subscriptions and databases and Agent Memory stores. Set up other Redis Iris services, such as [Agent Playbooks](/content/operate/iris/agent-playbook/create-playbook.md), in the Redis Cloud console.

## Next steps

- Learn how the agent uses memory in each turn in the [Redis Agent Memory developer guide](/content/develop/ai/context-engine/agent-memory/developer-guide.md).
- Connect other MCP clients to the store with [Connect with MCP](/content/develop/ai/context-engine/agent-memory/mcp.md).
- Add approved answers for common questions with [Agent Playbooks](/content/operate/iris/agent-playbook/create-playbook.md).
- See the limits and troubleshooting for the [Redis Cloud remote MCP server](/content/integrate/redis-mcp/remote-cloud-mcp.md).
