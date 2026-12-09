---
Title: Configure a Cosmos DB lease
alwaysopen: false
categories:
- docs
- integrate
- rs
- rdi
description: Configure an Azure Cosmos DB lease for RDI disaster recovery.
group: di
hideListLinks: false
linkTitle: Cosmos DB lease
summary: Prepare a Cosmos DB account and configure the lease at both sites.
type: integration
weight: 30
---

Use an Azure Cosmos DB for NoSQL account to coordinate leader election between Redis Data
Integration (RDI) disaster recovery (DR) sites. This lease store requires RDI 2.4.0 or later.
All sites use the same account, database, container, and lease item identifier (ID).

Before you begin, [prepare both sites](/content/integrate/redis-data-integration/installation/disaster-recovery/_index.md#prepare-both-sites).
This guide configures Kubernetes installations with Helm. You need the Azure command-line
interface (CLI), `jq`, and an Azure identity that can create Cosmos DB resources and grant
access. Creating a service principal also requires Microsoft Entra permissions. The RDI
runtime identity needs separate data access permissions. Authenticate with `az login` and
select the intended subscription with `az account set --subscription "<subscription-id>"`.

## Prepare the account and container

Use a dedicated lease account with Strong consistency, one write region, and at least one
read region. Enable [per-partition automatic failover (PPAF)](https://learn.microsoft.com/en-us/azure/cosmos-db/how-to-configure-per-partition-automatic-failover)
so that the lease can recover write availability after a regional outage. PPAF requires
provisioned throughput and the Business Critical service tier. The example uses three Azure
public cloud regions. Choose regions that meet Azure's PPAF requirements and that your RDI
sites can reach.

1. Set the resource names and Azure region identifiers in your shell. The resource group
   must already exist, and the account name must be globally unique.

   ```bash
   RDI_LEASE_RESOURCE_GROUP="<resource-group>"
   RDI_LEASE_ACCOUNT="<lease-account>"
   RDI_LEASE_REGION_A="<write-region>"
   RDI_LEASE_REGION_B="<read-region-b>"
   RDI_LEASE_REGION_C="<read-region-c>"
   ```

1. Create the account:

   ```bash
   az cosmosdb create \
     --resource-group "$RDI_LEASE_RESOURCE_GROUP" \
     --name "$RDI_LEASE_ACCOUNT" \
     --kind GlobalDocumentDB \
     --default-consistency-level Strong \
     --locations regionName="$RDI_LEASE_REGION_A" failoverPriority=0 \
     --locations regionName="$RDI_LEASE_REGION_B" failoverPriority=1 \
     --locations regionName="$RDI_LEASE_REGION_C" failoverPriority=2
   ```

1. Check account readiness:

   ```bash
   az cosmosdb show \
     --resource-group "$RDI_LEASE_RESOURCE_GROUP" \
     --name "$RDI_LEASE_ACCOUNT" \
     --query '{state:provisioningState,consistency:consistencyPolicy.defaultConsistencyLevel,regions:locations[].{name:locationName,state:provisioningState}}' \
     --output json
   ```

   Wait for `Succeeded` for the account and every region. Confirm `Strong` consistency.

1. In the Azure portal, open the account and select **Settings > Features > Per-partition
   automatic failover**. Enable PPAF and wait until the update finishes. Confirm that the
   feature is enabled before starting RDI. See [Configure PPAF](https://learn.microsoft.com/en-us/azure/cosmos-db/how-to-configure-per-partition-automatic-failover).

1. Create the database:

   ```bash
   az cosmosdb sql database create \
     --resource-group "$RDI_LEASE_RESOURCE_GROUP" \
     --account-name "$RDI_LEASE_ACCOUNT" --name rdi
   ```

1. Create the container with a single `/id` partition key and no automatic item expiry:

   ```bash
   az cosmosdb sql container create \
     --resource-group "$RDI_LEASE_RESOURCE_GROUP" \
     --account-name "$RDI_LEASE_ACCOUNT" \
     --database-name rdi --name leases \
     --partition-key-path /id --throughput 400 --ttl -1
   ```

   RDI creates the lease item. Do not create it yourself or add a time to live (TTL) that
   deletes it. RDI manages lease expiry separately. See [Protect the lease](/content/integrate/redis-data-integration/installation/disaster-recovery/_index.md#protect-the-lease).

1. Get the account endpoint for your values files:

   ```bash
   az cosmosdb show \
     --resource-group "$RDI_LEASE_RESOURCE_GROUP" \
     --name "$RDI_LEASE_ACCOUNT" --query documentEndpoint --output tsv
   ```

## Grant RDI access

RDI needs to read account and container metadata, and create, read, replace, and delete
lease items. The **Cosmos DB Built-in Data Contributor** data plane role provides these
permissions. Grant it only on the dedicated lease account. This is separate from Azure
role-based access control (RBAC): an Azure Contributor role does not grant item access.
See [Cosmos DB data plane roles](https://learn.microsoft.com/en-us/azure/cosmos-db/nosql/reference-data-plane-security).

Choose one identity option for each RDI installation. If the sites use different
identities, grant access to each identity.

### Use a service principal file

1. Set a new credentials file path outside your repository, in an existing directory.
   The file must not already exist:

   ```bash
   RDI_LEASE_CREDENTIALS="<absolute-path>/rdi-lease-credentials.json"
   ```

1. Create the service principal and save its credentials with restrictive permissions:

   ```bash
   (umask 077
    set -o noclobber
    az ad sp create-for-rbac --name "<new-rdi-lease-application>" --output json \
      > "$RDI_LEASE_CREDENTIALS")
   ```

   The file must contain the `appId`, `password`, and `tenant` fields from this command's
   JavaScript Object Notation (JSON) output. Keep it private. Do not commit it or put its
   contents in a values file. The command refuses to overwrite an existing file.

   Do not rerun `create-for-rbac` for an application already in use. To replace credentials,
   use a distinct application name and a new file. Grant the new principal access and
   update both RDI installations. Verify lease access at both sites before retiring the
   old principal's credentials.

1. Find the service principal's object ID:

   ```bash
   RDI_LEASE_CLIENT_ID="$(jq -r '.appId' "$RDI_LEASE_CREDENTIALS")"
   RDI_LEASE_PRINCIPAL_ID="$(az ad sp show --id "$RDI_LEASE_CLIENT_ID" --query id --output tsv)"
   ```

1. Grant the Cosmos DB data plane role:

   ```bash
   az cosmosdb sql role assignment create \
     --resource-group "$RDI_LEASE_RESOURCE_GROUP" \
     --account-name "$RDI_LEASE_ACCOUNT" \
     --scope / \
     --role-definition-name "Cosmos DB Built-in Data Contributor" \
     --principal-id "$RDI_LEASE_PRINCIPAL_ID"
   ```

   This command uses the service principal's object ID, not its application client ID.
   Allow time for the assignment to propagate before starting RDI.

### Use AKS workload identity

On Azure Kubernetes Service (AKS), you can omit the credentials file and use
[Microsoft Entra Workload ID](https://learn.microsoft.com/en-us/azure/aks/workload-identity-deploy-cluster).
Enable workload identity on each cluster. Federate the managed identity with the cluster's
issuer and the subject `system:serviceaccount:rdi:rdi-operator`. If you use another RDI
namespace, change the subject to match it.

Get the federated managed identity's principal ID:

```bash
RDI_LEASE_PRINCIPAL_ID="$(az identity show \
  --resource-group "<managed-identity-resource-group>" \
  --name "<managed-identity-name>" --query principalId --output tsv)"
```

Grant that identity the Cosmos DB data plane role:

```bash
az cosmosdb sql role assignment create \
  --resource-group "$RDI_LEASE_RESOURCE_GROUP" \
  --account-name "$RDI_LEASE_ACCOUNT" \
  --scope / \
  --role-definition-name "Cosmos DB Built-in Data Contributor" \
  --principal-id "$RDI_LEASE_PRINCIPAL_ID"
```

Add the following to each site's Helm values, using that identity's client ID:

```yaml
operator:
  serviceAccount:
    annotations:
      azure.workload.identity/client-id: <managed-identity-client-id>
  labels:
    azure.workload.identity/use: "true"
```

Do not set `operator.leaderElection.cosmosLease.credentials` when using workload identity.
RDI uses the default Azure credential provider when no credentials file is supplied.

## Allow network access

Each RDI operator pod needs outbound Hypertext Transfer Protocol Secure (HTTPS) access on port 443 to
the Cosmos DB account endpoint, its regional endpoints, and `login.microsoftonline.com`
for Microsoft Entra authentication. Allow the RDI sites through the account's network
access rules, including name resolution and routing if you use private endpoints.

Keep `connectionMode: direct` for this DR setup. In addition to HTTPS, Direct mode needs
outbound Transmission Control Protocol (TCP) ports 10000 to 20000 for public or service
endpoints. Private endpoints can use the full TCP port range, 0 to 65535. See
[Cosmos DB connection modes](https://learn.microsoft.com/en-us/azure/cosmos-db/sdk-connection-modes).

## Configure both instances

Merge these settings into each site's existing values file. Keep the local RDI database
connection and other settings from
[Configure each site's values file](/content/integrate/redis-data-integration/installation/disaster-recovery/_index.md#configure-each-sites-values-file).
Use the endpoint returned by `az cosmosdb show`.

In `rdi-values-site-a.yaml`:

```yaml
operator:
  leaderElection:
    enabled: true
    instanceID: site-a
    leaseType: cosmos
    cosmosLease:
      endpoint: <cosmos-account-endpoint>
      databaseName: rdi
      containerName: leases
      itemID: rdi-lease
      preferredRegions:
        - <cosmos-region-near-site-a>
        - <cosmos-region-near-site-b>
        - <third-cosmos-region>
      connectionMode: direct
```

In `rdi-values-site-b.yaml`, use the same account, database, container, and `itemID`.
Set `instanceID: site-b` and put the Cosmos DB region closest to site B first in
`preferredRegions`. Use Azure
region display names, such as `North Europe`, rather than the identifiers used by the
account creation command, such as `northeurope`.

`itemID` defaults to `rdi-lease`. To share the container between independent DR setups,
give each setup its own `itemID`. Use the same ID at every site of one setup.

## Install and verify RDI

1. Install RDI at both sites, using the [downloaded RDI Helm chart](/content/integrate/redis-data-integration/installation/install-k8s.md#install-the-rdi-helm-chart):

   ```bash
   helm upgrade --install rdi "rdi-<tag>.tgz" \
     --kube-context "<site-a-kube-context>" --namespace rdi --create-namespace \
     --values rdi-values-site-a.yaml

   helm upgrade --install rdi "rdi-<tag>.tgz" \
     --kube-context "<site-b-kube-context>" --namespace rdi --create-namespace \
     --values rdi-values-site-b.yaml
   ```

   If you use a service principal file, add the following option to each command. Supply
   the file for that site's identity:

   ```text
   --set-file operator.leaderElection.cosmosLease.credentials="<credentials-file>"
   ```

   The chart adds a `cosmos-lease-sidecar` container to each operator pod. You do not install
   it separately.

1. Continue with [Deploy pipelines and secrets](/content/integrate/redis-data-integration/installation/disaster-recovery/_index.md#deploy-pipelines-and-secrets)
   to configure CLI contexts and check leadership. Confirm one leader and one follower.

1. Check both the operator and Cosmos DB container logs at each site:

   ```bash
   kubectl --context "<site-kube-context>" --namespace rdi      logs deployment/rdi-operator -c manager
   kubectl --context "<site-kube-context>" --namespace rdi      logs deployment/rdi-operator -c cosmos-lease-sidecar
   ```

   A running operator pod does not prove that the lease is accessible. An unreachable
   account or invalid permissions can leave RDI as a follower. A missing database or
   container, a partition key other than `/id`, or a multi-region account without Strong
   consistency causes the sidecar to exit. The operator stays a follower until you correct
   the configuration.

Test the complete setup using [Test a takeover](/content/integrate/redis-data-integration/installation/disaster-recovery/_index.md#test-a-takeover).
A Cosmos DB regional failover can interrupt lease writes while Azure redirects them. RDI
stops leading if it cannot extend its lease; takeover waits until the store is writable
and the lease can be acquired. Include this delay in your recovery tests. Do not delete the
lease item to force a takeover.
