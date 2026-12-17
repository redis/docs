---
Title: Multiple RDI installations in one Kubernetes cluster
alwaysopen: false
categories:
- docs
- integrate
- rs
- rdi
description: Learn how to run several RDI installations in one Kubernetes cluster
group: di
hideListLinks: false
linkTitle: Multiple installations on K8s
summary: Redis Data Integration keeps Redis in sync with the primary database in near
  real time.
type: integration
weight: 25
---

To isolate teams that share a Kubernetes cluster from each other, give each team its own RDI
installation. First, the cluster administrator installs the RDI custom resource definitions
(CRDs) once per cluster with the `rdi-crds` Helm chart. All installations in the cluster share
them. Then install RDI once per team namespace.

Each installation has its own RDI database, API, and credentials, so a team can manage only the
pipelines of its own installation. You can cap and monitor the resources of each team per
namespace, and upgrade each installation on its own schedule.

This guide applies to RDI 2.4.0 and later. Its examples use the team namespace `team-a`.

## Before you begin

- To install and upgrade the `rdi-crds` chart, you need the permissions of a cluster
  administrator, because the chart creates cluster-scoped resources.
- To move the CRDs of an existing installation to the `rdi-crds` chart, you need Helm 3.17 or
  later.
- Each installation has the same requirements as a single installation. See
  [Install on Kubernetes](/content/integrate/redis-data-integration/installation/install-k8s.md).
- Create a namespace for each team.
- Create an RDI database for each of these namespaces. Installations must never share an RDI
  database.

## Install the `rdi-crds` chart

You install the `rdi-crds` chart once per cluster. How you install it depends on whether the
cluster already has an RDI installation. Follow only one of these sections:

- [In a cluster without RDI](#in-a-cluster-without-rdi)
- [In a cluster with an existing RDI installation](#in-a-cluster-with-an-existing-rdi-installation)

In both cases, download the chart first. The chart has the version of the RDI release it belongs
to. Use the latest RDI version, because its CRDs also work with installations of older RDI
versions. See [Supported version combinations](#supported-version-combinations).

```bash
export RDI_VERSION={{< rdi-version >}}
wget https://redis-enterprise-software-downloads.s3.amazonaws.com/redis-di/rdi-crds-$RDI_VERSION.tgz
```

Install the chart in a namespace of its own, such as `rdi-crds`, and not in a team namespace.
Deleting a team namespace then doesn't remove the release of the chart.

The chart creates:

- The RDI CRDs, which all installations in the cluster share.
- The `rdi-crd-reader` ClusterRole and ClusterRoleBinding, which let every service account in
  the cluster read the RDI CRDs. The operator of each installation needs this access to check
  the version of the CRDs when it starts. It gives no access to the pipelines of any
  installation.

Uninstalling the chart keeps these resources in the cluster. See [Uninstall](#uninstall).

> [!WARNING]
> Deleting the RDI CRDs deletes the pipelines of all installations in the cluster. Do not delete
> them while any installation is in use.

### In a cluster without RDI

Install the chart before the first installation:

```bash
helm install rdi-crds rdi-crds-$RDI_VERSION.tgz -n rdi-crds --create-namespace
```

### In a cluster with an existing RDI installation

An installation that you installed with the default settings creates the CRDs itself. Before
other installations can share the cluster with it, move its CRDs to the `rdi-crds` chart in
three separate steps. The pipelines keep running during these steps.

> [!WARNING]
> Do not combine the first two steps. A single upgrade that sets `operator.crd.keep` to `true`
> and `operator.crd.enabled` to `false` deletes the CRDs, and with them the pipelines of every
> installation in the cluster.

1.  Add the following to the `rdi-values.yaml` file of the existing installation:

    ```yaml
    operator:
      crd:
        keep: true
    ```

    Then, upgrade the installation with the chart of its current RDI version, and check that
    every RDI CRD has the annotation `helm.sh/resource-policy: keep`:

    ```bash
    helm upgrade rdi rdi-<current-version>.tgz -f rdi-values.yaml -n team-a --wait
    kubectl get crd pipelines.rdi.redis.com pipelinereleases.rdi.redis.com replications.rdi.redis.com componentmanifests.rdi.redis.com -o custom-columns='NAME:.metadata.name,POLICY:.metadata.annotations.helm\.sh/resource-policy'
    ```

    The `POLICY` column must show `keep` for every CRD before you continue.

1.  Add `operator.crd.enabled: false` to the values:

    ```yaml
    operator:
      crd:
        keep: true
        enabled: false
    ```

    Then, upgrade the installation again with the same chart. The CRDs stay in the cluster.

    ```bash
    helm upgrade rdi rdi-<current-version>.tgz -f rdi-values.yaml -n team-a --wait
    ```

1.  Install the `rdi-crds` chart with the `--take-ownership` flag, in a version that is not older
    than any installation in the cluster:

    ```bash
    helm install rdi-crds rdi-crds-$RDI_VERSION.tgz -n rdi-crds --create-namespace --take-ownership
    ```

    If the installation sets custom labels or annotations on its CRDs, in `global.labels`,
    `global.annotations`, `operator.crd.labels`, or `operator.crd.annotations`, install the
    chart with the same labels and annotations, as described in
    [Custom labels and annotations](#custom-labels-and-annotations).

### Custom labels and annotations

To add labels and annotations to the resources of the chart, set them in a values file:

- `global.labels` and `global.annotations` apply to the CRDs, the ClusterRole, and the
  ClusterRoleBinding.
- `crd.labels` and `crd.annotations` apply to the CRDs only, and take precedence over a global
  label or annotation with the same name.

Pass the file with the `-f` flag when you install and when you upgrade the chart:

```bash
helm install rdi-crds rdi-crds-$RDI_VERSION.tgz -f rdi-crds-values.yaml -n rdi-crds --create-namespace
```

## Install RDI in each team namespace

Install each installation in its team namespace as described in
[Install on Kubernetes](/content/integrate/redis-data-integration/installation/install-k8s.md),
and add the following to its `rdi-values.yaml` file, so that it uses the CRDs of the `rdi-crds`
chart:

```yaml
operator:
  crd:
    enabled: false
```

With this setting, an installation creates resources only in its own namespace.

Add the `--wait` flag to the command, so that Helm reports an operator that doesn't start, as
described in [CRD version check](#crd-version-check):

```bash
helm upgrade --install rdi rdi-$RDI_VERSION.tgz -f rdi-values.yaml -n team-a --wait
```

### Settings that must differ

Installations in the same cluster need separate values for the following settings:

- **RDI database**: Each installation needs its own RDI database, set in its `connection`
  values.
- **API signing key**: Give each installation its own `api.jwtKey` value. RDI signs the login
  tokens of the API with this key, so an installation accepts a token from another installation
  that has the same key, even if their RDI databases and passwords differ. See
  [The `values.yaml` file](/content/integrate/redis-data-integration/installation/install-k8s.md#the-valuesyaml-file)
  for how to generate a key.
- **Ingress hosts**: If the installations use the same ingress controller or load balancer,
  give each installation its own host for every ingress that it enables. The top-level
  `ingress.hosts` sets the host of the API ingress only. The other ingresses each have their own
  `hosts` setting: the operator metrics ingress in `operator.ingress`, and the pipeline
  ingresses under `operator.dataPlane`, in `collector.ingress`, `flinkCollector.ingress`,
  `flinkProcessor.ingress`, `metricsExporter.ingress`, and `riotxCollector.riotx.ingress`. For
  example, with the API ingress and the Debezium collector metrics ingress enabled:

  ```yaml
  ingress:
    enabled: true
    hosts:
      - team-a.rdi.example.com
  operator:
    dataPlane:
      collector:
        ingress:
          enabled: true
          hosts:
            - team-a.rdi.example.com
  ```

  Alternatively, use a separate ingress class or load balancer for each installation.
- **Leader election lease**: If several installations use leases in the same DynamoDB table,
  Google Cloud Storage (GCS) bucket, or Cosmos DB container, follow
  [Share a lease store between DR setups](/content/integrate/redis-data-integration/installation/disaster-recovery/_index.md#share-a-lease-store-between-dr-setups).

### Settings to keep at their default

Keep `reloader.reloader.watchGlobally` at its default value, `false`, in every installation.
With `true`, the installation creates resources outside the namespace with fixed names, which
collide between installations.

## Give teams access

Each team logs in to the API of its own installation, for example with
[`redis-di`](/content/integrate/redis-data-integration/reference/cli/_index.md) or
[Redis Insight](/content/develop/tools/insight/rdi-connector.md), using the credentials of the
RDI database of that installation. These credentials give no access to the pipelines of other
installations.

To give a team read access to the pods and logs of its namespace with `kubectl`, bind the
default `view` ClusterRole to the team in its namespace, for example:

```yaml
apiVersion: rbac.authorization.k8s.io/v1
kind: RoleBinding
metadata:
  name: team-a-view
  namespace: team-a
subjects:
  - kind: Group
    name: team-a
    apiGroup: rbac.authorization.k8s.io
roleRef:
  kind: ClusterRole
  name: view
  apiGroup: rbac.authorization.k8s.io
```

## Limit resource usage

To limit the CPU and memory of a team, use a ResourceQuota in its namespace.

1.  Choose a quota size that covers the requests and limits of all RDI pods in the namespace.
    See [Default requests and limits](#default-requests-and-limits). Leave room for the
    additional pod that Kubernetes starts during an update of the operator, the API, Reloader,
    the Collector API, or the metrics exporter.

1.  Create a ResourceQuota in the team namespace that limits the CPU requests, the memory
    requests, and the memory limits, for example:

    ```yaml
    apiVersion: v1
    kind: ResourceQuota
    metadata:
      name: rdi-quota
      namespace: team-a
    spec:
      hard:
        requests.cpu: "16"
        requests.memory: 64Gi
        limits.memory: 128Gi
    ```

    Every container of RDI 2.4.0 and later sets CPU and memory requests and a memory limit, so
    the namespace of such an installation needs no LimitRange.

Leave `limits.cpu` out of the quota. RDI sets no CPU limits, so that its components can use
the idle CPU of their node. Kubernetes rejects pods without a CPU limit in a namespace whose
quota sets `limits.cpu`.

When a limit is reached:

- Kubernetes restarts a container that reaches its memory limit, with the reason `OOMKilled` in
  its status.
- Kubernetes doesn't create a pod that would exceed the quota. Its ReplicaSet records a
  `FailedCreate` event, which you can list with `kubectl get events -n <namespace>`.

### Default requests and limits

| Component | Number of pods | CPU request | Memory request | Memory limit |
| :-- | :-- | :-- | :-- | :-- |
| Operator | One per installation | 50m | 128Mi | 512Mi |
| API | One per installation | 50m | 128Mi | 512Mi |
| Reloader | One per installation | 50m | 64Mi | 256Mi |
| Collector API | One per pipeline | 50m | 256Mi | 1024Mi |
| Debezium collector | One per Debezium source | 1 | 1024Mi | 4096Mi |
| Flink collector JobManager | One per Spanner source | 100m | 1024Mi | 1024Mi |
| Flink collector TaskManager | One per Spanner source | 1 | 2048Mi | 2048Mi |
| RIOT-X collector | One per Snowflake source | 1 | 2048Mi | 2048Mi |
| Classic processor | One per pipeline with the classic processor | 1 | 512Mi | 3072Mi |
| Metrics exporter | One per pipeline with the classic processor | 50m | 128Mi | 512Mi |
| Flink processor JobManager | One per pipeline with the Flink processor | 100m | 1024Mi | 1024Mi |
| Flink processor TaskManager | One per TaskManager replica | 1 | 2048Mi | 2048Mi |

If the metrics aggregator is enabled, it adds a CPU request of 50m, a memory request of 128Mi,
and a memory limit of 256Mi to each Flink JobManager. With a leader election lease in Cosmos DB,
the lease sidecar adds a CPU request of 50m, a memory request of 192Mi, and a memory limit of
256Mi to the operator.

You set the resources of the Debezium collector, the memory of the Flink JobManagers and
TaskManagers, and the number of Flink processor TaskManagers per pipeline, in the `advanced`
sections of the
[pipeline configuration](/content/integrate/redis-data-integration/data-pipelines/pipeline-config.md).
You set the resources of the other components per installation, in `rdi-values.yaml`. A quota
applies to a whole namespace, so a pipeline that needs a limit of its own needs an installation
of its own.

## Monitor and attribute resource usage

All pods of a team run in its namespace, so standard Kubernetes tooling, such as
metrics-server, kube-state-metrics, and Prometheus, reports the resource usage of each team per
namespace. For example, these Prometheus queries return the CPU and memory usage of each
namespace:

```promql
sum by (namespace) (rate(container_cpu_usage_seconds_total{container!=""}[5m]))
sum by (namespace) (container_memory_working_set_bytes{container!=""})
```

All pods of a pipeline have the labels `app.kubernetes.io/name: pipeline` and
`app.kubernetes.io/instance: <pipeline-name>`. The other pods, of the operator, the API, and
Reloader, are the overhead of the installation. To break down the usage per pipeline, export
these pod labels, for example with this kube-state-metrics flag:

```bash
--metric-labels-allowlist=pods=[app.kubernetes.io/name,app.kubernetes.io/instance]
```

This query then returns the CPU usage of each pipeline:

```promql
sum by (namespace, label_app_kubernetes_io_instance) (
  rate(container_cpu_usage_seconds_total{container!=""}[5m])
  * on (namespace, pod) group_left (label_app_kubernetes_io_instance)
  kube_pod_labels{label_app_kubernetes_io_name="pipeline"}
)
```

## Restrict network traffic

To isolate teams at the network level, add NetworkPolicy resources to each team namespace. These
should allow:

- All traffic between the pods of the namespace.
- The traffic into and out of the namespace that the following table lists.

You can then deny all other traffic from and to other namespaces.

> [!WARNING]
> The Collector API and the REST API of the Flink JobManagers don't authenticate requests. Do
> not allow traffic to them from outside the namespace. The `flinkCollector.ingress` and
> `flinkProcessor.ingress` ingresses expose this REST API. To scrape the Flink metrics with
> Prometheus in the same cluster, enable the JobManager and TaskManager `ServiceMonitor`
> resources instead, which need no ingress. See
> [Helm installation](/content/integrate/redis-data-integration/observability.md#helm-installation).

| Components | Pod selector | Direction | Port | Notes |
| :-- | :-- | :-- | :-- | :-- |
| API | `app: rdi-api` | Ingress from the ingress controller | 8081 | The port of the API container. The API Service listens on port 8080. |
| Operator | `app: rdi-operator` | Ingress from Prometheus | 8080 | Only if Prometheus scrapes the operator metrics. |
| Pipeline components | `app.kubernetes.io/name: pipeline` | Ingress from Prometheus | 19000, 9121, 9249 | Only if Prometheus scrapes the pipeline metrics. The Debezium and RIOT-X collectors use port 19000, the metrics exporter of a pipeline with the classic processor uses port 9121, and the Flink JobManagers and TaskManagers use port 9249. With the metrics aggregator, the Flink JobManagers also use port 9250. |
| API, operator, Reloader | `app: rdi-api`, `app: rdi-operator`, `app.kubernetes.io/name: reloader` | Egress to the Kubernetes API server | 443 | The port of the Kubernetes API server in the cluster, if different. |
| API, operator, pipeline components | `app: rdi-api`, `app: rdi-operator`, `app.kubernetes.io/name: pipeline` | Egress to the RDI database | The RDI database port | |
| Pipeline components | `app.kubernetes.io/name: pipeline` | Egress to the source databases | The source database ports | Google Cloud Spanner and Snowflake use port 443. |
| Pipeline components | `app.kubernetes.io/name: pipeline` | Egress to the target databases | The target database ports | |
| Operator | `app: rdi-operator` | Egress to DynamoDB, GCS, or Cosmos DB | 443 | Only with leader election using a DynamoDB, GCS, or Cosmos DB lease. For Cosmos DB Direct mode, also allow the ports in [Allow network access](/content/integrate/redis-data-integration/installation/disaster-recovery/cosmos.md#allow-network-access), including the private endpoint port range when using Private Link. |
| All components | All pods of the namespace | Egress to the cluster DNS | 53, UDP and TCP | |

The rows for the pipeline components select all pods of the pipelines with one label, so the
policies also apply to pipelines that a team creates later.

The operator can authenticate to its lease store, and the Flink collector to Google Cloud
Spanner, with a workload identity. These pods then also need egress to the token endpoint or
metadata server of the cloud provider. See the documentation of the cloud provider for the
addresses and ports:

- **IAM roles for service accounts on Amazon Elastic Kubernetes Service (EKS)**: The
  [AWS Security Token Service (STS) endpoint](https://docs.aws.amazon.com/eks/latest/userguide/configure-sts-endpoint.html).
- **EKS Pod Identity**: The
  [EKS Pod Identity Agent](https://docs.aws.amazon.com/eks/latest/userguide/pod-identities.html).
- **Workload Identity Federation for Google Kubernetes Engine (GKE)**: The
  [GKE metadata server](https://docs.cloud.google.com/kubernetes-engine/docs/how-to/network-policy).
- **Microsoft Entra Workload ID on Azure Kubernetes Service (AKS)**: The
  [Microsoft Entra authentication endpoint](https://learn.microsoft.com/en-us/azure/aks/outbound-rules-control-egress).

## Upgrade

The `rdi-crds` chart must not be older than the newest installation in the cluster, as
described in [Supported version combinations](#supported-version-combinations). Apart from
that, you can upgrade each installation on its own schedule.

1.  If the `rdi-crds` chart is older than the new RDI version, upgrade it first. If you
    installed the chart with a values file, pass it again with the `-f` flag.

    ```bash
    helm upgrade rdi-crds rdi-crds-$RDI_VERSION.tgz -f rdi-crds-values.yaml -n rdi-crds
    ```

1.  Upgrade the installation as described in
    [Upgrading a Kubernetes installation](/content/integrate/redis-data-integration/installation/upgrade.md#upgrading-a-kubernetes-installation),
    and add the `--wait` flag, so that Helm reports an operator that doesn't start:

    ```bash
    helm upgrade rdi rdi-$RDI_VERSION.tgz -f rdi-values.yaml -n team-a --wait
    ```

### CRD version check

When the operator starts, it checks that every RDI CRD exists and that the version of the CRDs
is not older than its own. The check ignores patch versions. If the check fails, the operator
doesn't start, and with the `--wait` flag, Helm reports that the installation or upgrade failed
when its timeout expires. During an upgrade, the operator of the previous version keeps running.

The log of the new operator pod contains details on the error. View it with
`kubectl logs -n team-a -l app=rdi-operator`, and search for the entry
`RDI CRD version check failed` to find the specific error:

| Error | Cause | Action |
| :-- | :-- | :-- |
| `CRD componentmanifests.rdi.redis.com has version <crd-version>, which is older than operator version <operator-version>; upgrade the CRDs first` | The installation was upgraded before the CRDs. | Upgrade the `rdi-crds` chart. |
| `could not get CRD componentmanifests.rdi.redis.com: customresourcedefinitions.apiextensions.k8s.io "componentmanifests.rdi.redis.com" not found` | The CRDs are not installed in the cluster. | Install the `rdi-crds` chart. |
| `could not get CRD componentmanifests.rdi.redis.com; upgrade the CRDs first`, followed by an error that ends with `is forbidden` and a reason | The `rdi-crds` chart is not installed and the CRDs come from an installation older than RDI 2.4.0, or the `rdi-crd-reader` ClusterRole or ClusterRoleBinding was deleted. | Install the `rdi-crds` chart as described in [In a cluster with an existing RDI installation](#in-a-cluster-with-an-existing-rdi-installation), or upgrade it if it is already installed. |
| `CRD componentmanifests.rdi.redis.com has no label app.kubernetes.io/version; upgrade the CRDs first` | The CRDs were applied without the `rdi-crds` chart, or their labels were removed. | Install the `rdi-crds` chart with the `--take-ownership` flag, or upgrade it if it is already installed. |

Then run the installation or upgrade of the RDI installation again.

### Supported version combinations

- The `rdi-crds` chart must have at least the major and minor version of the newest
  installation in the cluster. The patch version of an RDI installation can be higher than that
  of the `rdi-crds` chart.
- Installations of RDI 1.16.0 and later work with the CRDs of a newer RDI version. Only RDI
  2.4.0 and later check the version of the CRDs.

### Roll back

Roll back an installation as described in
[Verifying the upgrade](/content/integrate/redis-data-integration/installation/upgrade.md#verifying-the-upgrade).
Keep the `rdi-crds` chart at its version, since its CRDs work with installations of older
RDI versions.

> [!WARNING]
> Do not roll back or downgrade the `rdi-crds` chart to a version older than the newest
> installation in the cluster. The installations of a newer version would lose pipeline data.

## Uninstall

Uninstall an installation as described in
[Uninstall RDI](/content/integrate/redis-data-integration/installation/install-k8s.md#uninstall-rdi),
in its own namespace. This doesn't affect the CRDs or the other installations.

Uninstalling the `rdi-crds` chart keeps the CRDs and the `rdi-crd-reader` ClusterRole and
ClusterRoleBinding in the cluster. To remove RDI from the cluster completely, uninstall every
installation first, and then run:

```bash
helm uninstall rdi-crds -n rdi-crds
kubectl delete crd pipelines.rdi.redis.com pipelinereleases.rdi.redis.com replications.rdi.redis.com componentmanifests.rdi.redis.com
kubectl delete clusterrole,clusterrolebinding rdi-crd-reader
kubectl delete namespace rdi-crds
```
