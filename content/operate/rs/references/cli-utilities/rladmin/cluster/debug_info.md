---
Title: rladmin cluster debug_info
alwaysopen: false
categories:
- docs
- operate
- rs
description: Creates a support package.
headerRange: '[1-2]'
linkTitle: debug_info
tags:
- configured
toc: 'true'
weight: $weight
---

Downloads a support package to the specified path. If you do not specify a path, it downloads the package to the default path specified in the cluster configuration file.

```sh
rladmin cluster debug_info
        [ node <ID> ]
        [ size <size> ]
        [ path <path> ]
        [ fqdn ]
```

### Parameters

| Parameter | Type/Value | Description |
|-----------|------------|-------------|
| node | integer | Downloads a support package for the specified node |
| size | memory size (bytes, KB, MB, or GB) | Splits the support package into parts of at most the specified size, for example `size 50MB`. A number without a unit is read as MB. Parts are named `debuginfo.<timestamp>.00.tar.gz`, `debuginfo.<timestamp>.01.tar.gz`, and so on. To rebuild the package, concatenate the parts in order, for example `cat debuginfo.<timestamp>.*.tar.gz > debuginfo.<timestamp>.tar.gz` (as of Redis Software version 8.2.0) |
| path | filepath | Specifies the location where the support package should download |
| fqdn | | Includes the cluster's fully qualified domain name (FQDN) in the support package file name, for example `debuginfo.<cluster-fqdn>.<timestamp>.tar.gz` (as of Redis Software version 8.2.6) |

### Returns

Reports the progress of the support package download.

### Example

```sh
$ rladmin cluster debug_info node 1
Preparing the debug info files package
Downloading...
[==================================================]
Downloading complete. File /tmp/debuginfo.20220511-215637.node-1.tar.gz is saved.
```
