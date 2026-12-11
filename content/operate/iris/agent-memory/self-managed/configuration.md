---
Title: Configuration
alwaysopen: false
categories:
- docs
- operate
- iris
description: Configure the Redis Agent Memory Data Plane and Control Plane from redis-iris suite values, or bring your own configuration files.
linkTitle: Configuration
weight: 30
hideListLinks: true
aliases:
- /develop/ai/context-engine/agent-memory/self-managed/data-plane-configuration/
- /operate/iris/agent-memory/self-managed/data-plane-configuration/
---

The `redis-iris` chart renders Agent Memory's Data Plane and Control Plane configuration from the
values under `memory:` in `iris-values.yaml`. Credentials stay in existing Secrets. For a complete
example, see [Add the Agent Memory values](/content/operate/iris/agent-memory/self-managed/deploy.md#2-add-the-agent-memory-values).

To supply complete configuration files in your own Secrets instead, see
[Bring-your-own (BYO) configuration](#bring-your-own-byo-configuration).

## Where each setting goes

| Values | Configures |
| --- | --- |
| `memory.shared` | Settings common to the Data Plane and the Control Plane, such as `databases`. The chart merges them under `memory.memory` and `memory.controlplane.configData`. |
| `memory.memory` | The Data Plane and worker configuration file. |
| `memory.controlplane.configData` | The Control Plane configuration file. |
| `global.iris` | The tenant, license, Identity Service connection, and OIDC settings. The suite derives Memory's values from them. |
| Overlay Secret (`memory.secrets.secretName`, key `overlay.yaml`) | `metadata.urls`, `metadata.namespace`, `databases."1".urls`, `background_jobs.redis.urls`, and provider `api_key` values. The Data Plane, the workers, and the Control Plane all read it. |

## Data Plane settings

Data Plane settings go under `memory.memory`, or at the top level of a BYO Data Plane configuration file.

| Setting | Purpose |
| --- | --- |
| `metadata.urls` | Required. Metadata Redis, which holds store records. `metadata.namespace` sets the key namespace (default `iris:memory`). |
| `databases` | Required. Store Redis, as `databases."1".urls`. |
| `embedding.models.default_embedding_model`, `embedding.models.dimensions` | Required. The embedding model and its vector size. The Control Plane's `embedding.dimensions` must match. |
| `auth` | Data Plane authentication. Defaults to `agent_key`. |
| `ownership.enabled` | Restricts personal records to their authenticated owner while allowing shared records. Defaults to `false`. When enabled, personal access requires a matching authenticated user ID, such as an agent key with a delegated user token. With it off, authorize requests in your backend. See [Server-side ownership enforcement](/content/operate/iris/agent-memory/self-managed/authentication.md#server-side-ownership-enforcement) before enabling it. |
| `inference_providers` | Required when any `llm` block is set. Each entry holds a provider's `endpoint`. |
| `server` | Data Plane bind address and port. |
| `license.license_path` | Path where the license Secret is mounted. |
| `request_region` | Region used for background work routing. |
| `background_jobs.redis` | Job Redis connection used by background workers. |
| `background_jobs.idempotency` | Enable execution idempotency and extraction serialization for production workers. Requires `enabled: true` and `urls`; it can share Job Redis. |
| `embedders_connection_details` | Embedding provider endpoint and credentials. |
| `dataplane_client` | Worker callback client configuration. |
| `promote_session_memory` | Promotion strategy and LLM connection used by workers. |

An `llm` block names its provider with `llm.provider`, which must match an `inference_providers`
entry. The endpoint goes in `inference_providers.<name>.endpoint`, not in the `llm` block.

In the chart-rendered configuration, the suite writes the agent-key introspection settings for you,
pointing them at `iris-identity-service`: it owns `auth.agent_keys.introspection.base_url`,
`credential`, and `allow_insecure_transport`, and refuses hand-set values in either
`memory.memory.auth` or `memory.shared.auth`. Cache tuning under
`auth.agent_keys.introspection.cache` is still allowed. Set `memory.memory.auth.method: agent_key`
explicitly when combining agent keys with worker or other authentication methods.

For ownership enforcement, use `memory.memory.ownership.enabled` in Helm values or `ownership.enabled` in a BYO Data Plane configuration file. `MEM_OWNERSHIP_ENABLED` overrides the file setting. Enabling this option does not bind agent keys to users or rewrite existing owners.

For stores that inherit the deployment policy, `MEM_OWNERSHIP_ENABLED` overrides the deployment fallback. See [Server-side ownership enforcement](/content/operate/iris/agent-memory/self-managed/authentication.md#server-side-ownership-enforcement) for store and tenant precedence.

### Detect Store Redis cluster mode

When Store Redis connection pooling is enabled, `client_pool.database_mode` defaults to `auto`. Agent Memory uses `INFO cluster` when it opens a client for a store database. It uses a standalone client if the database refuses the command or omits the cluster status.

To choose the mode explicitly, set `client_pool.database_mode` to `cluster` or `standalone` under `memory.memory` in the suite values. For bring-your-own configuration, use the setting at the root of the Data Plane configuration file. If Agent Memory cannot connect or authenticate to the database during the check, store requests return HTTP `424`. Check database reachability, credentials, and TLS settings before retrying.

### Verify Redis Enterprise TLS

Starting with self-managed Redis Iris 1.0.1, you can add `tls_server_name` to a `rediss://` URL for Metadata Redis, Store Redis, or Job Redis. Use the database Service host in the URL and a name covered by its Transport Layer Security (TLS) certificate in the parameter:

```text
rediss://<database-service-host>:<port>?tls_server_name=<certificate-name>
```

Agent Memory connects to the Service host and verifies the certificate against `tls_server_name`. Configure the trusted certificate authority as described in [Prerequisites](/content/operate/iris/agent-memory/self-managed/prerequisites.md).

### Present a Redis client certificate

Requires self-managed Redis Iris 1.1 or later.

If your Redis database requires mutual TLS (mTLS), create a Kubernetes TLS Secret in the release namespace with the client certificate in `tls.crt` and its private key in `tls.key`. Set the Secret name in your suite values.

```yaml
global:
  tls:
    caCertSecret: iris-trusted-ca
memory:
  redisClientTLS:
    existingSecret: memory-redis-client
```

If the Redis server uses a private CA, include it in the `ca.crt` bundle in `global.tls.caCertSecret`. Keep the cluster CA in that bundle if you use [the in-cluster ServiceAccount issuer](/content/operate/iris/agent-memory/self-managed/deploy.md#prepare-worker-identity-for-your-platform). Remove any `memory.tls.caCertSecret` value that names a different Secret.

The Data Plane, Control Plane, and workers present the client certificate on their `rediss://` connections. For certificate-only login, configure a Redis Software [database user for certificate-based authentication](/content/operate/rs/security/certificates/certificate-based-authentication.md#certificate-based-authentication-for-databases) and omit the username and password from the URL. For example, use `rediss://redis.example.com:12000`. Put certificate-only store URLs under `databases`. The Agent Memory `secrets` credential store requires a password.

To use a different certificate for one connection, add its Secret to `memory.redisClientTLS.extraCertificates` with a `name` and `existingSecret`. Set `tls.cert_path` and `tls.key_path` in the connection's configuration to `/etc/redis-client-tls/<name>/tls.crt` and `/etc/redis-client-tls/<name>/tls.key`.

For [BYO configuration](#bring-your-own-byo-configuration), also set `redis_client_tls.cert_path` to `/etc/redis-client-tls/tls.crt` and `redis_client_tls.key_path` to `/etc/redis-client-tls/tls.key` in both configuration files. Leave the optional queue dashboard off when Job Redis requires a client certificate.

To renew a client certificate, update the Secret. After Kubernetes updates the mounted files, Agent Memory picks up the pair for new TLS handshakes without a restart. Existing connections continue until they close.

### Configure additional inference providers

Requires self-managed Redis Iris 1.1 or later.

| Provider | Supported roles | Configuration |
| --- | --- | --- |
| Cohere | Embeddings and language model generation | Use `cohere` for the embedding protocol and the Cohere OpenAI-compatible endpoint. Set the embedding dimension to match your model in the Data Plane and Control Plane. |
| Anthropic | Language model generation | Use `anthropic` with the Anthropic OpenAI-compatible endpoint. Configure a separate provider for embeddings. |
| Vertex AI | Embeddings and language model generation | Use `vertex-ai` for embeddings and the Vertex AI OpenAI-compatible endpoint for Gemini generation. Both use Google Cloud service account credentials. |

For example, merge this fragment under `memory.memory` to use Cohere embeddings and an Anthropic model for built-in session extraction. Store the real keys in the overlay Secret:

```yaml
embedding:
  provider: cohere
  models:
    default_embedding_model: embed-v5.0-pro
    dimensions: 2048
embedders_connection_details:
  cohere:
    protocol: cohere
    base_url: https://api.cohere.ai/compatibility/v1
    credentials:
      type: static
      api_key: <embedding-api-key>
inference_providers:
  anthropic:
    endpoint:
      base_url: https://api.anthropic.com/v1/
      auth_format: bearer
      generation_api: chat_completions
promote_session_memory:
  strategies:
    instruct:
      llm:
        provider: anthropic
        credentials:
          type: static
          api_key: <generation-api-key>
        models:
          default_chat_model: <anthropic-chat-model>
```

Set the Control Plane's `embedding.dimensions` to the same value when provisioning stores. Use this configuration on stores whose indexes match the chosen embedding model and dimensions. For structured generation, check the schema against the provider's supported keywords. Test extraction and structured Summary View output with your selected model before using them in production.

#### Configure Vertex AI embeddings

Merge this example under `memory.memory` in the suite values. Replace `<project-id>` with your Google Cloud project ID.

```yaml
embedding:
  provider: vertex-ai
  models:
    default_embedding_model: gemini-embedding-001
    dimensions: 768
embedders_connection_details:
  vertex-ai:
    protocol: vertex-ai
    base_url: https://us-central1-aiplatform.googleapis.com/v1/projects/<project-id>/locations/us-central1/publishers/google/models/gemini-embedding-001:predict
    embeddings_input_field: content
    credentials:
      type: gcp-service-account
```

Supply the Google Cloud service account key in the overlay Secret as `embedders_connection_details.vertex-ai.credentials.gcp.service_account_json`. Give the service account permission to call the prediction endpoint. Set the Control Plane's `embedding.dimensions` to match the Data Plane. Use a separate model for generation.

With `embeddings_input_field: content`, Vertex AI rejects text over the model's input limit. Shorten or split it before retrying. The `text` mode uses the behavior of your custom endpoint.

#### Configure Vertex AI Gemini generation

Merge this example under `memory.memory` in the suite values to use Gemini for built-in session extraction. Replace `<project-id>` with your Google Cloud project ID and `<gemini-model>` with a [Gemini model available at the global endpoint](https://docs.cloud.google.com/gemini-enterprise-agent-platform/resources/locations).

```yaml
inference_providers:
  vertex-gemini:
    protocol: openai
    endpoint:
      base_url: https://aiplatform.googleapis.com/v1/projects/<project-id>/locations/global/endpoints/openapi
      base_url_as_is: true
      generation_api: chat_completions
promote_session_memory:
  strategies:
    instruct:
      llm:
        provider: vertex-gemini
        credentials:
          type: gcp-service-account
        models:
          default_chat_model: google/<gemini-model>
```

Use the `google/` model prefix and keep `base_url_as_is: true` so Agent Memory uses the endpoint path as written. Put the service account key JSON in the overlay Secret under `promote_session_memory.strategies.instruct.llm.credentials.gcp.service_account_json`. Give that service account permission to call the endpoint.

To use the same endpoint for another generation role, select `vertex-gemini` in that role's `llm` block and supply its credentials in the overlay. Test the model with each role you configure. Namespace routing needs a model that can respond within its three-second deadline.

## Bring-your-own (BYO) configuration

With BYO configuration, you supply each complete configuration file in your own Secret, and the
chart injects nothing into it. Add the keys the chart would otherwise write:

- **Data Plane**: the `auth.agent_keys.introspection` block.
- **Control Plane**: `auth.internal_token.token_file: /etc/controlplane-onprem/internal/token`
  and `auth.admin_tenant_id` matching `global.iris.tenantId`.

The suite refuses BYO configuration Secrets when `global.iris.extraction.enabled` is `true`,
because the extraction trust settings land only in the configuration it renders.

With `config.existingSecret`, the chart does not inspect the supplied file. Rendering cannot
catch missing introspection settings or an invalid development profile in that file; startup
validation still applies. Connection Secrets must still be named in Helm values so they are mounted.

The Data Plane defaults to `agent_key` whenever no auth method is set. A BYO Data Plane configuration
without `auth` therefore needs the `auth.agent_keys.introspection` block. For development only,
`auth.method: none` requires exact `profile: dev`.
The `MEM_AUTH_METHOD` environment variable overrides the method.

### Data Plane configuration file

Create `memory-dataplane.config.yaml`:

```yaml
server:
  host: 0.0.0.0
  port: 9000

license:
  license_path: /etc/redis-agent-memory/license
default_extraction_strategy: instruct

request_region:
  default: eu1

background_jobs:
  idempotency:
    enabled: true
    urls:
      - redis://<job-redis-host>:6379
  redis:
    enabled: true
    queue_prefix: ram
    urls:
      - redis://<job-redis-host>:6379
    worker_regions:
      - eu1

metadata:
  urls:
    - redis://<metadata-redis-host>:6379
  namespace: iris:memory

databases:
  "1":
    urls:
      - redis://<store-redis-host>:6379

auth:
  method: agent_key
  agent_keys:
    introspection:
      base_url: http://iris-identity-service:9200
      allow_insecure_transport: true
      product: memory
      credential:
        token_file: /etc/identity-service/runtime/memory-dp/token
  worker_identity:
    enabled: true
    issuer: <service-account-issuer>
    jwks_uri: https://kubernetes.default.svc/openid/v1/jwks
    audience:
      - redis-agent-memory
    subjects:
      - subject: "system:serviceaccount:<namespace-name>:redis-agent-memory-worker"
        user_id: redis-agent-memory-worker
        roles:
          - operator
        resources:
          "mem-store:*":
            permissions:
              - write

embedding:
  provider: openai
  models:
    default_embedding_model: text-embedding-3-large
    dimensions: 3072

embedders_connection_details:
  openai:
    base_url: https://api.openai.com
    credentials:
      type: static
      api_key: "<embedding-api-key>"

inference_providers:
  openai:
    endpoint:
      base_url: https://api.openai.com/v1
      timeout: 30s
      auth_format: bearer

dataplane_client:
  base_url: http://redis-agent-memory:9000
  auth:
    disabled: false
    type: service_account_token
    token_file: /var/run/secrets/redis-agent-memory-worker/token

promote_session_memory:
  strategies:
    instruct:
      llm:
        provider: openai
        credentials:
          type: static
          api_key: "<promotion-llm-api-key>"
        models:
          default_chat_model: gpt-4o
```

The `auth.worker_identity` and `dataplane_client.auth` settings let workers call the Data Plane
under agent-key authentication. They need the platform setup in [worker identity](/content/operate/iris/agent-memory/self-managed/deploy.md#prepare-worker-identity-for-your-platform).

Create the Data Plane config Secret with the key `memory-dataplane.config.yaml`:

```bash
kubectl -n <namespace-name> create secret generic ram-config \
  --from-file=memory-dataplane.config.yaml=./memory-dataplane.config.yaml
```

### Control Plane configuration file

Create `controlplane-onprem.config.yaml`:

```yaml
profile: prod

auth:
  type: admin-token
  admin_token:
    token_file: /etc/controlplane-onprem/admin/token
  internal_token:
    token_file: /etc/controlplane-onprem/internal/token
  admin_tenant_id: default

license:
  license_path: /etc/redis-agent-memory/license

metadata:
  urls:
    - redis://<metadata-redis-host>:6379
  namespace: iris:memory

databases:
  "1":
    urls:
      - redis://<store-redis-host>:6379

embedding:
  dimensions: 3072
```

The Control Plane only needs `embedding.dimensions`, to create each store's vector index. Configure
the embedding provider, model, and credentials in the Data Plane configuration.

Create the Control Plane config Secret:

```bash
kubectl -n <namespace-name> create secret generic ram-controlplane-config \
  --from-file=controlplane-onprem.config.yaml=./controlplane-onprem.config.yaml
```

### Helm values

In `iris-values.yaml`, replace `memory.shared`, `memory.memory`, and
`memory.controlplane.configData` with the two Secrets, and turn off rendering. The chart fails at
install time if both `config.existingSecret` and `config.render` are set.

```yaml
memory:
  config:
    render: false
    existingSecret: ram-config
  controlplane:
    config:
      render: false
      existingSecret: ram-controlplane-config
```

## Optional Agent Playbooks extraction

Set `global.iris.extraction.enabled: true`. The suite configures Memory's Data Plane to trust the
Agent Playbooks extraction worker for reads, and its Control Plane to trust the Agent Playbooks
control plane as a viewer. A differing value under `memory:` fails the render. Both Memory planes
must reach the issuer's JWKS and trust its CA; see
[worker identity](/content/operate/iris/agent-memory/self-managed/deploy.md#prepare-worker-identity-for-your-platform).
For the Agent Playbooks side, see [Extraction](/content/operate/iris/agent-playbook/self-managed/extraction.md).

## Configure document ingestion {#enable-document-ingestion}

Document ingestion is enabled in self-managed deployments. Configure the server and worker together through chart-rendered values. This example sets explicit processing limits:

```yaml
memory:
  memory:
    document_ingestion:
      enabled: true
      max_decoded_bytes: 1048576
      max_input_tokens: 8000
      max_chunks: 32
      max_output_records: 100
      max_queued_bytes_per_store: 10485760
      max_retries: 3
      max_execution_seconds: 900
      source_retention_seconds: 86400
      checkpoint_retention_seconds: 86400
    background_jobs:
      redis:
        enabled: true
        jobs:
          document-ingestion:
            concurrency: 1
            timeout: 15m
            max_retry: 3
    promote_session_memory:
      strategies:
        custom:
          llm:
            provider: openai
            models:
              default_chat_model: <chat-model-name>
            credentials:
              type: static
              api_key: <model-api-key>
```

Use a model supported by your configured `inference_providers.openai` connection. Supply the credential through the existing overlay Secret. The custom extraction model is required even if built-in session extraction already has a model.

For a bring-your-own configuration, place these fields at the file root instead of under `memory.memory`. Keep the worker's queue retries and timeout consistent with the ingestion limits. All numeric ingestion limits must be positive. Byte, estimated token, and chunk limits apply together.

Roll out both the server and worker. Confirm store health, then [create an extractor and submit a document](/content/develop/ai/context-engine/agent-memory/memory-etl.md). Setting `enabled: false` rejects new ingestions; it does not undo memories already written.

### Connect the console to the Data Plane

Requires self-managed Redis Iris 1.1 or later.

Keep the console's `memory-dp` route enabled and point it at the Agent Memory Data Plane service. Sign in with the operator credential configured for the console. In admin token mode, use the Agent Memory Control Plane admin token configured for the same release.

Open **Agent Memory** in the Iris console and select a store. The store page includes these tabs when the Data Plane route is enabled.

- In **Memory Inspector**, select **Sessions** or **Long-term memories**. Enter any filters, select **Browse**, and select a result to inspect it.
- In **API explorer**, choose an API operation, fill in its request fields, and send the request against the selected store.
- In **MemoryETL**, open **Document Extractors** and select **New extractor**. The extractor needs an existing custom memory type. After you save the extractor, open **Documents**, select **Upload document**, and select the extractor and file. Open the job to check its status and inspect its output. See [MemoryETL tab](/content/operate/iris/agent-memory/view-service.md#memoryetl-tab) for the shared form fields.

If the console reports `Document ingestion is not enabled`, enable document ingestion on the server and worker using the settings in this section. Then verify that the store has an enabled extractor and that the worker can reach the configured model provider.

## Combine queued automatic summarization requests

Requires self-managed Redis Iris 1.1 or later.

When built-in extraction is off, enable `background_jobs.redis.coalesce_session_summaries` to combine queued automatic summarization requests for the same session. Updates during a run can queue one follow-up. The setting defaults to `false`.

Set it under `memory.memory` in the suite values or at the root of the Data Plane configuration. Upgrade the workers before enabling it on the servers that submit jobs. Before rolling back the workers, turn it off on those servers and wait for queued summarization jobs to finish.

If you supply separate Data Plane and worker configuration, enable `session_summarisation.enabled` and keep `default_summarisation_config` aligned on both. Workers use those settings to queue follow-up summarization as new events arrive.

## Enable custom memory schema updates

After upgrading the Control Plane, Data Plane, and workers to versions that support schema updates, set `memory.controlplane.configData.memory_type_schema_updates` to `true`. With a bring-your-own Control Plane configuration, set `memory_type_schema_updates` at its root. This also enables required fields for custom session extraction. After enabling the setting, use compatible versions for all three components so Control Plane edits preserve saved field settings.

See [Change a custom memory type's fields](/content/develop/ai/context-engine/agent-memory/long-term-memory.md#change-a-custom-memory-types-fields) for the capability check and update procedure.

## Enable semantic screening on direct writes

Set `direct_write_exclusions.enabled` to `true` under `memory.memory` in the suite values or at the root of the Data Plane configuration file. The setting defaults to `false`. Configure a classification model for each store that uses its own model and has an active semantic exclusion prompt. A store that uses deployment-managed models uses the deployment's classification model.

If Agent Memory can't get a verdict, it stops the affected write. See [Semantic screening on direct writes](/content/develop/ai/context-engine/agent-memory/long-term-memory.md#semantic-screening-on-direct-writes) for retry behavior.

## Configure searchable session recaps

Set `session_summary_view.enabled: true` under `memory.memory` in the suite values, or at the root of both the server and worker configuration files. Configure a chat model for `session_summary_view.llm` on the worker. Then enable `longTermMemory.sessionSummaryEnabled` for each intended store. See [Store searchable session recaps](/content/develop/ai/context-engine/agent-memory/sessions/_index.md#store-searchable-session-recaps).

## Configure Summary Views {#enable-summary-views}

Summary Views are enabled in self-managed deployments. Configure the server and worker with the same ownership setting, model provider, and explicit bounds. For chart-rendered configuration, merge these example values under `memory.memory`:

```yaml
memory:
  memory:
    summary_views:
      enabled: true
      llm:
        provider: openai
        models:
          default_chat_model: <chat-model-name>
        credentials:
          type: static
          api_key: <model-api-key>
      page_size: 10
      max_definitions: 100
      max_partitions: 100
      max_concurrent_refreshes: 2
      max_concurrent_refreshes_per_store: 1
      max_input_tokens: 8000
      max_source_records: 100
      max_source_tokens: 100000
      default_debounce: 1s
      min_debounce: 1s
      max_debounce: 1m
      default_reconcile_interval: 1h
      min_reconcile_interval: 1s
      max_reconcile_interval: 24h
      schedule_repair_interval: 1m
      cleanup_batch_size: 100
      cleanup_timeout: 5s
      generation:
        max_output_tokens: 2000
        timeout: 30s
```

Use the deployment's configured model-provider connection and supply its credential through the overlay Secret. The selected provider must support the required text or structured generation; the OpenAI connection uses `chat_completions` for structured output. These numbers are examples. Required bounds have no defaults when Summary Views are enabled; set them explicitly and validate them under your expected load.

| Bounds | How to choose them |
|:-------|:-------------------|
| `max_input_tokens`, `generation.max_output_tokens` | Leave room for the prompt and output within the selected model’s context limit. |
| `max_source_records`, `max_source_tokens`, `max_partitions`, `max_definitions` | Bound the amount of data each store can summarize and retain. Test representative source sizes and grouping values. |
| `max_concurrent_refreshes`, `max_concurrent_refreshes_per_store` | Budget model-provider requests and Redis load. Both caps apply per worker replica; multiply by the replica count when sizing capacity. |
| Debounce and reconciliation intervals | Balance result freshness against repeated generation cost. |
| `generation.timeout`, `cleanup_timeout` | Allow measured generation and cleanup time while bounding stalled work. |
| `page_size`, `cleanup_batch_size`, `schedule_repair_interval` | Test scan and cleanup throughput against Redis capacity. |

With a bring-your-own file, place `summary_views` at the file root. Keep the Redis job backend, authenticated worker callbacks, and scheduling worker enabled. Roll out server and worker together, then [create and refresh a view](/content/develop/ai/context-engine/agent-memory/summary-views.md). A private view needs an authenticated user; an ordinary agent key alone does not supply one.

Each view retains its source-access policy. Replace existing definitions when changing ownership enforcement rather than expecting a flag change to rewrite them.

## Enable ingestion webhooks

Start with the [self-managed deployment](/content/operate/iris/agent-memory/self-managed/deploy.md). These are process settings; a client cannot enable them through a request header.

An operator must configure both Data Plane servers and workers:

1. Enable `memory.memory.webhooks.enabled` in chart-rendered configuration, or `webhooks.enabled` at the root of a bring-your-own file.
1. Enable the Redis job backend and [authenticated worker callbacks](/content/operate/iris/agent-memory/self-managed/authentication.md#worker-callbacks).
1. Configure the same signing-secret backend and prefix in the Control Plane, Data Plane, and worker. Supported backends are Vault and AWS Secrets Manager. The Control Plane writes keys; Data Plane processes read them.
1. Serve the receiver over HTTPS with a certificate trusted by the Data Plane.
1. For a private receiver address, allow its range in `memory.memory.webhooks.private_cidrs` on both servers and workers.

For example, allow one private receiver address in Helm values:

```yaml
memory:
  memory:
    webhooks:
      enabled: true
      private_cidrs:
        - <receiver-private-ip>/32
```

Delivery checks all resolved addresses at connection time. Redirects and environment HTTP proxies are not used. An allowlist cannot permit loopback, link-local, metadata-service, multicast, or other protected addresses. A localhost URL is not a production callback endpoint.

For Vault, use matching application configuration in the Data Plane and Control Plane:

```yaml
secrets:
  provider: vault
vault:
  address: https://<vault-host>:8200
  mount: secret
  base_path: agent-memory
```

In chart-rendered values, put this under `memory.memory` and `memory.controlplane.configData`, respectively. Supply `vault.token` through a mounted configuration Secret. The Control Plane needs permission to write and delete signing-key versions; servers and workers need read permission. Keep real Vault tokens and callback keys out of source control.

Before enabling output hooks on an existing deployment, upgrade workers first, then servers, and drain jobs queued by the older release. Keep hooks disabled until both sides support them. Setting the deployment flag to false stops delivery and fails selected work closed; it does not approve pending operations.

For Active-Active backing databases, route every server and worker for a store through the same authoritative writer connection. Do not mix member addresses or use region-dependent aliases for that connection. Before changing writers, drain old writers, wait for replication, and restart the processes to clear old connections. A store with hook history fails closed if its persisted writer connection is missing or invalid; regional queue ownership does not make independent writers safe.

Then [configure a store policy](/content/operate/iris/agent-memory/self-managed/api-examples.md#configure-a-webhook-policy) and deploy a [callback receiver](/content/develop/ai/context-engine/agent-memory/ingestion-webhooks.md#verify-callbacks-and-return-decisions).

## Configure namespace routing {#enable-namespace-routing}

Namespace routing is enabled in self-managed deployments. Keep these switches consistent on the server and worker. For chart-rendered configuration, use:

```yaml
memory:
  memory:
    namespace_features:
      api: true
      routing:
        policy_api: true
        automatic: true
        admission: true
        strategies: [matcher_spec]
```

For a bring-your-own file, put `namespace_features` at the file root. This example enables the `matcher_spec` strategy used by the regex policy in the routing guide.

After rollout, use the read-policy request in [Configure a policy](/content/develop/ai/context-engine/agent-memory/namespaces/namespace-routing.md#configure-a-policy). A successful response confirms that the policy API is available. Read the returned `policy.enabled` value; saving a policy with `enabled: true` enables it for that store. API availability alone does not prove that automatic routing or admission is enabled, so check the process settings as well.
