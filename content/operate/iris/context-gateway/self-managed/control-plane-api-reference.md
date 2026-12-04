---
Title: Control Plane API Reference
linkTitle: Control Plane API Reference
layout: apireference
type: page
weight: 80
params:
  sourcefile: ./openapi-control-plane.json
  sortOperationsAlphabetically: false
  schemaDefinitionsTagName: Data models
  showPageContent: true
---

Use the Control Plane API to create and configure Gateways, manage Upstreams and Context Surfaces, and refresh tool catalogs. This page documents the self-managed administration endpoints.

[Download the OpenAPI contract]({{< relref "/operate/iris/context-gateway/self-managed/control-plane-api-reference/" >}}openapi-control-plane.json), follow the [administration examples](/content/operate/iris/context-gateway/self-managed/api-examples.md), or review [authentication and authorization](/content/operate/iris/context-gateway/self-managed/authentication.md).

The contract includes the `http` Upstream kind. The control plane refuses to create one unless `controlplane.config.upstreams.http.enabled` is `true`, and it's `false` by default.

Agent-key management belongs to the Identity Service. Agents call tools through each Gateway's Model Context Protocol (MCP) endpoint, described in the [MCP API Reference](/content/develop/ai/context-engine/context-gateway/api-reference.md).
