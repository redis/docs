---
categories:
- docs
- operate
- stack
- oss
description: How to install Redis Open Source using RPM
linkTitle: RPM
title: Install Redis Open Source on Linux
weight: 3
---

## Install Redis Open Source on Rocky Linux 8 and 9, or AlmaLinux 8 and 9 using RPM

> [!NOTE]
> If you only need the Redis CLI (`redis-cli`) and not the full Redis Open Source distribution, see [Install redis-cli](/content/operate/oss_and_stack/install/install-stack/install-redis-cli.md).

### From the packages.redis.io repository

1. Import the repository signing key, after checking that its fingerprint is `5DAA5A7FCE7450B903D32E3729433865E9392AB4`:

```bash
curl -fsSL https://packages.redis.io/keys/rpm -o /tmp/redis-rpm.asc
gpg --show-keys /tmp/redis-rpm.asc
sudo rpm --import /tmp/redis-rpm.asc
```

2. Add the repository. Use `rockylinux8`, `rockylinux9` or `rockylinux10` to match your system:

```bash
sudo tee /etc/yum.repos.d/redis.repo <<'EOF'
[Redis]
name=Redis
baseurl=https://packages.redis.io/rpm/rockylinux9
enabled=1
gpgcheck=1
gpgkey=https://packages.redis.io/keys/rpm
EOF
```

3. Install Redis:

```bash
sudo dnf install -y redis
```

Redis will not start automatically, nor will it start at boot time. To do this, run the following commands.

{{< highlight bash >}}
sudo systemctl enable redis
sudo systemctl start redis
{{< /highlight >}}

### Signing key change

The key that used to sign the packages on packages.redis.io has been **compromised and is revoked**:

| | |
|---|---|
| Fingerprint | `5431 8FA4 052D 1E61 A6B6  F7BB 5F43 49D6 BF53 AA0C` |
| Key ID | `5F4349D6BF53AA0C`, installed by rpm as `gpg-pubkey-bf53aa0c` |
| Downloaded from | `https://packages.redis.io/gpg` |

Since December 16, 2026, the rpm repositories on https://packages.redis.io/rpm are signed with a new key, and
all existing package versions were re-signed with it. If you imported the old key, remove it. This
does not remove or stop any installed package.

```bash
sudo rpm -e gpg-pubkey-bf53aa0c
sudo rm -f /etc/pki/rpm-gpg/redis-archive-keyring.gpg   # if you saved the key there
```

If rpm answers `package gpg-pubkey-bf53aa0c is not installed`, the key was not imported on this system.

Then proceed with the [installation from the repository](#from-the-packagesredisio-repository) above.
Steps 1 and 2 import the new key and replace the old repository file.

#### Typical errors while the old key is still configured

```text
warning: /var/cache/dnf/.../redis-8.12.2-1.x86_64.rpm: Header V4 RSA/SHA512 Signature, key ID e9392ab4: NOKEY
Public key for redis-8.12.2-1.x86_64.rpm is not installed
Error: GPG check FAILED
```

The new key is not imported.

```text
The GPG keys listed for the "Redis" repository are already installed but they are not correct for this package.
Check that the correct key URLs are configured for this repository.
```

`gpgkey=` in the repository file still points to the old key.

In both cases, remove the old key and install as described above.