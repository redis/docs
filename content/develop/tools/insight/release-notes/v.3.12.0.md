---
Title: Redis Insight v3.12.0, December 2026
linkTitle: v3.12.0 (December 2026)
date: 2026-12-14 00:00:00 +0000
description: Redis Insight v3.12.0
weight: 1
---

## 3.12.0 (December 2026)

This is the General Availability (GA) release of Redis Insight 3.12.0, which includes new features, improvements, and bug fixes.

### Headlines

- **New RDI pipeline experience:** Redis Data Integration 1.16.0 and later use the new pipeline page.
- **Keep SSH tunnels alive:** a new opt-in **SSH keepalive** setting in **Settings > Advanced** keeps idle SSH tunnels open through NAT and firewall idle timeouts, and closes tunnels that stop responding.
- **Security and stability updates:** updated dependencies and bundled runtimes, a fix for a crash when an SSH connection is lost, and hardening against malformed server replies.

### Details

- The new RDI pipeline page is used for Redis Data Integration 1.16.0 and later, with a single breadcrumb that keeps the unsaved-changes prompt.
- [#6292](https://github.com/redis/RedisInsight/issues/6292) Added an **SSH keepalive** switch with **interval** and **retries** fields to **Settings > Advanced**. It is off by default. The environment variables `RI_SSH_KEEPALIVE_INTERVAL` and `RI_SSH_KEEPALIVE_COUNT_MAX` take precedence over the setting and are shown as read-only.
- TLS connections to clusters whose nodes announce IP addresses now check the server certificate against the database host when it does not cover the node IP address.
- Removed the deprecated custom tutorials feature and the survey link from the bottom bar.
- Updated dependencies and bundled runtimes to address known security advisories.

### Bugs

- Fixed an application crash when an SSH tunnel connection was closed unexpectedly. New connections are now refused until the tunnel is re-established.
- Fixed the application stopping on deeply nested or malformed replies from a Redis server. The connection now fails with an error instead.
- Fixed the Browser key tree re-rendering excessively and showing outdated results after a quick sequence of changes.

**Full Changelog**: https://github.com/redis/RedisInsight/compare/3.10.2...3.12.0

**SHA-512 Checksums**

| Package                | SHA-512 |
| ---------------------- | ------- |
| Windows                | JGXA7AgKo5oavRhHAM6C57R+0HWj1SvW8TZUCo+c6VJM5s/Nk7m/YYZO2lKQWwc6nhDPvu52evDihAJWZFJkOA== |
| Linux AppImage (x64)   | NysvkP97VGZAc3GaEku67eG/aoVgGUjTFkkhwE0JkRvj7Cv1n9v2b2d67VX6Twk7P1HR0ITbVn3zNurxESacQQ== |
| Linux AppImage (arm64) | CwCjXQEcGxDh9bSPdLaSlzQ8C0tkiGBMK+rm2x2AbJ54a5H6DnO6iLPCvtWlXP4btvYQHhrGns6BQqJsMfnLPQ== |
| Linux Debian (x64)     | qEWOMCCnHMPMPeEFjeN7In6kfjhgjsJc75DXVgg6vHqzgUPFjB0XVFRxYAX8TINYVAvUxM6lkjFzGm3HkQ07KQ== |
| Linux Debian (arm64)   | KSXsiaEnTcv8vrYSA+qVtI0iijV+bjVbiMQJlqVN8VnuqI07PhAqX9i4n89ArbCGh+pGI2slPjkJl2SV572s0g== |
| Linux RPM (x64)        | /WcDVcsNGVMhkyRPWGaPyupKJcc4a5t3jY+DLJswNHT1raAokIbvGRXVTIlFxO8vvJtb3EApD2RfOYEqKGyViQ== |
| Linux RPM (arm64)      | Wo5Y4pC6QszqClVHC8yvOuCCfozyCYKAebRfSSBZLjS8A6BSIt2kA4NfN5cIfdhfh9BWD/nNj60eq3wh0EKI8w== |
| MacOS Intel            | fJL1QFOaCFmaZoZ2B3ikIj4NVAd/MSQQJ4DfnBdAUJ4fcgqoa0TQyAikAs+FOFp8MrJsvsk80idq2J5mZlhUbA== |
| MacOS Apple silicon    | aCOrl0JuVZgGG8BkI7D5beKT6SUewhU/PUEGW3jJNTCf6Ju+wTCLrx+L4jFTnQ6MEZ5sNX1m35xAESxR4qISOA== |
