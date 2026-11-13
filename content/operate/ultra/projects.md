---
title: Projects
alwaysopen: false
categories:
- docs
- operate
- ultra
description: Group your Redis Ultra databases into projects.
linkTitle: Projects
weight: 30
---

A project groups databases in your account. Every account has a default project, and your first database goes there unless you select another.

## Create a project

1. In the Ultra console, select **Projects** > **New project**.
1. Enter a **Name** of up to 64 characters. Project names are unique in your account, ignoring case.
1. Optional: enter a **Description**.
1. Select **Create project**.

To put a database in the project, select it as the **Project** when you [create the database](/content/operate/ultra/databases.md#create-a-database).

## View a project

Select **Projects**, then select a project. The project page lists its databases and AI services. Search them, or filter them by type and region.

## Change a project's settings

1. Select **Projects**, then select a project.
1. Select **Settings**.
1. Change the **Project name** or **Description**.
1. Select **Save changes**.

The settings page also shows the **Project ID**. To copy it, select **Copy project ID** in the field.

## Delete a project

You can delete a project that has no resources. You can't delete the account's default project, but you can rename it.

1. Delete the project's resources.
1. Select **Projects**, then select the project.
1. Select **Settings**.
1. Under **Danger zone**, type the project name to confirm, then delete the project.

<!-- TODO: Confirm the delete button label on the project settings page. -->
