---
Title: Self-managed Redis Context Gateway
alwaysopen: false
categories:
- docs
- operate
- iris
description: Deploy, configure, and operate Redis Context Gateway on a self-managed Kubernetes cluster.
linkTitle: Self-managed
weight: 40
hideListLinks: true
aliases:
- /operate/iris/context-retriever/self-managed/
---

The `redis-iris` chart `1.1.1-rc.1` deploys the Context Gateway Control Plane and Data Plane, with the Identity Service that issues and checks agent keys. Context Gateway values go under the `contextGateway:` key, and the chart's `examples/context-gateway.yaml` is a working values file to start from. You provide the Redis databases, the `https://` origin MCP clients reach the Data Plane at, and the suite license. The chart doesn't install Redis, Vault, or Secrets Store CSI (Container Storage Interface) Driver resources. To install, follow [Install the Redis Iris suite](/content/operate/iris/self-managed/_index.md), then [Deploy](/content/operate/iris/context-gateway/self-managed/deploy.md).

> [!NOTE]
> `1.1.1-rc.1` is a release candidate. Helm skips release candidates unless you name one, so pass `--version 1.1.1-rc.1` to every `helm` command on these pages.

Agents call the Data Plane's Model Context Protocol (MCP) endpoint, described in the [MCP API Reference](/content/develop/ai/context-engine/context-gateway/api-reference.md). The [Control Plane API Reference](/content/operate/iris/context-gateway/self-managed/control-plane-api-reference.md) documents the self-managed administration endpoints for Gateways and Upstreams.

## What you deploy

| Component | Purpose | Service port |
| --- | --- | --- |
| Control Plane | Create Gateways, register Upstreams, write credentials, and validate agent-key grants. | `9100` |
| Data Plane | Serve each Gateway's MCP endpoint and call its Upstreams. | `8083` |
| Identity Service | Issue agent keys and check them for the Data Plane. Installed by the suite. | `9200` |
| Metadata Redis | Store Gateway and Upstream records. | Customer-provided |
| Credential storage | Store Upstream credentials: encrypted Redis by default, or Vault or AWS Secrets Manager. | Customer-provided |
| Registered databases | Context Surface data, and the Gateway database for cached results and handles. | Customer-provided |

Use separately managed Redis deployments for metadata, credentials, and customer data. Use a separate Redis access control list (ACL) user for credentials.

### How the components work together

| Flow | Caller | Service | Backing store |
| --- | --- | --- | --- |
| Gateway administration | Platform admin | Control Plane | Metadata Redis and credential storage |
| Agent-key administration | Platform admin | Identity Service | Identity Service metadata Redis |
| Grant validation | Identity Service | Control Plane | Metadata Redis |
| Tool listing and calls | Agent | Data Plane | Metadata Redis, credential storage, and Upstreams |

1. Platform admins create Gateways and register Upstreams through the Control Plane, then mint agent keys through the Identity Service.
1. The Identity Service asks the Control Plane to confirm that a Gateway exists before it mints a key for it.
1. Agents call a Gateway's MCP endpoint on the Data Plane with an agent key or an identity provider token.
1. The Data Plane checks the key with the Identity Service, reads the Gateway's records, and calls the Upstream with the Upstream's credential.

### API surfaces

| API surface | Endpoint | Purpose |
| --- | --- | --- |
| Gateway MCP | `/iris/data/v1/context-gateway/gateways/{gatewayId}/mcp` | The Streamable HTTP MCP endpoint for one Gateway. |
| Protected resource metadata | `/.well-known/oauth-protected-resource/iris/data/v1/context-gateway/gateways/{gatewayId}/mcp` | Names the identity provider for MCP client sign-in. |
| Control Plane | `/iris/v1/context-gateway/gateways` | Administration of Gateways and Upstreams. |
| Health | `/health/liveness`, `/health/readiness` | Liveness and readiness on both planes. |
| Identity Service | `/v1/api-keys` | Administration of agent keys. |

## Get started

1. Review the [prerequisites](/content/operate/iris/context-gateway/self-managed/prerequisites.md).
2. Prepare the [configuration](/content/operate/iris/context-gateway/self-managed/configuration.md).
3. [Deploy the chart](/content/operate/iris/context-gateway/self-managed/deploy.md).
4. [Load administrative credentials](/content/operate/iris/context-gateway/self-managed/authentication.md).
5. [Create a Gateway and an agent key](/content/operate/iris/context-gateway/self-managed/api-examples.md).

## Manage the deployment

- [Manage Gateways and Upstreams](/content/develop/ai/context-engine/context-gateway/manage-gateways.md) and [Context Surfaces](/content/develop/ai/context-engine/context-gateway/manage-context-surfaces.md) through the Control Plane.
- [Rotate or revoke agent keys](/content/operate/iris/context-gateway/self-managed/api-examples.md#rotate-or-revoke-agent-keys).
- [Check health, rotate credentials, back up, and upgrade](/content/operate/iris/context-gateway/self-managed/operations.md).
- [Troubleshoot the deployment](/content/operate/iris/context-gateway/self-managed/reference.md#troubleshooting).
