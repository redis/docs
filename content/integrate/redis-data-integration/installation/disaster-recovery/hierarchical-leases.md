---
Title: Fail over within and across regions
alwaysopen: false
categories:
- docs
- integrate
- rs
- rdi
description: Configure RDI hierarchical leases for failover within a region and across regions.
group: di
hideListLinks: false
linkTitle: Failover within and across regions
summary: Run two RDI instances in each region with one leader across both regions.
type: integration
weight: 40
---

Use a hierarchical lease in Redis Data Integration (RDI) 2.4.0 or later to fail over
within a region and provide disaster recovery (DR) across regions.
Two instances in the active region can take over from each other. Another region takes
over when no participating instance in the active region can renew its lease.

This guide configures a new Helm deployment with four RDI instances in separate
Kubernetes clusters, two in region A and two in region B. Both instances in a region
connect to the same local endpoint of an Active-Active RDI database. The database replicates
between regions. Prepare source and target availability separately from RDI leader election.

## Understand the two leases

The primary lease selects a region. The secondary lease selects one instance from that
region. An instance must hold both leases to become leader. Two identifiers (IDs) group the
instances by region and distinguish each instance.

Set these values under `operator.leaderElection`:

| Value | Set it to | Example |
| :-- | :-- | :-- |
| `instanceID` | The same value for both instances in a region, and a different value in the other region. | `region-a` or `region-b` |
| `secondaryInstanceID` | A unique value for each instance that shares the lease, across all regions. | `a1`, `a2`, `b1`, `b2` |
| `ttl` | The primary lease time to live (TTL). It defaults to `90s` when `secondaryInstanceID` is set. | `90s` |
| `secondaryTTL` | The secondary lease TTL, which defaults to `60s`. | `60s` |

Use the same lease provider, primary lease name, and lease timings for all four instances.
RDI creates the secondary lease in the same store, with `-2` appended to the primary object's name or
item key. For example, a Google Cloud Storage (GCS) primary object named `rdi-prod` has a
secondary object named `rdi-prod-2`. Grant every operator access to both resources. Reserve
both names for this DR setup, and don't delete either lease while any instance participates
in leader election.

> [!WARNING]
> Set a unique `secondaryInstanceID` on every instance. Instances with and without it can
> both lead, so stop all the instances of an existing DR setup before you start any of
> them with a hierarchical lease.

Use literal Helm values for both IDs, and keep them unchanged across restarts and upgrades.
The runtime `standby_mode` setting belongs to the pair of IDs.

The secondary TTL must be greater than `refreshInterval + checkTimeout + timeout` and less
than the primary TTL. With the default intervals, this means `55s < secondaryTTL < ttl`.
RDI refuses to start if these constraints aren't met. Remove or raise an existing explicit
`ttl: 60s` before enabling a hierarchical lease.

## Prepare the four instances

1. Follow
   [Prepare both sites](/content/integrate/redis-data-integration/installation/disaster-recovery/_index.md#prepare-both-sites)
   to create the Active-Active RDI database and prepare the sources, targets, network access,
   and clocks.
   Both instances in a region need access to that region's source, target, and RDI database
   endpoint.
1. Create a lease resource that survives a regional outage. This example uses a dual-region
   or multi-region [GCS bucket](/content/integrate/redis-data-integration/installation/disaster-recovery/gcs.md#create-the-bucket).
   [Grant access](/content/integrate/redis-data-integration/installation/disaster-recovery/gcs.md#grant-the-operator-access)
   to the operator identity of each instance. The same setup also supports
   [DynamoDB](/content/integrate/redis-data-integration/installation/disaster-recovery/dynamodb.md)
   when all instances use the same multi-Region strong consistency (MRSC) table and primary item key.
   You can also use [Cosmos DB](/content/integrate/redis-data-integration/installation/disaster-recovery/cosmos.md)
   with the same account, database, container, and primary item ID on all four instances.
1. Create a complete Helm values file for each instance, following
   [The `values.yaml` file](/content/integrate/redis-data-integration/installation/install-k8s.md#the-valuesyaml-file).
   Use the names and RDI database connections in this table:

   | Values file | Region | RDI database connection |
   | :-- | :-- | :-- |
   | `rdi-a1.yaml` | A | Region A's endpoint |
   | `rdi-a2.yaml` | A | Region A's endpoint |
   | `rdi-b1.yaml` | B | Region B's endpoint |
   | `rdi-b2.yaml` | B | Region B's endpoint |

   Configure each instance's application programming interface (API) access and
   Transport Layer Security (TLS).
1. Save these common lease settings in `lease-common.yaml`. Replace the bucket and object
   placeholders with the same values for all instances:

   ```yaml
   operator:
     leaderElection:
       enabled: true
       leaseType: gcs
       ttl: 90s
       secondaryTTL: 60s
       gcsLease:
         bucketName: <lease-bucket>
         objectName: <primary-lease-object>
   ```

   Configure operator credentials as described in the GCS guide. For a service account key
   file, add `--set-file operator.leaderElection.gcsLease.credentials="<credentials-file>"`
   to each Helm command. Without a file, RDI uses the operator's application default credentials.

## Install and verify RDI

1. Add the IDs of each instance to its values file. For example, in `rdi-a1.yaml`:

   ```yaml
   operator:
     leaderElection:
       instanceID: region-a
       secondaryInstanceID: a1
   ```

   In the other files, use `region-a` and `a2`, `region-b` and `b1`, and `region-b` and `b2`.
1. Install RDI 2.4.0 or later in both clusters of region A. Use the same chart version at
   every instance:

   ```bash
   helm upgrade --install --wait rdi "rdi-<tag>.tgz" \
     --kube-context "<region-a-1-kube-context>" --namespace rdi --create-namespace \
     --values rdi-a1.yaml --values lease-common.yaml

   helm upgrade --install --wait rdi "rdi-<tag>.tgz" \
     --kube-context "<region-a-2-kube-context>" --namespace rdi --create-namespace \
     --values rdi-a2.yaml --values lease-common.yaml
   ```

1. Create an RDI command-line interface (CLI)
   [context](/content/integrate/redis-data-integration/reference/cli/_index.md#contexts)
   for each instance in region A, named `a1` and `a2`.
1. Check that one instance in region A leads:

   ```bash
   redis-di --context a1 info
   redis-di --context a2 info
   ```

   One reports `Leader Election Mode: leader` and the other `Leader Election Mode: follower`.
1. Install RDI in both clusters of region B in the same way, with `rdi-b1.yaml` and
   `rdi-b2.yaml`, and create their contexts, `b1` and `b2`. Both instances wait as followers
   while region A holds the primary lease.
1. Put both region B instances in standby:

   ```bash
   redis-di --context b1 set-setting standby_mode true
   redis-di --context b2 set-setting standby_mode true
   ```

1. Check all four instances:

   ```bash
   redis-di --context a1 info
   redis-di --context a2 info
   redis-di --context b1 info
   redis-di --context b2 info
   ```

   Exactly one instance in region A must report `Leader Election Mode: leader`. The other
   three report `follower`. For each operator, check that its log contains
   `Creating hierarchical lease`.
1. [Set pipeline secrets and deploy pipelines](/content/integrate/redis-data-integration/installation/disaster-recovery/_index.md#deploy-pipelines-and-secrets).
   Set each pipeline's secrets on all four instances, with the same regional `HOST` values on
   both instances of a region, before you deploy its configuration on the leader.
1. On the leader, run `redis-di --context "<leader-context>" describe "<pipeline>"` and verify
   that a source change reaches the target. Repeat the check after each takeover.

## Test instance and region failover

Use an instance handover before maintaining one instance, or a region handover before
maintaining both instances in a region. Before testing, record `standby_mode` for each
instance with `redis-di --context "<context>" get-setting standby_mode`. To restore a recorded
value of `<none>`, use `redis-di --context "<context>" delete-setting standby_mode`. Before
restoring settings that move leadership to the original region, prepare its source and
follow the region handover procedure.

### Move leadership within a region

Assume `a1` leads and `a2` participates in leader election. Put `a1` in standby:

```bash
redis-di --context a1 set-setting standby_mode true
```

When the operator enters standby, it tries to release the secondary lease. Instance
`a2` can take over when that lease becomes available. While `a2` renews the primary lease,
only region A can elect a leader.
Check all four instances, and
[verify the takeover](/content/integrate/redis-data-integration/installation/disaster-recovery/_index.md#verify-a-takeover) on `a2`.

After the test, restore `a1`'s recorded setting. It rejoins as a follower while `a2` leads.

### Move leadership to another region

Use this procedure for a planned handover, or when region A fails while region B is in
standby. It assumes that `a1` leads.

1. Check that both region B instances are ready to take over, as described in
   [Move leadership manually](/content/integrate/redis-data-integration/installation/disaster-recovery/_index.md#move-leadership-manually).
   Apply the destination checks to both `b1` and `b2`. If region A is unreachable, use the
   deployment records and replication status described there.
1. If `a2` is reachable, put it in standby first so that leadership leaves region A rather
   than moving to the follower:

   ```bash
   redis-di --context a2 set-setting standby_mode true
   ```

   Wait until its operator log shows `Entering standby mode`.

1. If `a1` is reachable, put it in standby:

   ```bash
   redis-di --context a1 set-setting standby_mode true
   ```

1. Prepare region B's source for capture, including any promotion or routing changes.
1. If region B's target is a
   [Replica Of destination](/content/operate/rs/databases/import-export/replica-of/_index.md),
   stop replication into it.
1. Enable both region B instances:

   ```bash
   redis-di --context b1 set-setting standby_mode false
   redis-di --context b2 set-setting standby_mode false
   ```

   After the primary lease expires, one instance in region B can take over. The primary
   `ttl` determines how long the lease lasts after its last renewal.
1. [Verify the takeover](/content/integrate/redis-data-integration/installation/disaster-recovery/_index.md#verify-a-takeover).

Keep region A in standby until failback. When an unreachable region A instance returns, set
its `standby_mode` to `true`. To fail back, repeat the procedure with the regions exchanged.

For automatic regional failover, set `standby_mode` to `false` on all four instances after
you verify a handover in both directions. Check first that both regions meet the conditions
in [Understand the topology](/content/integrate/redis-data-integration/installation/disaster-recovery/_index.md#understand-the-topology) and
[Choose a failover mode](/content/integrate/redis-data-integration/installation/disaster-recovery/_index.md#choose-a-failover-mode).

If all instances in the active region fail or lose access to their RDI database or lease
store, they stop renewing the primary lease. A participating instance in the other region
can take over after it expires. If no instance can reach the lease store, no instance can
become leader. After an automatic takeover,
[verify the takeover](/content/integrate/redis-data-integration/installation/disaster-recovery/_index.md#verify-a-takeover).
Recovering instances stay followers while the new region renews its lease.
