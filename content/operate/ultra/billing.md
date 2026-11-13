---
title: Billing
alwaysopen: false
categories:
- docs
- operate
- ultra
description: Add the payment method for your Redis Ultra databases.
linkTitle: Billing
weight: 50
---

The **Billing** page shows the payment method for Redis Ultra. Invoices, credits, and cost reports are in the Redis Cloud console. See [Billing and payments](/content/operate/rc/billing-and-payments/_index.md).

You need the billing permission to see the **Billing** page.

## Add a payment method

1. In the Ultra console, select **Billing** > **Add a payment method**.
1. If your account has no business address, enter it under **Business address**: **Country**, **State/Province**, **Address**, **City**, and **ZIP**.
1. Enter your **VAT/GST ID** if the console asks for one. It's required for Israel, optional for most other countries, and not shown for the United States.
1. Under **Billing address**, select **Same as business address**, or enter a different address.
1. Under **Credit card details**, enter the name on the card, the **Card number**, the **Expiration date**, and the **Security code (CVC)**.
1. Select **Save and create**.

<!-- TODO: The dialog says "You won't be charged for usage under the free tier." Confirm whether Redis Ultra has a free tier before documenting it. -->

To change the card, select **Manage in Redis Cloud**.

## Prices

The create and configuration pages show an estimated monthly and hourly price for each database.

<!-- TODO: Prices in the console are client-side estimates. Confirm what pricing information we can publish, and add it or link to it. -->
