---
Title: Combine high availability and disaster recovery
alwaysopen: false
categories:
- docs
- integrate
- rs
- rdi
description: Configure RDI hierarchical leases for failover within a region and across regions.
group: di
hideListLinks: false
linkTitle: Combined HA and DR
summary: Run two RDI instances in each region with one leader across both regions.
type: integration
weight: 40
---

Use a hierarchical lease in Redis Data Integration (RDI) 2.4.0 or later to combine
high availability (HA) within a region with disaster recovery (DR) across regions.
Two instances in the active region can take over from each other. Another region takes
over when no participating instance in the active region can renew its lease.

This guide configures a new Helm deployment with four RDI installations in separate
Kubernetes clusters, two in region A and two in region B. Both installations in a region
connect to the same local endpoint of an Active-Active RDI database. The database replicates
between regions. Prepare source and target availability separately from RDI leader election.

> [!WARNING]
> This procedure starts with a new deployment. Don't enable hierarchical mode through a
> rolling change to an existing single-lease deployment. A migration requires a coordinated
> outage: stop all old pipeline components before any instance starts in hierarchical mode.
> Single-lease and hierarchical participants must not run together.

## Understand the two leases

The primary lease selects a region. The secondary lease selects one instance from that
region. An instance must hold both leases to become leader. Two identifiers (IDs) group the
instances by region and distinguish each installation.

After an instance loses leadership, its operator requests pipeline shutdown. If the operator
fails or can't update its Kubernetes resources, pipeline pods can keep running after another
instance takes over. Verify shutdown or isolate the former instance using the
[takeover checks](#test-instance-and-region-failover).

Set these values under `operator.leaderElection`:

| Value | Set it to | Example |
| :-- | :-- | :-- |
| `instanceID` | The same value for both instances in a region, and a different value in the other region. | `region-a` or `region-b` |
| `secondaryInstanceID` | A unique value for each installation that shares the lease, across all regions. | `a1`, `a2`, `b1`, `b2` |
| `ttl` | The primary lease time to live (TTL). It defaults to `90s` when `secondaryInstanceID` is set. | `90s` |
| `secondaryTTL` | The secondary lease TTL, which defaults to `60s`. | `60s` |

Use the same lease provider, primary lease name, and lease timings for all four installations.
RDI creates the secondary lease in the same store, with `-2` appended to the primary object's name or
item key. For example, a Google Cloud Storage (GCS) primary object named `rdi-prod` has a
secondary object named `rdi-prod-2`. Grant every operator access to both resources. Reserve
both names for this DR setup, and don't delete either lease while any instance participates
in leader election.

> [!WARNING]
> Configure `secondaryInstanceID` on every participant. Without it, an instance uses only
> the primary lease. Mixing single and hierarchical leases can let two instances run
> pipelines. If two installations share a secondary ID, a standby instance can release the
> active leader's secondary lease.

Use literal Helm values for both IDs. Environment variable references can make `redis-di`
update a runtime setting that the operator never reads. Keep both IDs unchanged across
restarts and upgrades. The runtime `standby_mode` setting belongs to the pair of IDs.

The secondary TTL must be greater than `refreshInterval + checkTimeout + timeout` and less
than the primary TTL. With the default intervals, this means `55s < secondaryTTL < ttl`.
RDI refuses to start if these constraints aren't met. Remove or raise an existing explicit
`ttl: 60s` before enabling a hierarchical lease.

## Prepare the four installations

1. Create a new Active-Active RDI database for this deployment. A saved `standby_mode`
   value in an existing database takes effect at startup and can let region B enter leader
   election despite the Helm setting. Follow
   [Prepare both sites](/content/integrate/redis-data-integration/installation/disaster-recovery/_index.md#prepare-both-sites)
   to create the database and prepare the sources, targets, network access, and clocks.
   Both instances in a region need access to that region's source, target, and RDI database
   endpoint.
1. Create a lease resource that survives a regional outage. This example uses a dual-region
   or multi-region [GCS bucket](/content/integrate/redis-data-integration/installation/disaster-recovery/gcs.md#create-the-bucket).
   [Grant access](/content/integrate/redis-data-integration/installation/disaster-recovery/gcs.md#grant-the-operator-access)
   to the operator identity of each installation. The same setup also supports
   [DynamoDB](/content/integrate/redis-data-integration/installation/disaster-recovery/dynamodb.md)
   when all instances use the same multi-Region strong consistency (MRSC) table and primary item key.
1. Create a complete Helm values file for each installation, following
   [The `values.yaml` file](/content/integrate/redis-data-integration/installation/install-k8s.md#the-valuesyaml-file).
   Use the names and RDI database connections in this table:

   | Values file | Region | RDI database connection |
   | :-- | :-- | :-- |
   | `rdi-a1.yaml` | A | Region A's endpoint |
   | `rdi-a2.yaml` | A | Region A's endpoint |
   | `rdi-b1.yaml` | B | Region B's endpoint |
   | `rdi-b2.yaml` | B | Region B's endpoint |

   Configure each installation's application programming interface (API) access and
   Transport Layer Security (TLS).
1. Save these common lease settings in `lease-common.yaml`. Replace the bucket and object
   placeholders with the same values for all installations:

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

1. Install RDI 2.4.0 or later in each cluster. Use the same chart version at every installation.
   These commands apply the identities and keep region B in standby until
   you verify region A:

   ```bash
   helm upgrade --install --wait rdi "rdi-<tag>.tgz" \
     --kube-context "<region-a-1-kube-context>" --namespace rdi --create-namespace \
     --values rdi-a1.yaml --values lease-common.yaml \
     --set operator.leaderElection.instanceID=region-a \
     --set operator.leaderElection.secondaryInstanceID=a1 \
     --set operator.leaderElection.standbyMode=false

   helm upgrade --install --wait rdi "rdi-<tag>.tgz" \
     --kube-context "<region-a-2-kube-context>" --namespace rdi --create-namespace \
     --values rdi-a2.yaml --values lease-common.yaml \
     --set operator.leaderElection.instanceID=region-a \
     --set operator.leaderElection.secondaryInstanceID=a2 \
     --set operator.leaderElection.standbyMode=false

   helm upgrade --install --wait rdi "rdi-<tag>.tgz" \
     --kube-context "<region-b-1-kube-context>" --namespace rdi --create-namespace \
     --values rdi-b1.yaml --values lease-common.yaml \
     --set operator.leaderElection.instanceID=region-b \
     --set operator.leaderElection.secondaryInstanceID=b1 \
     --set operator.leaderElection.standbyMode=true

   helm upgrade --install --wait rdi "rdi-<tag>.tgz" \
     --kube-context "<region-b-2-kube-context>" --namespace rdi --create-namespace \
     --values rdi-b2.yaml --values lease-common.yaml \
     --set operator.leaderElection.instanceID=region-b \
     --set operator.leaderElection.secondaryInstanceID=b2 \
     --set operator.leaderElection.standbyMode=true
   ```

   Keep these identity and timing settings in the values files or pass them on every upgrade.
1. Create an RDI command-line interface (CLI)
   [context](/content/integrate/redis-data-integration/reference/cli/_index.md#contexts)
   for each installation, named `a1`, `a2`, `b1`, and `b2`.
1. On each installation, check for a saved runtime override:

   ```bash
   redis-di --context "<context>" get-setting standby_mode
   ```

   Expect `<none>` on each installation. This means RDI uses the Helm `standbyMode` value.
   If you see a saved value, verify that each installation connects to the new RDI database
   before deploying pipelines.
1. Check all four instances:

   ```bash
   redis-di --context a1 info
   redis-di --context a2 info
   redis-di --context b1 info
   redis-di --context b2 info
   ```

   Exactly one instance in region A must report `Leader Election Mode: leader`. The other
   three report `follower`. For each operator, check that its log contains
   `Creating hierarchical lease` and has no repeated lease access errors.

   `info` reports `follower` for an instance in standby too. Use
   `redis-di --context "<context>" get-setting standby_mode` to check its runtime override.
   If it shows `<none>`, the Helm `standbyMode` value applies.
1. [Set pipeline secrets and deploy pipelines](/content/integrate/redis-data-integration/installation/disaster-recovery/_index.md#deploy-pipelines-and-secrets).
   Set each pipeline's secrets on all four installations before deploying its configuration
   on the leader. Keep regional source and target endpoints in per-instance `HOST` secrets,
   with the same regional values on both instances in that region. For a source named `mysql`,
   reference `${MYSQL_DB_HOST}` for the source host and `${TARGET_DB_HOST}` for the target host
   in the shared pipeline configuration. Do not put different regional host literals in
   separate copies of that configuration or deploy a separate configuration on followers.
1. On the leader, run `redis-di --context "<leader-context>" describe "<pipeline>"` and verify
   that a source change reaches the target. Repeat the check after each takeover.

## Test instance and region failover

Use an instance handover before maintaining one installation, or a region handover before
maintaining both installations in a region. Before testing, record `standby_mode` for each
instance with `redis-di --context "<context>" get-setting standby_mode`. To restore a recorded
value of `<none>`, use `redis-di --context "<context>" delete-setting standby_mode`. Before
restoring settings that move leadership to the original region, prepare its source and
follow the region handover procedure.

Use this command to check whether the collector and processor pods have stopped.

```bash
kubectl --context "<kube-context>" --namespace rdi get pods -o wide
```

Confirm that the nodes that ran the collector and processor pods are reachable and that
the pods have exited. A follower status can appear while pods are still running or terminating.

### Move leadership within a region

Assume `a1` leads and `a2` participates in leader election. Put `a1` in standby:

```bash
redis-di --context a1 set-setting standby_mode true
```

When the operator enters standby, it tries to release the secondary lease. Instance
`a2` can take over when that lease becomes available. While `a2` renews the primary lease,
only region A can elect a leader.
Check all four instances. Verify that the pipeline components on `a1` have stopped. If you
can't confirm shutdown, stop or isolate `a1` before continuing with maintenance. Verify
pipeline health and target data delivery on the new leader.

After the test, restore `a1`'s recorded setting. It rejoins as a follower while `a2` leads.

### Move leadership to another region

Use this procedure for a planned handover or when region A fails while region B is in standby.
Keep both region B instances in standby until the procedure enables them.

Check that both region B installations have the required secrets and that their RDI database
and target are in sync. Follow the readiness checks in
[Move leadership manually](/content/integrate/redis-data-integration/installation/disaster-recovery/_index.md#move-leadership-manually).
If region A is unreachable, use your deployment records to check the required secrets and
the latest available replication status to assess possible lag.

1. Put each reachable region A instance in standby. If both are reachable, start with the
   follower and confirm it is in standby before setting the leader. For example, if `a1`
   leads, run `redis-di --context a2 set-setting standby_mode true` first. The operator logs
   `Entering standby mode` when it applies the change. Then put `a1` in standby:

   ```bash
   redis-di --context a1 set-setting standby_mode true
   ```

1. Confirm that each reachable operator enters standby and that both instances' pipeline
   components have stopped. An operator can still renew the primary lease when its RDI API
   is unreachable. If you can't verify standby and shutdown on an instance, use your
   infrastructure controls to stop it or block its access to the source, target, and lease
   store before proceeding.
1. Prepare region B's source for capture, including any promotion or routing changes.
1. Confirm that region B's target accepts writes. If the target is a
   [Replica Of destination](/content/operate/rs/databases/import-export/replica-of/_index.md),
   stop replication into it before you enable region B.
1. Enable both destination instances.

   ```bash
   redis-di --context b1 set-setting standby_mode false
   redis-di --context b2 set-setting standby_mode false
   ```

1. Wait until exactly one instance in region B reports `Leader Election Mode: leader`.
   The primary lease expires after no region A instance renews it. A standby transition
   releases only the secondary lease, so a region handover waits for the remaining primary
   lease lifetime. Allow for lease-store delays and pipeline startup. Start diagnosis if
   leadership or pipeline health is still missing after the configured primary `ttl` plus
   your tested pipeline startup allowance. For `ttl: 90s` and a five-minute allowance, start
   diagnosis six and a half minutes after you enable region B. RDI continues retrying.
1. Verify the new leader's pipeline health and target data delivery.

Keep region A in standby until failback. When an unreachable instance returns, set its
`standby_mode` to `true` and verify that it enters standby before restoring its access to
the source, target, and lease store. To fail back, repeat the procedure with the regions
exchanged.

If the deadline passes, keep region A stopped, isolated, or in standby while you diagnose
the handover.

- Check any reachable region A operator logs for continued primary lease renewal. If all
  instances report `follower` and the primary lease expiry time (`expiresAt`) keeps moving
  forward, check that both operators in the region renewing the primary lease can read and
  write the secondary object or item. RDI renews the primary lease before it tries to
  acquire or renew the secondary lease.
- Inspect the region B operator logs for lease access, credential, or renewal errors.
  Check that the configured primary and secondary lease resources and their permissions match.
- Check the operators' connections to region B's RDI database. An instance that can't read
  its runtime settings does not participate in leader election.
- Run `redis-di --context b1 get-setting standby_mode` and
  `redis-di --context b2 get-setting standby_mode`. Both must return `false` for this
  handover. After a leader appears, use `describe` to diagnose pipeline startup separately.

Correct the problem and let the destination retry. To abandon the handover, first put both
destination instances in standby and verify their pipeline components have stopped.
Repeat the readiness checks for region A, including source capture readiness, database
and target synchronization, and secrets, before enabling region A.
If you can't confirm that the destination has stopped, keep region A stopped, isolated, or
in standby. Never delete either lease record to force a takeover.

For automatic regional failover, all four instances must participate in leader election.
Each region needs a source ready for capture and a target ready to accept writes without
manual intervention. Use manual failover if either target is a Replica Of destination.
After verifying both directions, set `standby_mode` to `false` on each instance. Keep the
source history requirements in
[Source databases and data after a failover](/content/integrate/redis-data-integration/installation/disaster-recovery/_index.md#source-databases-and-data-after-a-failover).

If all instances in the active region fail or lose access to their RDI database or lease
store, they stop renewing the primary lease. A participating instance in the other region
can take over after it expires. If no instance can reach the lease store, no instance can
become leader. After automatic takeover, verify that the former pipeline components have
stopped. If you can't verify shutdown, stop or isolate those instances as in
[Move leadership to another region](#move-leadership-to-another-region).
Recovering instances stay followers while the new region renews its lease.
