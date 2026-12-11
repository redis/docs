---
Title: Install on VMs
alwaysopen: false
categories:
- docs
- integrate
- rs
- rdi
description: Learn how to install RDI on one or more VMs
group: di
hideListLinks: false
linkTitle: Install on VMs
summary: Redis Data Integration keeps Redis in sync with the primary database in near
  real time.
type: integration
weight: 10
---

This guide explains how to install Redis Data Integration (RDI) on one or more VMs and integrate it with
your source databases. You can also
[Install RDI on Kubernetes](/content/integrate/redis-data-integration/installation/install-k8s.md).

> [!NOTE]
> We recommend you always use the latest version, which is RDI v{{< rdi-version >}}.

## Create the RDI database

RDI uses a database on your Redis Enterprise cluster to store its state
information. Use the Redis Enterprise Cluster Manager UI to create the RDI database with the following
requirements:

{{< embed-md "rdi-db-reqs.md" >}}

## Hardware sizing

RDI is mainly CPU and network bound. 
Each of the RDI VMs should have at least:

{{< embed-md "rdi-vm-reqs.md" >}}

## VM Installation Requirements

You would normally install RDI on two VMs for High Availability (HA) but you can also install
just one VM if you don't need this. For example, you might not need HA during
development and testing.

> [!NOTE]
> You can't install RDI on a host where a Redis Enterprise cluster
> is also installed, due to incompatible network rules. If you want to install RDI on a
> host that you have previously used for Redis Enterprise then you must
> use [`iptables`](https://www.netfilter.org/projects/iptables/index.html) to
> "clean" the host before installation with the following command line:
>
> ```bash
>  sudo iptables-save | awk '/^[*]/ { print $1 } 
>                      /^:[A-Z]+ [^-]/ { print $1 " ACCEPT" ; }
>                      /COMMIT/ { print $0; }' | sudo iptables-restore
> ```
>
> You may encounter problems if you use `iptables` v1.6.1 and earlier in
> `nftables` mode. Use `iptables` versions later than v1.6.1 or enable the `iptables`
> legacy mode with the following commands:
>
> ```bash
> sudo update-alternatives --set iptables /usr/sbin/iptables-legacy
> sudo update-alternatives --set ip6tables /usr/sbin/ip6tables-legacy
> ```
>
> Also, `iptables` versions 1.8.0-1.8.4 have known issues that can prevent RDI
> from working, especially on RHEL 8. Ideally, use `iptables` v1.8.8, which is
> known to work correctly with RDI.

The supported OS versions for RDI are:

{{< embed-md "rdi-os-reqs.md" >}}

You must run the RDI installer as a privileged user because it installs
[containerd](https://containerd.io/) and registers services. However, you don't
need any special privileges to run RDI processes for normal operation.

RDI has a few
requirements for cloud VMs that you must implement before running the
RDI installer, or else installation will fail. The following sections
give full pre-installation instructions for [RHEL](#firewall-rhel) and
[Ubuntu](#firewall-ubuntu).

### RHEL {#firewall-rhel}

We recommend you turn off
[`firewalld`](https://firewalld.org/documentation/)
before installation using the command:

```bash
sudo systemctl disable firewalld --now
```

However, if you do need to use `firewalld`, you must add the following rules:

```bash
sudo firewall-cmd --permanent --add-port=443/tcp # RDI API
sudo firewall-cmd --permanent --add-port=6443/tcp # kube-apiserver
sudo firewall-cmd --permanent --zone=trusted --add-source=10.42.0.0/16 # Kubernetes pods
sudo firewall-cmd --permanent --zone=trusted --add-source=10.43.0.0/16 # Kubernetes services
sudo firewall-cmd --reload
```

If you have `nm-cloud-setup.service` enabled, you must disable it and reboot the
node with the following commands:

```bash
sudo systemctl disable nm-cloud-setup.service nm-cloud-setup.timer
sudo reboot
```

### Ubuntu {#firewall-ubuntu}

We recommend you turn off
[Uncomplicated Firewall](https://wiki.ubuntu.com/UncomplicatedFirewall) (`ufw`)
before installation with the command:

```bash
sudo ufw disable
```

However, if you do need to use `ufw`, you must add the following rules:

```bash
sudo ufw allow 443/tcp # RDI API
sudo ufw allow 6443/tcp # kube-apiserver
sudo ufw allow from 10.42.0.0/16 to any # Kubernetes pods
sudo ufw allow from 10.43.0.0/16 to any # Kubernetes services
sudo ufw reload
```

## Installation steps

Follow the steps below for each of your VMs.

> [!NOTE]
> RDI installs executables by default in the `/var` partition, so you must
> ensure it is mounted without the `noexec` option. Use the following command to
> find any partitions mounted with the `noexec` option:
>
> ```bash
> mount | grep noexec
> ```
>
> If your `/var` partition is listed in the output from this command, you must remount
> it without the `noexec` option. See
> [Using the mount command](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/5/html/deployment_guide/chap-using_the_mount_command) in the Red Hat documentation to learn how to remount a partition.

1.  Download the RDI installer from the
    [Redis download center](https://redis-enterprise-software-downloads.s3.amazonaws.com/redis-di/rdi-installation-{{< rdi-version >}}.tar.gz)
    (from the *Modules, Tools & Integration* category) and extract it to your preferred installation
    folder.

    ```bash
    export RDI_VERSION={{< rdi-version >}}
    wget https://redis-enterprise-software-downloads.s3.amazonaws.com/redis-di/rdi-installation-$RDI_VERSION.tar.gz
    tar -xvf rdi-installation-$RDI_VERSION.tar.gz
    ```

1.  Go to the installation folder:

    ```bash
    cd rdi_install/$RDI_VERSION
    ```

1.  Run the `install.sh` script as a privileged user:

    ```bash
    sudo ./install.sh
    ```

    > [!NOTE]
    > RDI uses [K3s](https://k3s.io/) as part of its implementation.
    > By default, the installer installs K3s in the `/var/lib` directory,
    > but this might be a problem if you have limited space in `/var`
    > or your company policy forbids you to install there. You can
    > select a different directory for the K3s installation using the
    > `--installation-dir` option with `install.sh`:
    >
    > ```bash
    > sudo ./install.sh --installation-dir <custom-installation-directory>
    > ```

    **Advanced**: You can also pass custom K3s parameters to the installer using the
    `INSTALL_K3S_EXEC` environment variable. For example, to set the kubeconfig file 
    permissions to be readable by all users:

    ```bash
    sudo INSTALL_K3S_EXEC='--write-kubeconfig-mode=644' ./install.sh
    ```

    You can combine multiple K3s options in the `INSTALL_K3S_EXEC` variable. See the
    [K3s documentation](https://docs.k3s.io/installation/configuration) for a full list of 
    available options.

    > [!WARNING]
    > Only modify K3s parameters if you understand exactly what you are changing 
    > and why. Incorrect K3s configuration can cause RDI installation to fail or result in an 
    > unstable deployment. 
    

The RDI installer collects all necessary configuration details and alerts you to potential issues, 
offering options to abort, apply fixes, or provide additional information. 
Once complete, it guides you through creating secrets and setting up your pipeline.

In RDI 2.4.0, the installer asks where to store the leader-election lease. For two VMs
at one site, keep the default RDI database lease. For disaster recovery across regions,
[prepare the external lease store](#configure-the-leader-election-store) before installation.

> [!NOTE]
> It is strongly recommended to specify a hostname rather than an IP address for
> connecting to your RDI database, for the following reasons:
>
> -   Any DNS resolution issues will be detected during the installation rather than
>     later during pipeline deployment.
> -   If you use TLS, your RDI database CA certificate must contain the hostname you specified
>     either as a common name (CN) or as a subject alternative name (SAN). CA certificates
>     usually don't contain IP addresses.

> [!NOTE]
> If you specify `localhost` as the address of the RDI database server during
> installation then the connection will fail if the actual IP address changes for the local
> VM. For this reason, we recommend that you don't use `localhost` for the address. However,
> if you do encounter this problem, you can fix it using the following commands on the VM
> that is running RDI itself:
>
> ```bash
> sudo k3s kubectl delete nodes --all
> sudo service k3s restart
> ```

After the installation is finished, RDI is ready for use.

### Supply cloud DNS information

> [!NOTE]
> This section is only relevant if you are installing RDI
> on VMs in a cloud environment.

If you are using [Amazon Route 53](https://aws.amazon.com/route53/),
[Google Cloud DNS](https://cloud.google.com/dns?hl=en), or
[Azure DNS](https://azure.microsoft.com/en-gb/products/dns)
then you must supply the installer with the nameserver IP address
during installation. The table below
shows the appropriate IP address for each cloud provider:

| Platform | Nameserver IP |
| :-- | :-- |
| [Amazon Route 53](https://aws.amazon.com/route53/) | 169.254.169.253 |
| [Google Cloud DNS](https://cloud.google.com/dns?hl=en) | 169.254.169.254 |
| [Azure DNS](https://azure.microsoft.com/en-gb/products/dns) | 168.63.129.16 |

If you are using Route 53, you should first check that your VPC
is configured to allow it. See
[DNS attributes in your VPC](https://docs.aws.amazon.com/vpc/latest/userguide/AmazonDNS-concepts.html#vpc-dns-support)
in the Amazon docs for more information.

### Installing with High Availability

To install RDI with High Availability (HA), perform the [Installation steps](#installation-steps)
on two different VMs. The first VM will automatically become the active (primary) instance, 
while the second VM will become the passive (secondary) one. 
When starting the RDI installation on the second VM, the installer will detect that the RDI
database is already in use and ask you to confirm that you intend to install RDI with HA.

After the installation is complete, you must set the source and target database secrets
on both VMs as described in [Deploy a pipeline](/content/integrate/redis-data-integration/data-pipelines/deploy.md). If you use `redis-di` to deploy your configuration, you only need to do this on one of the VMs, not both.

In a High Availability setup, the RDI pipeline is only active on the primary instance (VM).
Use the shared RDI database for leader election. If the leader cannot renew the lease,
it stops leading. The follower can take over after the lease expires, and the pipelines
run on that VM.

The secondary instance keeps the pipeline and its configuration, and reports it with the
`standby` status, but runs none of its collectors or its stream processor, and it does not
touch the pipeline's keys in the RDI database. A standby pipeline is read-only, so
running [`redis-di describe`](/content/integrate/redis-data-integration/reference/cli/redis-di-describe.md)
against the secondary instance works and shows `Status: standby`. Attempting to change a standby pipeline
fails with `423 Locked` and a message saying that the pipeline is standing by because this instance is
currently a leader election follower. Operations such as deploy, start, stop, reset, and delete
can only be performed against the primary instance.

You can still set pipeline secrets for an instance when it is on standby. Secrets are maintained per
instance and are not replicated between the two, because they can legitimately differ in some cases.

You may find it useful to trigger a failover deliberately, either to check that RDI is correctly
configured to handle it, or to move the pipelines to the other instance before maintenance. See
[Test HA failover](/content/integrate/redis-data-integration/installation/ha-test.md) to learn
how to do this.

## Configure the leader-election store

For local HA, use the default lease (`redsync`) in the RDI database that both VMs share.
An upgrade keeps the existing lease store.

From RDI 2.4.0, VM installations can use either of these lease stores for cross-region
disaster recovery (DR):

- **Google Cloud Storage (GCS, `gcs`)**. Use the same object name in one dual-region or
  multi-region bucket. Follow
  [Create the bucket](/content/integrate/redis-data-integration/installation/disaster-recovery/gcs.md#create-the-bucket)
  and [Grant the operator access](/content/integrate/redis-data-integration/installation/disaster-recovery/gcs.md#grant-the-operator-access).
- **Amazon DynamoDB (`dynamodb`)**. Use different replica Regions of one global table with
  multi-Region strong consistency (MRSC). Use the same lease item key on both VMs. RDI
  rejects eventually consistent global tables. Follow
  [Create the DynamoDB table](/content/integrate/redis-data-integration/installation/disaster-recovery/dynamodb.md#create-the-table)
  and [Grant the operator access](/content/integrate/redis-data-integration/installation/disaster-recovery/dynamodb.md#grant-the-operator-access).

Use the VM commands in this section after you prepare the lease resource and grant access.
Complete the [DR prerequisites](/content/integrate/redis-data-integration/installation/disaster-recovery/_index.md#prepare-both-sites)
to prepare the RDI database, source, and target at both sites.

### Set the store on a VM

Run `redis-di configure-rdi` on the intended VM, using the same privileged account and
administration context as the installer. It administers the cluster selected by
`KUBECONFIG`, independently of the `redis-di` API context.

On each VM, select its K3s configuration and RDI namespace. Change these values if you
installed K3s or RDI in another location or namespace:

```bash
RDI_VM_KUBECONFIG=/etc/rancher/k3s/k3s.yaml
RDI_VM_NAMESPACE=rdi
sudo k3s kubectl --kubeconfig "$RDI_VM_KUBECONFIG" get nodes -o wide
sudo k3s kubectl --kubeconfig "$RDI_VM_KUBECONFIG" \
  --namespace "$RDI_VM_NAMESPACE" get deployment/rdi-operator
```

Confirm that the node is the intended VM and the operator is in the intended namespace.
The commands in this section explicitly use the same kubeconfig and namespace for changes
and checks. Their `env -u` options remove database connection environment variables, so a
lease-only change does not also change the RDI database connection.

For an existing HA pair, use [Change the store of an HA pair](#change-the-store-of-an-ha-pair)
instead of changing one VM independently.

To use GCS with a service account key file in JavaScript Object Notation (JSON) format:

```bash
sudo env -u RDI_REDIS_HOST -u RDI_REDIS_PORT \
  -u RDI_REDIS_USERNAME -u RDI_REDIS_PASSWORD \
  KUBECONFIG="$RDI_VM_KUBECONFIG" \
  redis-di configure-rdi --rdi-namespace "$RDI_VM_NAMESPACE" --lease-type gcs \
  --gcs-lease-bucket "<lease-bucket>" \
  --gcs-lease-object "<lease-object>" \
  --lease-credentials "<absolute-path-to-service-account-key.json>"
```

To use DynamoDB with an Amazon Web Services (AWS) shared credentials file containing a
`[default]` profile:

```bash
sudo env -u RDI_REDIS_HOST -u RDI_REDIS_PORT \
  -u RDI_REDIS_USERNAME -u RDI_REDIS_PASSWORD \
  KUBECONFIG="$RDI_VM_KUBECONFIG" \
  redis-di configure-rdi --rdi-namespace "$RDI_VM_NAMESPACE" --lease-type dynamodb \
  --dynamodb-lease-region "<table-replica-region>" \
  --dynamodb-lease-table "<lease-table>" \
  --dynamodb-lease-key "<lease-item-key>" \
  --lease-credentials "<absolute-path-to-aws-credentials-file>"
```

The DynamoDB key defaults to `rdi-lease` if you omit `--dynamodb-lease-key`. Use a separate
object or item key for each independent DR setup.

RDI copies the supplied file into a Kubernetes Secret and mounts it in the operator. Keep
the source file readable only by the installation administrator. Changing the source file
later does not update the mounted credentials. Repeat the configuration with the new file,
using the same explicit kubeconfig and namespace.

You can omit `--lease-credentials` when the operator can obtain credentials from its cloud
provider's default credential chain. The identity must be available inside the operator pod;
logging in to a cloud CLI in your shell does not supply it to the operator.

To use the RDI database again:

```bash
sudo env -u RDI_REDIS_HOST -u RDI_REDIS_PORT \
  -u RDI_REDIS_USERNAME -u RDI_REDIS_PASSWORD \
  KUBECONFIG="$RDI_VM_KUBECONFIG" \
  redis-di configure-rdi --rdi-namespace "$RDI_VM_NAMESPACE" --lease-type redsync
```

> [!WARNING]
> `--lease-type` replaces all stored lease settings. Supply every setting needed by the
> selected store, including the credentials file if you use one. Omitting that file when
> passing `--lease-type` removes the stored lease credentials. Without `--lease-type`, only
> the supplied settings change.

Do not add database connection options such as `--rdi-host` or `--rdi-port` to these
commands. The installer-created administration context supplies their defaults.

These VM commands select one lease store. They do not configure a hierarchical lease or
expose Cosmos DB lease settings. After changing a single VM, [verify the store change](#verify-a-store-change).
For an HA pair, use the complete procedure in [Change the store of an HA pair](#change-the-store-of-an-ha-pair).

### Verify a store change

Use the kubeconfig and namespace selected in [Set the store on a VM](#set-the-store-on-a-vm).
A successful configuration write does not prove that the operator can access the lease store.

1. Restart the operator so that it loads the new settings and mounted credentials:

   ```bash
   sudo k3s kubectl --kubeconfig "$RDI_VM_KUBECONFIG" \
     --namespace "$RDI_VM_NAMESPACE" rollout restart deployment/rdi-operator
   ```

1. Wait for the operator rollout:

   ```bash
   sudo k3s kubectl --kubeconfig "$RDI_VM_KUBECONFIG" \
     --namespace "$RDI_VM_NAMESPACE" rollout status deployment/rdi-operator --timeout=5m
   ```

1. Check the stored settings and operator logs for store or credential errors:

   ```bash
   sudo k3s kubectl --kubeconfig "$RDI_VM_KUBECONFIG" \
     --namespace "$RDI_VM_NAMESPACE" get configmap rdi-leader-election -o yaml
   sudo k3s kubectl --kubeconfig "$RDI_VM_KUBECONFIG" \
     --namespace "$RDI_VM_NAMESPACE" logs deployment/rdi-operator --tail=100
   ```

1. Check leadership and each pipeline through an [API context](/content/integrate/redis-data-integration/reference/cli/_index.md#contexts)
   pointing directly to this VM. Use its API authentication, Transport Layer Security (TLS)
   settings, and installation HTTPS port, `443` by default, rather than the RDI database port.

   ```bash
   redis-di --context "<vm-api-context>" info
   redis-di --context "<vm-api-context>" describe "<pipeline>"
   ```

   A single active VM should report `leader` and healthy pipelines. During an HA store change,
   both VMs must remain in standby and report `follower` until you reach the resume steps in
   [Change the store of an HA pair](#change-the-store-of-an-ha-pair).

### Change the store of an HA pair

Use a maintenance window: this procedure pauses every pipeline while you change both VMs.
Do not allow one VM to lead on the old lease while the other can lead on the new lease.
Setting `standby_mode` to `true` prevents an instance from competing for leadership. Its
`info` output still reports `follower`, so check both its mode and its runtime setting.

Create `redis-di` [API contexts](/content/integrate/redis-data-integration/reference/cli/_index.md#contexts)
for the two VMs, named `vm-a` and `vm-b`. Each context must point directly to that VM's API,
with its API authentication and TLS settings. The `--context` commands in this procedure
can run from an administration workstation. Run `configure-rdi` and `k3s kubectl` on the
intended VM with its explicit kubeconfig and namespace, as in [Set the store on a VM](#set-the-store-on-a-vm).

1. Record each VM's current store, complete lease settings, credentials source, and
   `standby_mode`. Keep the old lease resources and credentials available for rollback.

   ```bash
   redis-di --context vm-a info
   redis-di --context vm-b info
   redis-di --context vm-a get-setting standby_mode
   redis-di --context vm-b get-setting standby_mode
   ```

   On each VM, record the stored lease settings:

   ```bash
   sudo k3s kubectl --kubeconfig "$RDI_VM_KUBECONFIG" \
     --namespace "$RDI_VM_NAMESPACE" get configmap rdi-leader-election -o yaml
   ```

   Continue only if one VM reports `Leader Election Mode: leader` and the other reports
   `follower`. The following example assumes `vm-a` is the leader; exchange the names if needed.

1. Put the follower in standby:

   ```bash
   redis-di --context vm-b set-setting standby_mode true
   ```

1. Put the leader in standby:

   ```bash
   redis-di --context vm-a set-setting standby_mode true
   ```

1. Verify that both instances report `follower`, both `standby_mode` values are `true`, and
   each pipeline reports `standby` with its components stopped. An instance that has never
   led may have no pipelines. Run `info`, `get-setting standby_mode`, and
   `describe "<pipeline>"` against each context. Wait for in-flight work to stop before continuing.

1. Run the chosen [store configuration command](#set-the-store-on-a-vm) on each VM, follower
   first. Use the same lease on both VMs. Keep each VM's existing RDI database connection and
   instance identity unchanged.

1. Complete [Verify a store change](#verify-a-store-change) on both VMs while they are in
   standby. Confirm that both use the same lease before you resume either one.

   For DynamoDB, use `aws dynamodb describe-table` in each configured Region with the AWS
   identity that the corresponding operator uses. Check the table's Amazon Resource Name
   (ARN), replica Regions, and consistency mode to confirm that the tables are replicas in
   different Regions of one MRSC global table. Check that both VMs use the same item key.

   If either configuration or rollout fails, leave both VMs in standby and
   [recover the incomplete change](#recover-an-incomplete-change).

1. Restore `vm-a`'s recorded `standby_mode`. If it was `<none>`, delete the temporary setting:

   ```bash
   redis-di --context vm-a delete-setting standby_mode
   ```

   If it was `false`, run `redis-di --context vm-a set-setting standby_mode false` instead.

1. Verify that `vm-a` reports `leader` and that each expected pipeline resumes without errors.
   Keep `vm-b` in standby until this check succeeds. If the check fails, put `vm-a` back in
   standby and verify that its pipelines stop before correcting or rolling back the change.

1. Test the handover to `vm-b` before ending the maintenance window. For DR,
   [prepare the destination source](/content/integrate/redis-data-integration/installation/disaster-recovery/_index.md#choose-a-failover-mode)
   before enabling `vm-b`. Run `redis-di --context vm-b set-setting standby_mode false`
   to let it take part in leader election, then
   follow [Trigger a failover manually](/content/integrate/redis-data-integration/installation/ha-test.md#trigger-a-failover-manually)
   through the data delivery check. Confirm that `vm-b` reports `leader` and that a new
   source change reaches the target. Keep `vm-a` in standby until the next step.
   If the test fails, put both VMs in standby and
   [recover the incomplete change](#recover-an-incomplete-change).

1. If the test switched source databases, prepare the original source for capture before
   re-enabling `vm-a`. Restore both VMs' recorded `standby_mode` settings. Confirm that
   exactly one VM reports `leader` and the other reports `follower`. For automatic failover,
   verify that neither VM is in standby.

### Recover an incomplete change

Leave both VMs in standby while you correct a failed store or credential configuration.
If you roll back, reapply the complete old lease settings and credentials on **both** VMs,
then restart and check both operators before restoring either VM's recorded `standby_mode`.
Resume the intended leader first and verify its pipelines before you enable its peer.
Do not delete a lease object or item to force a takeover.

## Prepare your source databases

Before deploying a pipeline, you must configure each source database to enable CDC. See the
[Prepare source databases](/content/integrate/redis-data-integration/data-pipelines/prepare-dbs/_index.md)
section to learn how to do this. A pipeline can capture from more than one source database,
and you must prepare each one separately. See
[Multiple sources in one pipeline](/content/integrate/redis-data-integration/data-pipelines/multiple-sources.md) for more information.

## Deploy a pipeline

When the installation is complete, and you have prepared your source databases for CDC,
you are ready to start using RDI. See the guides on how to
[configure](/content/integrate/redis-data-integration/data-pipelines/_index.md) and
[deploy](/content/integrate/redis-data-integration/data-pipelines/deploy.md)
RDI pipelines for more information. You can also configure and deploy a pipeline
using [Redis Insight](/content/develop/tools/insight/_index.md). See
[RDI in Redis Insight](/content/develop/tools/insight/rdi-connector.md)
for full details on how to connect to RDI and deploy pipelines.

> [!NOTE]
> The [`redis-di` CLI](/content/integrate/redis-data-integration/reference/cli/_index.md)
> is bundled with the VM installer, so it is already available on the VM where RDI is installed. If you
> prefer to run it from your own laptop or desktop instead, you can
> [download it separately](/content/integrate/redis-data-integration/installation/install-k8s.md#download-the-rdi-cli)
> for your platform.

## Configure the Flink processor

RDI ships with two stream processor implementations: the *classic* processor and the
default [Apache Flink](https://flink.apache.org/)-based *Flink* processor.
See
[Stream processor implementations](/content/integrate/redis-data-integration/architecture/_index.md#stream-processor-implementations)
for an overview of the differences and
[Differences between the classic and Flink processors](/content/integrate/redis-data-integration/architecture/classic-vs-flink.md)
for a side-by-side comparison.

A pipeline runs on the Flink processor unless its `config.yaml` sets
[`processors.type`](/content/integrate/redis-data-integration/data-pipelines/pipeline-config.md#processors)
to `classic`. Fine-tune the Flink runtime
through the `processors.advanced` section of `config.yaml` (see the
[configuration reference](/content/integrate/redis-data-integration/reference/config-yaml-reference.md#processors)).

For migrating existing pipelines to the Flink processor, see
[Migrate from the classic processor to the Flink processor](/content/integrate/redis-data-integration/installation/migration-classic-to-flink.md).

## Move RDI to new VMs

You can move RDI to new VMs without deploying your pipelines again, such as before you upgrade to
an RDI version that no longer supports the operating system of your current VMs. Replace the RDI
instances one at a time. Each new instance connects to the same RDI database, and RDI restores
your pipelines on the new leader. If you run a single instance, you run two instances while you
replace it.

Restoring the pipelines requires RDI 1.19.1 or later on your current instances. If they run an
earlier version, first [upgrade them](/content/integrate/redis-data-integration/installation/upgrade.md)
on their current VMs. If they run a version earlier than RDI {{< rdi-version >}}, the new
instances also upgrade your pipelines, so review the steps that
[Upgrading RDI](/content/integrate/redis-data-integration/installation/upgrade.md) gives for your
version before you start.

Replace the followers first and the leader last, so that a new instance takes over the pipelines
from the leader. To find the leader, run
[`redis-di info`](/content/integrate/redis-data-integration/reference/cli/redis-di-info.md)
on each instance. RDI reports `Leader Election Mode: leader` on the leader. For each instance:

1.  On a new VM with a [supported operating system](#vm-installation-requirements), follow the
    [Installation steps](#installation-steps), and enter the details of the RDI database that your
    instances use. When the installer reports that the RDI database is in use by another RDI
    installation and that it is not empty, confirm both prompts.

    The new instance joins as a follower.

1.  [Set the secrets](/content/integrate/redis-data-integration/data-pipelines/deploy.md#set-secrets)
    of your pipelines on the new instance.

1.  [Uninstall RDI](#uninstall-rdi) on the old VM.

    If the old instance was the leader, a new instance takes over within two minutes. Run
    `redis-di info` on each new instance, and check that one of them reports
    `Leader Election Mode: leader`. On that instance, run
    [`redis-di describe`](/content/integrate/redis-data-integration/reference/cli/redis-di-describe.md)
    for each of your pipelines, and check that its components run without errors.

After you replace all instances, update the clients of the RDI API, such as Redis Insight and your
`redis-di` [contexts](/content/integrate/redis-data-integration/reference/cli/_index.md#contexts),
to connect to the new VMs. If the clients connect through a DNS name, update the DNS name to
resolve to the new VMs instead.

## Uninstall RDI

If you want to remove your RDI installation, go to the installation folder and run
the uninstall script as a privileged user:

```bash
sudo ./uninstall.sh
```

The script will ask if you are sure before proceeding:

```
This will uninstall RDI and its dependencies, are you sure? [y, N]
```

If you type anything other than "y" here, the script will abort without making any changes
to RDI or your source databases.
