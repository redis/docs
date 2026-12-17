---
LinkTitle: Prometheus & Grafana with Redis Cloud
Title: Prometheus and Grafana with Redis Cloud
alwaysopen: false
categories:
- docs
- integrate
- rc
description: Use Prometheus and Grafana to collect and visualize Redis Cloud metrics.
group: observability
summary: You can use Prometheus and Grafana to collect and visualize your Redis Cloud
  metrics.
type: integration
weight: 6
aliases:
    - /operate/rc/cloud-integrations/prometheus-integration
---

You can use Prometheus and Grafana to collect and visualize your Redis Cloud metrics.

- [Prometheus](https://prometheus.io/) is an open source systems monitoring and alerting toolkit that can scrape metrics from different sources.
- [Grafana](https://grafana.com/) is an open source metrics visualization tool that can process Prometheus data.

Redis Cloud exposes its metrics through a Prometheus endpoint. You can configure your Prometheus server to scrape metrics from your Redis Cloud subscription on port 8070.

The Redis Cloud Prometheus endpoint is exposed on Redis Cloud's internal network. To access this network, enable [VPC peering](/content/operate/rc/security/vpc-peering.md), [Private Service Connect](/content/operate/rc/security/private-service-connect.md), [AWS Transit Gateway](/content/operate/rc/security/aws-transit-gateway.md), or [AWS PrivateLink](/content/operate/rc/security/aws-privatelink.md). Private connectivity options are only available with Redis Cloud Pro. You cannot use Prometheus and Grafana with Redis Cloud Essentials.

  > [!NOTE]
  >   
  > The Prometheus endpoint's metrics cover all databases within a subscription. Any database added to or removed from the subscription is reflected automatically. 
  >
  >   

For more information on how Prometheus communicates with Redis Software clusters, see [Prometheus integration with Redis Software](/content/integrate/prometheus-with-redis-enterprise/_index.md).

## Quick start

You can quickly set up Prometheus and Grafana for testing using the Prometheus and Grafana Docker images. 

### Prerequisites

1. Create a [Redis Cloud Pro database](/content/operate/rc/databases/create-database/create-pro-database-new.md). 

1. Set up [VPC peering](/content/operate/rc/security/vpc-peering.md).

1. Get the Prometheus endpoint for your database from the [Redis Cloud console](/content/operate/rc/databases/monitor-performance.md#connect-to-prometheus).

    {{< embed-md "rc-get-prometheus-endpoint.md" >}}

1. Create an instance to run Prometheus and Grafana on the same cloud provider as your Redis Cloud subscription (for example, Amazon Web Services or Google Cloud). This instance must:
    - Exist in the same region as your Redis Cloud subscription.
    - Connect to the VPC subnet that is peered with your Redis Cloud subscription.
    - Allow outbound connections to port 8070, so that Prometheus can scrape the Redis Cloud server for data.
    - Allow inbound connections to port 9090 for Prometheus and port 3000 for Grafana.
    - Be located in one of the CIDR ranges of the RFC-1918 internal IP standard, which is comprised of three CIDR ranges:

        - 10.0.0.0/8
        - 172.16.0.0/12
        - 192.168.0.0/16
        
        The Prometheus endpoint is subject to a whitelist according to this standard.

### Set up Prometheus

To get started with custom monitoring with Prometheus on Docker:

1. Create a directory on the Prometheus instance called `prometheus` and create a `prometheus.yml` file in that directory.

1. Add the following contents to `prometheus.yml`. Replace `<prometheus_endpoint>` with the Prometheus endpoint.

    ```yml 
    global:
        scrape_interval: 15s
        evaluation_interval: 15s

        # Attach these labels to any time series or alerts when communicating with
        # external systems (federation, remote storage, Alertmanager).
        external_labels:
            monitor: "prometheus-stack-monitor"

    # Load and evaluate rules in this file every 'evaluation_interval' seconds.
    #rule_files:
    # - "first.rules"
    # - "second.rules"

    scrape_configs:
        # scrape Prometheus itself
      - job_name: prometheus
        scrape_interval: 10s
        scrape_timeout: 5s
        static_configs:
          - targets: ["localhost:9090"]

        # scrape Redis Cloud
      - job_name: redis-cloud
        scrape_interval: 30s
        scrape_timeout: 30s
        metrics_path: /  # For v2, use /v2
        scheme: https
        static_configs:
          - targets: ["<prometheus_endpoint>:8070"]
    ```

1. Create a `docker-compose.yml` file with instructions to set up the Prometheus and Grafana Docker images.

    ```yml
    version: '3'
    services:
        prometheus-server:
            image: prom/prometheus
            ports:
                - 9090:9090
            volumes:
                - ./prometheus/prometheus.yml:/etc/prometheus/prometheus.yml

        grafana-ui:
            image: grafana/grafana
            ports:
                - 3000:3000
            environment:
                - GF_SECURITY_ADMIN_PASSWORD=secret
            links:
                - prometheus-server:prometheus
    ```

1. To start the containers, run:

    ```sh
    $ docker compose up -d
    ```

1. To check that all the containers are up, run: `docker ps`
1. In your browser, sign in to Prometheus at `http://localhost:9090` to make sure the server is running.
1. Select **Status** and then **Targets** to check that Prometheus is collecting data from the Redis Cloud cluster.

    ![The Redis Software target showing that Prometheus is connected to the Redis Software Cluster.](/images/rs/prometheus-target.png)

    If Prometheus is connected to the cluster, you can type **node_up** in the Expression field on the Prometheus home page to see the cluster metrics.

See [Prometheus Metrics](/content/integrate/prometheus-with-redis-enterprise/prometheus-metrics-definitions.md) for a list of metrics that Prometheus collects from Redis Software clusters.

### Set up Grafana

Once the Prometheus and Grafana Docker containers are running, and Prometheus is connected to your Redis Cloud subscription, you can set up your Grafana dashboards.

1. Sign in to Grafana. If you installed Grafana with Docker, go to `http://localhost:3000` and sign in with:

    - Username: `admin`
    - Password: `secret`

1. In the Grafana configuration menu, select **Data Sources**.

1. Select **Add data source**.

1. Select **Prometheus** from the list of data source types.

    ![The Prometheus data source in the list of data sources on Grafana.](/images/rs/prometheus-datasource.png)

1. Enter the Prometheus configuration information:

    - Name: `redis-cloud`
    - URL: `http://prometheus-server:9090`
    - Access: `Server`

    ![The Prometheus connection form in Grafana.](/images/rc/prometheus-connection.png)

    > [!NOTE]
    > - If the network port is not accessible to the Grafana server, select the **Browser** option from the Access menu.
    > - In a testing environment, you can select **Skip TLS verification**.
    >
    >     

1. Add dashboards for your subscription and database metrics.
    To add preconfigured dashboards:
    1. In the Grafana dashboards menu, select **Manage**.
    1. Select **Import**.
    1. Add the [subscription status](https://grafana.com/grafana/dashboards/18406-subscription-status-dashboard/) and [database status](https://grafana.com/grafana/dashboards/18407-database-status-dashboard/) dashboards.

### Grafana dashboards for Redis Cloud

Redis publishes preconfigured dashboards for Redis Cloud and Grafana:

* The [subscription status dashboard](https://github.com/redis-field-engineering/redis-enterprise-observability/blob/main/grafana/dashboards/grafana_v9-11/cloud/basic/redis-cloud-subscription-dashboard_v9-11.json) provides an overview of your Redis Cloud subscriptions. It is also available on [Grafana Labs](https://grafana.com/grafana/dashboards/18406-subscription-status-dashboard/).
* The [database status dashboard](https://github.com/redis-field-engineering/redis-enterprise-observability/blob/main/grafana/dashboards/grafana_v9-11/cloud/basic/redis-cloud-database-dashboard_v9-11.json) displays specific database metrics, including latency, memory usage, ops/second, and key count. It is also available on [Grafana Labs](https://grafana.com/grafana/dashboards/18407-database-status-dashboard/).
* The [Active-Active dashboard](https://github.com/redis-field-engineering/redis-enterprise-observability/blob/main/grafana/dashboards/grafana_v9-11/cloud/basic/redis-cloud-active-active-dashboard_v9-11.json) displays metrics specific to [Active-Active databases](/content/operate/rc/databases/active-active/_index.md).

> [!NOTE]
> The database status dashboard requires the Infinity data source plugin. Install it from **Connections > Add new connection**, search for **Infinity**, and add it as a data source before importing the dashboard.

These dashboards are open source. For additional dashboard options, or to file an issue, see the [Redis Enterprise observability Github repository](https://github.com/redis-field-engineering/redis-enterprise-observability/tree/main/grafana).

For more information about configuring Grafana dashboards, see the [Grafana documentation](https://grafana.com/docs/).
