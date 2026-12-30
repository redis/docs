---
categories:
- docs
- operate
- stack
- oss
description: Redis TLS support
linkTitle: TLS
title: TLS
aliases:
- /management/security/encryption/
weight: 1
---

SSL/TLS is supported by Redis starting with version 6 as an optional feature
that needs to be enabled at compile time.

## Getting Started

### Building

To build with TLS support you'll need OpenSSL development libraries (e.g.
`libssl-dev` on Debian/Ubuntu).

Build Redis with the following command:

```sh
make BUILD_TLS=yes
```

### Tests

To run Redis test suite with TLS, you'll need TLS support for TCL (i.e.
`tcl-tls` package on Debian/Ubuntu).

1. Run `./utils/gen-test-certs.sh` to generate a root CA and a server
   certificate.

2. Run `./runtest --tls` or `./runtest-cluster --tls` to run Redis and Redis
   Cluster tests in TLS mode.

### Running manually

To manually run a Redis server with TLS mode (assuming `gen-test-certs.sh` was
invoked so sample certificates/keys are available):

    ./src/redis-server --tls-port 6379 --port 0 \
        --tls-cert-file ./tests/tls/redis.crt \
        --tls-key-file ./tests/tls/redis.key \
        --tls-ca-cert-file ./tests/tls/ca.crt

To connect to this Redis server with `redis-cli`:

    ./src/redis-cli --tls \
        --cert ./tests/tls/redis.crt \
        --key ./tests/tls/redis.key \
        --cacert ./tests/tls/ca.crt

### Certificate configuration

In order to support TLS, Redis must be configured with a X.509 certificate and a
private key. In addition, it is necessary to specify a CA certificate bundle
file or path to be used as a trusted root when validating certificates. To
support DH based ciphers, a DH params file can also be configured. For example:

```
tls-cert-file /path/to/redis.crt
tls-key-file /path/to/redis.key
tls-ca-cert-file /path/to/ca.crt
tls-dh-params-file /path/to/redis.dh
```

### TLS listening port

The `tls-port` configuration directive enables accepting SSL/TLS connections on
the specified port. This is **in addition** to listening on `port` for TCP
connections, so it is possible to access Redis on different ports using TLS and
non-TLS connections simultaneously.

You may specify `port 0` to disable the non-TLS port completely. To enable only
TLS on the default Redis port, use:

```
port 0
tls-port 6379
```

### Client certificate authentication

By default, Redis uses mutual TLS and requires clients to authenticate with a
valid certificate (authenticated against trusted root CAs specified by
`ca-cert-file` or `ca-cert-dir`).

You may use `tls-auth-clients no` to disable client authentication.

### Replication

A Redis master server handles connecting clients and replica servers in the same
way, so the above `tls-port` and `tls-auth-clients` directives apply to
replication links as well.

On the replica server side, it is necessary to specify `tls-replication yes` to
use TLS for outgoing connections to the master.

### Cluster

When Redis Cluster is used, use `tls-cluster yes` in order to enable TLS for the
cluster bus and cross-node connections.

### Sentinel

Sentinel inherits its networking configuration from the common Redis
configuration, so all of the above applies to Sentinel as well.

When connecting to master servers, Sentinel will use the `tls-replication`
directive to determine if a TLS or non-TLS connection is required.

In addition, the very same `tls-replication` directive will determine whether Sentinel's
port, that accepts connections from other Sentinels, will support TLS as well. That is,
Sentinel will be configured with `tls-port` if and only if `tls-replication` is enabled. 

### TLS groups

Starting with Redis 8.12, the `tls-groups` configuration directive controls the named
groups (key exchange groups, such as elliptic curves) that Redis offers and accepts during
the TLS handshake. Set it to a colon-separated list, in order of preference from highest to
lowest:

```
tls-groups X25519:prime256v1
```

Redis passes the value to OpenSSL unchanged, so any group name that the linked OpenSSL
build accepts is valid. See the `SSL_CTX_set1_groups_list(3ssl)` manpage for the syntax.
When `tls-groups` is unset, OpenSSL uses its default list.

The setting applies to incoming client connections and to the outgoing connections Redis
makes for replication, cluster, and other server-to-server links. Both sides of a connection
must share at least one group, or the handshake fails.

You can change `tls-groups` at runtime with `CONFIG SET`. When TLS is enabled and OpenSSL
rejects a group name, the command fails and the previous setting stays in effect. Set it to
an empty string to return to the OpenSSL default. Starting with Redis 8.14, a list that OpenSSL
accepts but that leaves no group to offer with the enabled TLS protocols is kept, and the log
warns that every handshake would fail.

`redis-cli` and `redis-benchmark` accept the same list with the `--tls-groups` option.

#### Build requirements

`tls-groups` requires OpenSSL 1.0.2 or later. Building with `BUILD_TLS=yes` against an
older OpenSSL fails at compile time. To build TLS support without this option, define
`TLS_NO_GROUPS`:

```sh
make BUILD_TLS=yes CFLAGS=-DTLS_NO_GROUPS
```

In such a build, setting `tls-groups` makes TLS configuration fail instead of being
ignored, and `redis-cli` and `redis-benchmark` don't accept `--tls-groups`.

### Post-quantum key exchange

OpenSSL 3.5 and later provide the hybrid post-quantum groups `X25519MLKEM768`,
`SecP256r1MLKEM768`, and `SecP384r1MLKEM1024`. Each combines a classical key exchange with
ML-KEM, so that session keys stay secret even against an attacker who records the traffic
now and breaks the classical part later. Whether Redis can use them depends on the OpenSSL
version it is linked against, not on the Redis version. With OpenSSL 3.5 or later and
`tls-groups` unset, Redis already negotiates `X25519MLKEM768` whenever the peer supports it,
and falls back to a classical group otherwise.

To prefer the hybrid groups while still accepting classical clients, list them first:

```
tls-groups X25519MLKEM768:SecP256r1MLKEM768:X25519:prime256v1
```

#### Requiring hybrid key exchange

Starting with Redis 8.14, the `tls-groups-mode` configuration directive controls whether
`tls-groups` is a preference or a requirement:

```
tls-groups X25519MLKEM768:SecP256r1MLKEM768
tls-groups-mode strict
```

- `permissive` (default): `tls-groups` is passed to OpenSSL as is, and a client connects with
  any group the list allows.
- `strict`: only hybrid post-quantum key exchange is accepted. `tls-groups` must not be empty,
  and every group OpenSSL would offer from it must be one of the three hybrid groups above. A
  list that leaves a classical group in, such as `DEFAULT`, or that leaves nothing, is refused.
  Only TLSv1.3 is enabled, whatever `tls-protocols` says, because hybrid key exchange exists
  only in TLSv1.3. A client that offers no hybrid group gets a `handshake failure` alert, and
  the server log says `no suitable key share`.

The two directives are validated together whenever the TLS contexts are built: at startup,
on `CONFIG SET`, and when TLS is enabled later. A refused `CONFIG SET` is rolled back as a
whole. Because strict mode needs a non-empty list, set both in one command:

```
CONFIG SET tls-groups X25519MLKEM768 tls-groups-mode strict
```

A change applies to new handshakes only; established connections stay up. Strict mode on a
server whose OpenSSL has no hybrid groups (before 3.5) is refused at startup and on
`CONFIG SET`.

Strict mode applies to every TLS connection the server accepts or opens: clients,
replication, and the cluster bus. A replica or cluster peer that cannot do hybrid key
exchange cannot connect to a strict server, and a strict server cannot connect to it. In a
replicated or clustered deployment, switch to strict last:

1. Upgrade every node to Redis 8.14 or later with an OpenSSL 3.5 or later runtime. The
   defaults keep the current behavior.
2. On every node, set a permissive list with the hybrid groups first, for example
   `tls-groups X25519MLKEM768:X25519`. Links renegotiate hybrid as they reconnect, and peers
   and clients that cannot do hybrid still connect.
3. Upgrade the clients and check the readout described below: every `CLUSTER LINKS` entry,
   `master_link_tls_group` on every replica, and the `tls-group` field of every client should
   show a hybrid group.
4. Only then set `tls-groups-mode strict` node by node. A peer still on a classical list
   fails to link in both directions until it is fixed.

#### Seeing which group a connection used

Starting with Redis 8.14, the negotiated key exchange group is reported in several places:

- [`CLIENT LIST`]({{< relref "/commands/client-list" >}}) and
  [`CLIENT INFO`]({{< relref "/commands/client-info" >}}) end with a `tls-group` field.
- [`INFO replication`]({{< relref "/commands/info" >}}) has `master_link_tls_group`, the
  group of the replica's link to its master. The master sees its replicas in
  `CLIENT LIST TYPE replica`.
- [`CLUSTER LINKS`]({{< relref "/commands/cluster-links" >}}) has a `tls-group` entry per
  link.
- Whenever the TLS contexts are built, the log has a `TLS configured:` line with the running
  OpenSSL version and the groups settings.

| Value | Meaning |
|---|---|
| `X25519MLKEM768`, `x25519`, `secp256r1`, ... | The group OpenSSL reports, in OpenSSL's own spelling. OpenSSL 3.0 and 3.1 have no name API, so Redis reports the group's short name there (`X25519`, `prime256v1`). |
| `none` | No key exchange group, as with a TLSv1.2 static RSA cipher. |
| `unknown` | A group OpenSSL 3.0 or 3.1 has no name for, such as a provider group. |
| `unavailable` | The linked OpenSSL predates the readout APIs (3.0). |
| empty | Plain TCP, or the TLS handshake has not completed yet. For `master_link_tls_group`, also while the master link is not up. |

From outside the server, `openssl s_client` shows the group of its own handshake:

```sh
openssl s_client -connect host:port -tls1_3 -groups X25519MLKEM768 \
    -cert redis.crt -key redis.key -CAfile ca.crt </dev/null 2>&1 \
    | grep -E "Negotiated TLS1.3 group|Peer Temp Key"
```

A hybrid handshake prints `Negotiated TLS1.3 group: X25519MLKEM768`. A classical key
exchange shows up as `Peer Temp Key` instead.

### Additional configuration

Additional TLS configuration is available to control the choice of TLS protocol
versions, ciphers, cipher suites, named groups, etc. Please consult the self documented
`redis.conf` for more information.

### Performance considerations

TLS adds a layer to the communication stack with overheads due to writing/reading to/from an SSL connection, encryption/decryption and integrity checks. Consequently, using TLS results in a decrease of the achievable throughput per Redis instance (for more information refer to this [discussion](https://github.com/redis/redis/issues/7595)). 

### Limitations

Starting with version 8.0, Redis supports I/O threading with TLS.
