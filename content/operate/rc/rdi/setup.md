---
Title: Prepare source database
aliases:
    - /operate/rc/databases/rdi/setup/
    - /operate/rc/databases/rdi/setup
alwaysopen: false
categories:
- docs
- operate
- rc
description: Prepare your source database, network setup, and database credentials for Data integration.
hideListLinks: true
weight: 3
---

## Prepare source database

Create the target Redis Cloud Pro database before starting the pipeline. See the [quickstart prerequisites](/content/operate/rc/rdi/quick-start.md#prerequisites).

Prepare every source database before adding it to a pipeline. Each source needs its own change data capture (CDC) configuration, connectivity, and credentials. See [Prerequisites](/content/operate/rc/rdi/_index.md#prerequisites) for a list of supported source databases and database versions.

See [Prepare source databases](/content/integrate/redis-data-integration/data-pipelines/prepare-dbs/_index.md) to find steps for your database type:
- [MongoDB Atlas](/content/integrate/redis-data-integration/data-pipelines/prepare-dbs/mongodb.md)
- [Snowflake](/content/integrate/redis-data-integration/data-pipelines/prepare-dbs/snowflake.md)
- [Supabase](#supabase)
- Hosted on an AWS EC2 instance:
    - [MySQL and mariaDB](/content/integrate/redis-data-integration/data-pipelines/prepare-dbs/my-sql-mariadb.md)
    - [Oracle](/content/integrate/redis-data-integration/data-pipelines/prepare-dbs/oracle/_index.md)
    - [SQL Server](/content/integrate/redis-data-integration/data-pipelines/prepare-dbs/sql-server.md)
    - [PostgreSQL](/content/integrate/redis-data-integration/data-pipelines/prepare-dbs/postgresql.md)
- Hosted on AWS RDS or AWS Aurora:
    - [AWS Aurora PostgreSQL and AWS RDS PostgreSQL](/content/integrate/redis-data-integration/data-pipelines/prepare-dbs/aws-aurora-rds/aws-aur-pgsql.md)
    - [AWS Aurora MySQL and AWS RDS MySQL](/content/integrate/redis-data-integration/data-pipelines/prepare-dbs/aws-aurora-rds/aws-aur-mysql.md)
    - [AWS RDS SQL Server](/content/integrate/redis-data-integration/data-pipelines/prepare-dbs/aws-aurora-rds/aws-rds-sqlserver.md)

See the [RDI architecture overview](/content/integrate/redis-data-integration/architecture/_index.md#overview) for more information about CDC.

### Run pipelines against the same source

Before deploying another pipeline that reads from the same source database, give its
collector a separate replication ID or slot. This also applies when old and new
pipelines run side by side during a migration.

In **Configure source**, under **Collector properties**, open **Edit advanced properties**
and set the property for your source type:

| Source type | Property | Value |
|:--|:--|:--|
| [MySQL or MariaDB](/content/integrate/redis-data-integration/data-pipelines/prepare-dbs/my-sql-mariadb.md#8-set-a-unique-collector-server-id) | `database.server.id` | An integer not used by the source server, its replicas, or another collector |
| [PostgreSQL, including Supabase](/content/integrate/redis-data-integration/data-pipelines/prepare-dbs/postgresql.md#use-a-separate-replication-slot-for-each-source) | `slot.name` | A slot name unique in the source PostgreSQL cluster, such as `rdi_pipeline_b` |

The default MySQL/MariaDB collector ID is `1`. The default PostgreSQL slot name is
`debezium`. Reusing these defaults can interrupt an existing pipeline. For PostgreSQL,
only one collector can use a slot at a time. Keep the existing pipeline's slot and
configure a different slot for the new pipeline before deploying it.

### PostgreSQL publications {#postgresql-publications}

For PostgreSQL sources, including databases hosted on EC2, Aurora/RDS, and Supabase,
[check replica identity](/content/integrate/redis-data-integration/data-pipelines/prepare-dbs/postgresql.md#check-replica-identity-and-choose-a-publication-mode)
before deploying. Selecting tables in the console does not narrow an existing
`FOR ALL TABLES` publication. That publication includes current and future tables, and
updates or deletes on any published table without replica identity can fail in your
application.

For a publication managed by your database administrator, create an explicit table list
as shown in the [PostgreSQL preparation guide](/content/integrate/redis-data-integration/data-pipelines/prepare-dbs/postgresql.md#choose-a-publication-mode).
In **Configure source**, under **Collector properties**, open **Edit advanced properties**
and enter these source properties:

| Property | Value |
|:--|:--|
| `publication.name` | The name of the publication created by your administrator |
| `publication.autocreate.mode` | `disabled` |

Keep the publication's table list aligned with the source's selected tables. With
`disabled`, RDI does not update the publication when you change the selection.

To let RDI create and manage a publication for selected tables, use `filtered` instead.
This requires [publication creation and table ownership permissions](/content/integrate/redis-data-integration/data-pipelines/prepare-dbs/postgresql.md#set-privileges-for-debezium-to-create-postgresql-publications-with-pgoutput).
Use a separate publication for each source with different table selections.

If a source already uses `FOR ALL TABLES`, follow
[Replace an existing all-tables publication](/content/integrate/redis-data-integration/data-pipelines/prepare-dbs/postgresql.md#replace-an-existing-all-tables-publication).
Changing the collector property alone does not convert that publication.

### Supabase {#supabase}

You can use a hosted [Supabase](https://supabase.com/) PostgreSQL database as
the source for an RDI pipeline on Redis Cloud. The integration was validated with
RDI 1.19.0 and hosted Supabase PostgreSQL 17.6.

First, follow the steps in [Prepare Supabase for RDI](/content/integrate/redis-data-integration/data-pipelines/prepare-dbs/supabase.md)
to create the database role, grant table access, account for Row Level
Security, and create a publication. Then complete the Redis Cloud-specific steps below.

> [!WARNING]
> Supabase AWS PrivateLink connectivity isn't supported. Supabase shares a
> Resource Configuration through AWS Resource Access Manager and requires a
> Resource-type VPC endpoint. This differs from the AWS PrivateLink
> endpoint-service connectivity supported by RDI on Redis Cloud, so you can skip
> [Set up AWS Private Link connectivity](#set-up-connectivity) and use the Supabase
> public direct database endpoint instead.

#### Configure public connectivity

Supabase logical replication requires the direct database endpoint. Don't use
a Supavisor transaction or session pooler endpoint.

The direct endpoint uses IPv6 by default, but RDI on Redis Cloud requires an
IPv4 endpoint, so you must enable the Supabase
[dedicated IPv4 add-on](https://supabase.com/docs/guides/platform/ipv4-address)
(you need a paid Supabase plan to do this).

When you create the RDI pipeline:

1. Select **PostgreSQL** as the source type.
1. Select **Public endpoint**.
1. Copy every **Redis Cloud outbound IP address** displayed by the setup flow.
1. In Supabase, open **Database settings** > **Network restrictions**.
1. Add every Redis Cloud outbound address as a `/32` CIDR.

If you recreate the RDI workspace, its outbound addresses can change. Add the
new addresses to Supabase before starting the replacement pipeline, and remove
the old addresses after the new connection succeeds.

#### Configure secrets

Follow the steps in [Share source database credentials](#share-source-database-credentials)
to create and share:

- A credentials secret containing the dedicated Supabase `username` and
  `password`.
- A plaintext CA certificate secret containing the certificate downloaded
  from Supabase **Database settings** > **SSL configuration**.

Encrypt both secrets with the customer-managed AWS KMS key configured for the
RDI workspace. Use the AWS region that contains your Redis Cloud subscription.

In the pipeline's **Secrets** section:

1. Enter the credentials secret ARN.
1. Select **TLS** under **Transit security**.
1. Enter the CA certificate secret ARN.
1. Select **Validate**.

RDI on Redis Cloud uses TLS and validates the Supabase CA certificate.

#### Configure the source

In the RDI pipeline setup flow, open the source configuration and enter the
following values:

| Field | Value |
|:--|:--|
| Source IP address / Hostname | `db.<project-ref>.supabase.co` |
| Port | `5432` |
| Database | `postgres` |

Under **Collector properties**, set:

| Property | Value |
|:--|:--|
| `plugin.name` | `pgoutput` |
| `publication.name` | `rdi_publication` |
| `publication.autocreate.mode` | `disabled` |
| `slot.name` | A unique value, such as `rdi_supabase` |

The publication name must match the publication you created in Supabase. Use a
unique replication slot name for each active pipeline connected to the
project.

Select **Test source**. After the test succeeds, select the schemas and tables
to capture and deploy the pipeline.

#### Monitor the pipeline

After deployment:

1. Confirm the initial snapshot reaches zero pending and rejected records.
1. Insert, update, and delete test records in Supabase.
1. Confirm the corresponding counters increase in the pipeline metrics.

Supabase logical replication slots retain write-ahead log (WAL) while the
pipeline is stopped. Follow the steps in
[Monitor replication slots](/content/integrate/redis-data-integration/data-pipelines/prepare-dbs/supabase.md#7-monitor-replication-slots)
to monitor retained WAL and prepare for Supabase PostgreSQL upgrades.

## Get cluster account ID

Before you can set up your source connectivity and secrets, you need the AWS Account ID for your Redis Cloud cluster so that you can give it access to your connectivity and secrets. 

1. On the [Redis Cloud console](https://cloud.redis.io/), open your target database's **Data Integration** tab.
1. Select **Add pipeline**, or resume an existing draft. To add a source to a running pipeline, select **Add source** on its **Dashboard**.

    ![The Add pipeline control is available while the workspace is being created.](/images/rc/rdi/rdi-workspace-add-pipeline.png)
    {width="80%"}

1. For a new pipeline, enter its name in the **Create new pipeline** dialog and select **Create pipeline**. See [Name the pipeline](/content/operate/rc/rdi/define.md#name-the-pipeline) for the naming rules.
1. Complete **Settings**, including the target database, and select **Continue**.
1. In **Add sources**, select the source type and enter a unique **Source name**. This name identifies the source in the pipeline configuration and transformation jobs. See [Add sources](/content/operate/rc/rdi/define.md#pipeline-setup) for naming rules.
1. Select **Continue** to open **Configure source**.
1. Under **Source connectivity**, copy the **Role ARN** and extract its AWS account ID.

    ![The source connectivity Role ARN and availability zones.](/images/rc/rdi/rdi-setup-connectivity-arn.png)
    {width="80%"}

    The account ID is the number after `arn:aws:iam::`. For example, `arn:aws:iam::123456789012:role/redis-data-pipeline` contains account ID `123456789012`.

1. For a source using **Public Endpoint**, also copy the Redis Cloud outbound IP address to add to the source database's allowlist.
1. Select **Save & exit** to return to setup after preparing connectivity and secrets.

Repeat the preparation for each source. Keep track of which endpoint service and secrets belong to each source; configuring one source does not configure the others.

## Set up AWS Private Link connectivity {#set-up-connectivity}

> [!NOTE]
> If your source database is accessible via a public endpoint and you want to use public connectivity for your data pipeline, proceed to [Share source database credentials](#share-source-database-credentials). 

If your source database is not accessible via a public endpoint, you need to set up an endpoint service through AWS PrivateLink to be able to connect to it. For how traffic flows over PrivateLink, how to connect to an on-premises database over AWS Direct Connect, and how to keep the connection available during failover, see the [AWS PrivateLink reference](/content/operate/rc/rdi/networking/aws-privatelink.md).

Choose the diagram and instructions for your source database:

- Database hosted on an AWS EC2 instance:

    ![The network setup for a database hosted on an AWS EC2 instance.](/images/rc/rdi/rdi-setup-diagram-ec2.png)
    {width="80%"}

- Database hosted on AWS RDS or AWS Aurora:

    ![RDI connects to the RDS or Aurora writer through PrivateLink and an internal network load balancer. Lambda updates the target IP address after an RDS event.](/images/rc/rdi/rdi-setup-diagram-aurora-lambda.svg)
    {width="100%"}

    Solid arrows show database connections. Dashed arrows show how Lambda updates the target group when the database address changes. Lambda does not carry database traffic.

Select the steps for your database setup.

{{< multitabs id="rdi-cloud-connectivity"
      tab1="EC2 instance"
      tab2="AWS RDS or Aurora"
      tab3="MongoDB Atlas" >}}

To set up PrivateLink for a database hosted on an EC2 instance:

1. [Create a network load balancer](#create-network-load-balancer-ec2) that will route incoming TCP connections to your database.
1. [Create an endpoint service](#create-endpoint-service-ec2) through AWS PrivateLink.

### Create network load balancer {#create-network-load-balancer-ec2}

In the [AWS Management Console](https://console.aws.amazon.com/), use the **Services** menu to locate and select **Compute** > **EC2**. [Create a network load balancer](https://docs.aws.amazon.com/elasticloadbalancing/latest/network/create-network-load-balancer.html#configure-load-balancer) with the following settings:

1. In **Basic configuration**: 
    - **Scheme**: Select **Internal**.
    - **Load balancer IP address type**: Select **IPv4**.
1. In **Network mapping**, select the VPC and availability zone associated with your source database.
1. Create a security group for the network load balancer in the source database VPC:
    - **Inbound rules**: Leave empty. You will disable inbound rule checks for PrivateLink traffic in a later step.
    - **Outbound rules**: Allow TCP to the database security group on the database port (`5432` for PostgreSQL unless you configured another port).
1. In the load balancer settings, select this group under **Security groups**.
1. In **Listeners and routing**: 
    1. Select **Create target group** to [create a target group](https://docs.aws.amazon.com/elasticloadbalancing/latest/network/create-target-group.html) with the following settings:
        1. In **Specify group details**:
            - **Target type**: Select **Instances**.
            - **Protocol : Port**: Select **TCP**, and then enter the database port (`5432` for PostgreSQL unless you configured another port).
            - The **IP address type** and **VPC** should be selected already and match the VPC you selected earlier.
        1. In **Health checks**, select **TCP** and use the traffic port.
        1. In **Register targets**, select the EC2 instance that runs your source database, enter the port, and select **Include as pending below**. Then, select **Create target group** to create your target group. Return to **Listeners and routing** in the Network Load Balancer setup.
    1. Set the following **Listener** properties:
        - **Protocol**: Select **TCP**.
        - **Port**: Enter your source database's port (`5432` for PostgreSQL unless you configured another port), matching the target group.
        - **Default action**: Select the target group you created in the previous step.
1. Review the network load balancer settings, and then select **Create load balancer** to continue.
1. After the network load balancer is active, select **Security**. 

    Select **Edit**, deselect **Enforce inbound rules on PrivateLink traffic**, and select **Save changes**. This allows accepted PrivateLink connections through the load balancer without an inbound CIDR rule. Configure allowed principals and connection acceptance in the endpoint service steps that follow.

1. Open the security group attached to your source database.
1. Select **Edit inbound rules**, then **Add rule** to add a rule with the following settings:
    - **Type**: Select **Custom TCP**.
    - **Port range**: Enter the database port (`5432` for PostgreSQL unless you configured another port).
    - **Source**: Select the network load balancer security group ID. This rule allows both database connections and the TCP health checks configured on the same port.
    Select **Save rules** to save your changes.
1. Return to the network load balancer and select **Actions** > **Edit Load Balancer Attributes**.
    - Under **Load balancer targets selection policy** select **Enable cross-zone load balancing**.
    Click the **Save Changes** button.

### Create endpoint service {#create-endpoint-service-ec2}

In the [AWS Management Console](https://console.aws.amazon.com/), use the **Services** menu to locate and select **Networking & Content Delivery** > **VPC**. There, select **PrivateLink and Lattice** > **Endpoint services**. [Create an endpoint service](https://docs.aws.amazon.com/vpc/latest/privatelink/create-endpoint-service.html) with the following settings:

1. In **Available load balancers**, select the [network load balancer](#create-network-load-balancer-ec2) you created.
1. In **Additional settings**, choose the following settings:
    - **Require acceptance for endpoint**: Select **Acceptance required**.
    - **Supported IP address types**: Select **IPv4**.
1. Select **Create** to create the endpoint service.

After you create the endpoint service, you need to add Redis Cloud as an Allowed Principal on your [endpoint service VPC permissions](https://docs.aws.amazon.com/vpc/latest/privatelink/configure-endpoint-service.html#add-remove-permissions). 

1. In the Redis Cloud Console, copy the Amazon Resource Name (ARN) provided in the **Setup connectivity** section.
1. Return to the endpoint service list on the [Amazon VPC console](https://console.aws.amazon.com/vpc/). Select the endpoint service you just created.
1. Navigate to **Allow principals** tab.
1. Add the Redis Cloud ARN you copied and choose **Allow principals**.
1. Save the service name for later. 

For more details on AWS PrivateLink, see [Share your services through AWS PrivateLink](https://docs.aws.amazon.com/vpc/latest/privatelink/privatelink-share-your-services.html).

--tab-sep--

Connect the network load balancer (NLB) directly to your RDS or Aurora database. The database address can change after failover or maintenance. We recommend using the Lambda function to keep the NLB target group up to date.

1. [Create a network load balancer](#create-network-load-balancer-rds) that forwards TCP connections to your database.
1. [Create an endpoint service](#create-endpoint-service-rds) through AWS PrivateLink.
1. [Set up the Lambda function](#setup-lambda-function) to update the target group when the database address changes.

> [!NOTE]
> RDS Proxy is not recommended for RDI and does not support PostgreSQL logical replication. If you need this alternative for a compatible database, see the [RDS Proxy setup guide](/content/operate/rc/rdi/rds-proxy.md).

### Create network load balancer {#create-network-load-balancer-rds}

In the [AWS Management Console](https://console.aws.amazon.com/), use the **Services** menu to locate and select **Compute** > **EC2**. [Create a network load balancer](https://docs.aws.amazon.com/elasticloadbalancing/latest/network/create-network-load-balancer.html#configure-load-balancer) with the following settings:

1. In **Basic configuration**:
    - **Scheme**: Select **Internal**.
    - **Load balancer IP address type**: Select **IPv4**.
1. In **Network mapping**, select the VPC and availability zone associated with your source database.
1. Create a security group for the network load balancer in the source database VPC:
    - **Inbound rules**: Leave empty. You will disable inbound rule checks for PrivateLink traffic in a later step.
    - **Outbound rules**: Allow TCP to the database security group on the database port (`5432` for PostgreSQL unless you configured another port).
1. In the load balancer settings, select this group under **Security groups**.
1. In **Listeners and routing**:
    1. Select **Create target group** to [create a target group](https://docs.aws.amazon.com/elasticloadbalancing/latest/network/create-target-group.html) with the following settings:
        1. In **Specify group details**:
            - **Target type**: Select **IP Addresses**.
            - **Protocol : Port**: Select **TCP**, and then enter the database port (`5432` for PostgreSQL unless you configured another port).
            - The **IP address type** and **VPC** should be selected already and match the VPC you selected earlier.
        1. In **Health checks**, select **TCP** and use the traffic port.
        1. In **Register targets**, enter the currently resolved private IPv4 address of your database, enter the port, and select **Include as pending below**. Then, select **Create target group** to create your target group. Return to **Listeners and routing** in the Network Load Balancer setup.

            To get the current private IPv4 address of your database, run the following command on an EC2 instance in the same VPC as the database:
            ```sh
            $ nslookup <database-endpoint>
            ```
            Replace `<database-endpoint>` with the writer endpoint of your RDS or Aurora database. The address can change after failover or maintenance. [Configure the existing failover Lambda](#setup-lambda-function) to update the target group when the writer address changes.
    1. Set the following **Listener** properties:
        - **Protocol**: Select **TCP**.
        - **Port**: Enter your source database's port (`5432` for PostgreSQL unless you configured another port), matching the target group.
        - **Default action**: Select the target group you created in the previous step.
1. Review the network load balancer settings, and then select **Create load balancer** to continue.
1. After the network load balancer is active, select **Security**.

    Select **Edit**, deselect **Enforce inbound rules on PrivateLink traffic**, and select **Save changes**. This allows accepted PrivateLink connections through the load balancer without an inbound CIDR rule. Configure allowed principals and connection acceptance in the endpoint service steps that follow.

1. Open the security group attached to your source database.

1. Select **Edit inbound rules**, then **Add rule** to add a rule with the following settings:
    - **Type**: Select **Custom TCP**.
    - **Port range**: Enter the database port (`5432` for PostgreSQL unless you configured another port).
    - **Source**: Select the network load balancer security group ID. This rule allows both database connections and the TCP health checks configured on the same port.
    Select **Save rules** to save your changes.
1. Return to the network load balancer and select **Actions** > **Edit Load Balancer Attributes**.
    - Under **Load balancer targets selection policy** select **Enable cross-zone load balancing**.
    Click the **Save Changes** button.

### Create endpoint service {#create-endpoint-service-rds}

In the [AWS Management Console](https://console.aws.amazon.com/), use the **Services** menu to locate and select **Networking & Content Delivery** > **VPC**. There, select **PrivateLink and Lattice** > **Endpoint services**. [Create an endpoint service](https://docs.aws.amazon.com/vpc/latest/privatelink/create-endpoint-service.html) with the following settings:

1. In **Available load balancers**, select the [network load balancer](#create-network-load-balancer-rds) you created.
1. In **Additional settings**, choose the following settings:
    - **Require acceptance for endpoint**: Select **Acceptance required**.
    - **Supported IP address types**: Select **IPv4**.
1. Select **Create** to create the endpoint service.

After you create the endpoint service, you need to add Redis Cloud as an Allowed Principal on your [endpoint service VPC permissions](https://docs.aws.amazon.com/vpc/latest/privatelink/configure-endpoint-service.html#add-remove-permissions). 

1. In the Redis Cloud Console, copy the Amazon Resource Name (ARN) provided in the **Setup connectivity** section.
1. Return to the endpoint service list on the [Amazon VPC console](https://console.aws.amazon.com/vpc/). Select the endpoint service you just created.
1. Navigate to **Allow principals** tab.
1. Add the Redis Cloud ARN you copied and choose **Allow principals**.
1. Save the service name for later. 

For more details on AWS PrivateLink, see [Share your services through AWS PrivateLink](https://docs.aws.amazon.com/vpc/latest/privatelink/privatelink-share-your-services.html).

### Set up Lambda to update database addresses {#setup-lambda-function}

> [!NOTE]
> The Lambda function is optional but recommended for production. Without it, you must update the target group yourself when the database address changes.

RDS sends event notifications through Amazon Simple Notification Service (SNS). SNS invokes the Lambda function. Lambda looks up the current writer address using the Domain Name System (DNS) and updates the NLB target group. RDI can reconnect after the new database target is ready.

#### Option 1: Use the Redis Terraform module

Redis provides a ready-to-use Terraform module that automates the Lambda function deployment. This is the recommended approach.

##### Prerequisites

- [Terraform](https://developer.hashicorp.com/terraform/tutorials/aws-get-started/install-cli) >= 1.5.7
- [AWS CLI](https://aws.amazon.com/cli/) configured with credentials
- The ARNs from the Network Load Balancer and Endpoint Service you created in the previous steps

##### Required variables

Before deploying the Lambda module, gather the following information:

| Variable | Description | Where to find it |
|----------|-------------|------------------|
| `identifier` | A unique name for the Lambda resources | Choose a descriptive name (e.g., `rdi-failover-handler`) |
| `db_endpoint` | Your RDS cluster or instance endpoint | AWS Console → RDS → Your database → Connectivity |
| `db_port` | Your database port | AWS Console → RDS → Your database → Connectivity (default: `5432` for PostgreSQL, `3306` for MySQL, `1433` for SQL Server) |
| `elb_tg_arn` | The NLB Target Group ARN | AWS Console → EC2 → Target Groups → Your target group |
| `rds_arn` | The RDS cluster or instance ARN | AWS Console → RDS → Your database → Configuration |
| `rds_cluster_identifier` | The RDS cluster identifier | AWS Console → RDS → Your cluster name |

##### Deploy the Lambda module

1. Clone the Redis cloud automation repository:

    ```bash
    git clone https://github.com/redis/rdi-cloud-automation.git
    cd rdi-cloud-automation/modules/aws-rds-lambda
    ```

1. Create a `terraform.tfvars` file with your configuration:

    ```hcl
    identifier             = "rdi-failover-handler"
    db_endpoint            = "your-cluster.cluster-xxxxxxxxx.us-east-1.rds.amazonaws.com"
    db_port                = 5432
    elb_tg_arn             = "arn:aws:elasticloadbalancing:us-east-1:123456789012:targetgroup/your-tg/xxxxxxxxx"
    rds_arn                = "arn:aws:rds:us-east-1:123456789012:cluster:your-cluster"
    rds_cluster_identifier = "your-cluster"
    ```

1. Initialize and apply Terraform:

    ```bash
    terraform init
    terraform apply
    ```

##### How the Lambda function works

The deployed Lambda function:

1. **Monitors RDS events**: Subscribes to RDS failover events via SNS
1. **Detects failover**: When a failover occurs, RDS triggers an SNS notification
1. **Resolves new IP**: The Lambda function queries DNS to get the new primary's IP address
1. **Updates NLB target**: Automatically updates the NLB Target Group with the new IP

This process typically completes within 30-60 seconds for Aurora, or 60-120 seconds for standard RDS.

##### Verify the deployment

After deployment, verify the Lambda function is configured correctly:

1. Check the Lambda function in AWS Console → Lambda → Functions
1. Verify the environment variables are set correctly:
    - `Cluster_EndPoint`: Your RDS endpoint
    - `RDS_Port`: Your database port
    - `NLB_TG_ARN`: Your NLB Target Group ARN
1. Check the SNS subscription in AWS Console → SNS → Subscriptions

#### Option 2: Full infrastructure deployment

For new deployments, Redis provides a complete Terraform example that deploys the entire infrastructure including the RDS database, NLB, PrivateLink, and Lambda function.

See the [AWS RDS PrivateLink Failover Example](https://github.com/redis/rdi-cloud-automation/tree/main/examples/aws-rds-privatelink-failover) for:

- Multi-engine support (PostgreSQL, MySQL, SQL Server)
- Automatic CDC user creation
- Complete VPC and networking setup
- Lambda-based failover handling

#### Option 3: Manual Lambda setup

For custom implementations, refer to the AWS documentation:
[Access Amazon RDS across VPCs using AWS PrivateLink and Network Load Balancer](https://aws.amazon.com/blogs/database/access-amazon-rds-across-vpcs-using-aws-privatelink-and-network-load-balancer/)

--tab-sep--

To set up Private Link for a MongoDB Atlas source database:

MongoDB Atlas manages its own endpoint service. The flow is a two-way handshake — you get an endpoint service ID from Atlas, give it to Redis Cloud, and then take the VPC Endpoint ID that Redis Cloud returns back to Atlas to complete the connection.

> [!NOTE]
> Create the Atlas private endpoint in the same AWS region as your Redis Cloud target database.

### Create a private endpoint in MongoDB Atlas

1. In the [MongoDB Atlas UI](https://cloud.mongodb.com/), go to **Security** > **Network Access**.
1. Select the **Private Endpoint** tab, then select **Dedicated Cluster**.
1. Select **Add Private Endpoint**.
    - Select **AWS** as the cloud provider.
    - Select the AWS region that matches your Redis Cloud target database.
    - Select **Next**.
1. Atlas displays an **Endpoint Service ID** (for example, `vpce-svc-xxxxxxxxxxxxxxxxx`). Copy this value.

### Register the endpoint service with Redis Cloud

1. In the Redis Cloud console, in the pipeline creation flow, go to the **Source connectivity** step.
1. In the **Private Link service name** field, paste the Endpoint Service ID you copied from Atlas.
1. Redis Cloud creates a VPC endpoint and displays a **VPC Endpoint ID** (for example, `vpce-xxxxxxxxxxxxxxxxx`). Copy this value.

### Complete the connection in MongoDB Atlas

1. Return to the **Add Private Endpoint** page in the Atlas UI. In the **Your VPC Endpoint ID** field, enter the VPC Endpoint ID you copied from the Redis Cloud console. Select **Create**.
1. Wait for the endpoint status to show as **Available**. This can take a few minutes.
1. In the Atlas UI, go to your cluster and select **Connect** > **Private Endpoint**.
1. Choose the private endpoint you just registered (the `vpce-` ID you entered above).
1. Choose a connection method, then select **Shell**.
1. Copy the connection string shown.

    > [!NOTE]
    > Copy the connection string from the **Private Endpoint** connection method only. The standard connection string does not route traffic through the private endpoint.

### Finish pipeline setup

1. Return to the Redis Cloud pipeline creation flow and paste the connection string into the **Source configuration** section.

{{< /multitabs >}}

## Share source database credentials

Share the credentials and certificates for each source through AWS Secrets Manager. Enter the matching secret ARNs when you configure that source in the console.

To do this, you need to:
1. [Create an encryption key](#create-encryption-key) using AWS Key Management Service with the right permissions.
1. [Create secrets](#create-database-credentials-secrets) containing the source database credentials encrypted using that key.

### Create encryption key

In the [AWS Management Console](https://console.aws.amazon.com/), use the **Services** menu to locate and select **Security, Identity, and Compliance** > **Key Management Service**. [Create an encryption key](https://docs.aws.amazon.com/kms/latest/developerguide/create-symmetric-cmk.html) with the following settings:

1. In **Step 1 - Configure key**:
    - **Key type**: Select **Symmetric**.
    - **Key usage**: Select **Encrypt and decrypt**.
    - Under **Advanced options**, set the following:
        - **Key material origin**: Select **KMS - recommended**.
        - **Regionality**: Select **Single-Region key**.
1. In **Step 2 - Add labels**, add an alias and description for the key.
1. In **Step 3 - Define key administrative permissions**, under **Key deletion**, select **Allow key administrators to delete this key**.
1. In **Step 4 - Define key usage permissions**, under **Other AWS accounts**, select **Add another AWS account**. Enter the AWS account ID for the Redis Cloud cluster that you saved earlier.

Review the key policy and key settings, and then select **Finish** to create the key.

### Create database credentials secrets

To let Redis Cloud access your source database, you need to create AWS secrets for the source database's credentials and certificates. 

The required secrets depend on your source database's security configuration. The following table shows the required secrets for each configuration:

| Security configuration | Required secrets |
| :-- | :-- |
| Username and password only | <ul><li>Credentials secret (username and password for the RDI pipeline user)</li></ul> |
| Username and key pair only *(Snowflake source databases only)* | <ul><li>Credentials secret (username for the RDI pipeline user)</li><li>Private key secret</li></ul> |
| TLS connection | <ul><li>Credentials secret (username and password for the RDI pipeline user)</li><li>CA Certificate secret (server certificate)</li></ul> |
| mTLS connection | <ul><li>Credentials secret (username and password for the RDI pipeline user)</li><li>CA Certificate secret (server certificate)</li><li>Client certificate secret</li><li>Client key secret</li></ul> |
| mTLS connection with client key passphrase | <ul><li>Credentials secret (username and password for the RDI pipeline user)</li><li>CA Certificate secret (server certificate)</li><li>Client certificate secret</li><li>Client key secret</li><li>Client key passphrase secret</li></ul> |

> [!NOTE]
> {{< embed-md "rdi-tls-secrets.md" >}}

Select a tab to learn how to create the required secret.

{{< multitabs id="rdi-cloud-secrets"
      tab1="Credentials secret"
      tab2="CA Certificate secret"
      tab3="Client certificate secret"
      tab4="Client key secret"
      tab5="Client key passphrase secret"
      tab6="Private key secret" >}}

In the [AWS Management Console](https://console.aws.amazon.com/), use the **Services** menu to locate and select **Security, Identity, and Compliance** > **Secrets Manager**. [Create a secret](https://docs.aws.amazon.com/secretsmanager/latest/userguide/create_secret.html) of type **Other type of secret** with the following settings:

- **Key/value pairs**: Enter the following key/value pairs.

    - `username`: Database username for the RDI pipeline user
    - `password`: Database password for the RDI pipeline user

    > [!NOTE]
    > Snowflake source databases that use user/key pair authentication should only enter the `username` for the database.

{{< embed-md "rc-rdi-secrets-encryption-permissions.md" >}}

--tab-sep--

In the [AWS Management Console](https://console.aws.amazon.com/), use the **Services** menu to locate and select **Security, Identity, and Compliance** > **Secrets Manager**. [Create a secret](https://docs.aws.amazon.com/secretsmanager/latest/userguide/create_secret.html) of type **Other type of secret** with the following settings:

- **Key/value pairs**: Select **Plaintext** and enter the server certificate.

{{< embed-md "rc-rdi-secrets-encryption-permissions.md" >}}

--tab-sep--

In the [AWS Management Console](https://console.aws.amazon.com/), use the **Services** menu to locate and select **Security, Identity, and Compliance** > **Secrets Manager**. [Create a secret](https://docs.aws.amazon.com/secretsmanager/latest/userguide/create_secret.html) of type **Other type of secret** with the following settings:

- **Key/value pairs**: Select **Plaintext** and enter the client certificate.

{{< embed-md "rc-rdi-secrets-encryption-permissions.md" >}}

--tab-sep--

Use the [AWS CLI create-secret command](https://docs.aws.amazon.com/cli/latest/reference/secretsmanager/create-secret.html) or the [AWS CreateSecret API endpoint](https://docs.aws.amazon.com/secretsmanager/latest/apireference/API_CreateSecret.html) to create a binary secret containing the client key.

For example, using the AWS CLI, run the following command:

```sh
aws secretsmanager create-secret \
    --name <secret-name> \
    --secret-binary fileb://<path-to-client-key> \
    --kms-key-id <encryption-key-arn> 
```

Where:
- `<secret-name>` - Name of the secret
- `<path-to-client-key>` - Path to the client key file
- `<encryption-key-arn>` - ARN of the [encryption key](#create-encryption-key) you created earlier

After you create the secret, you need to add permissions to allow the data pipeline to access it. 

In the [AWS Management Console](https://console.aws.amazon.com/), use the **Services** menu to locate and select **Security, Identity, and Compliance** > **Secrets Manager**. Select the private key secret you just created and then select **Edit permissions**. 

Add the following permissions to your secret. Replace `<AWS ACCOUNT ID>` with the AWS account ID for the Redis Cloud cluster that you saved earlier.

{{< embed-md "rc-rdi-secrets-permissions.md" >}}

--tab-sep--

In the [AWS Management Console](https://console.aws.amazon.com/), use the **Services** menu to locate and select **Security, Identity, and Compliance** > **Secrets Manager**. [Create a secret](https://docs.aws.amazon.com/secretsmanager/latest/userguide/create_secret.html) of type **Other type of secret** with the following settings:

- **Key/value pairs**: Select **Plaintext** and enter the client key passphrase.

{{< embed-md "rc-rdi-secrets-encryption-permissions.md" >}}

--tab-sep--

This secret is required for Snowflake source databases that use key-pair authentication.

In the [AWS Management Console](https://console.aws.amazon.com/), use the **Services** menu to locate and select **Security, Identity, and Compliance** > **Secrets Manager**. [Create a secret](https://docs.aws.amazon.com/secretsmanager/latest/userguide/create_secret.html) of type **Other type of secret** with the following settings:

- **Key/value pairs**: Select **Plaintext** and enter the private key in plain text PEM format.

{{< embed-md "rc-rdi-secrets-encryption-permissions.md" >}}

{{< /multitabs >}}

## Next steps

After you have prepared connectivity and credentials for each source, resume your pipeline draft from the workspace and complete **Configure source**. Continue with [Create data pipeline](/content/operate/rc/rdi/define.md).
