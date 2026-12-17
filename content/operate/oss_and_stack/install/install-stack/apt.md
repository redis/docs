---
categories:
- docs
- operate
- stack
- oss
description: How to install Redis Open Source using APT
linkTitle: APT
title: Install Redis Open Source on Linux
weight: 2
---

## Install Redis Open Source on Ubuntu or Debian Linux using APT

> [!NOTE]
> If you only need the Redis CLI (`redis-cli`) and not the full Redis Open Source distribution, see [Install redis-cli](/content/operate/oss_and_stack/install/install-stack/install-redis-cli.md).

Add the repository to the APT index, update it, and install Redis Open Source:

{{< highlight bash >}}
sudo apt-get install lsb-release curl gpg
curl -fsSL https://packages.redis.io/keys/deb | sudo gpg --dearmor --yes -o /usr/share/keyrings/redis-archive-keyring.gpg
sudo chmod 644 /usr/share/keyrings/redis-archive-keyring.gpg
echo "deb [signed-by=/usr/share/keyrings/redis-archive-keyring.gpg] https://packages.redis.io/deb $(lsb_release -cs) main" | sudo tee /etc/apt/sources.list.d/redis.list
sudo apt-get update
sudo apt-get install redis
{{< /highlight >}}

The repository signing key has the fingerprint `7D18B3118601AE8E7164060C1DAFBC586C45B649`. To check it, run:

`gpg --show-keys /usr/share/keyrings/redis-archive-keyring.gpg`.

The most recent version of Redis Open Source will be installed, along with the redis-tools package (redis-cli, etc.).
If you need to install an earlier version, run the following command to list the available versions:

{{< highlight bash >}}
apt policy redis

redis:
  Installed: (none)
  Candidate: 6:8.6.1-1rl1~noble1
  Version table:
     6:8.6.1-1rl1~noble1 500
        500 https://packages.redis.io/deb noble/main amd64 Packages
        500 https://packages.redis.io/deb noble/main all Packages
     6:8.6.0-1rl1~noble1 500
        500 https://packages.redis.io/deb noble/main amd64 Packages
        500 https://packages.redis.io/deb noble/main all Packages
     ...
     6:8.0.0-1rl1~noble1 500
        500 https://packages.redis.io/deb noble/main amd64 Packages
        500 https://packages.redis.io/deb noble/main all Packages
     6:7.4.8-1rl1~noble1 500
        500 https://packages.redis.io/deb noble/main amd64 Packages
        500 https://packages.redis.io/deb noble/main all Packages
{{< /highlight >}}

For example, to install Redis Open Source v7.4.8 on Ubuntu LTS 24.04 (Noble Numbat), run the following command:

{{< highlight bash >}}
sudo apt-get install \
redis=6:7.4.8-1rl1~noble1 \
redis-server=6:7.4.8-1rl1~noble1 \
redis-sentinel=6:7.4.8-1rl1~noble1 \
redis-tools=6:7.4.8-1rl1~noble1
{{< /highlight >}}

Alternatively, you can also set up a preferences file to pin a particular release:

{{< highlight bash >}}
Package: redis redis-server redis-sentinel redis-tools
Pin: version 6:7.4.*
Pin-Priority: 1001
{{< /highlight >}}

See [this document](https://manpages.debian.org/buster/apt/apt_preferences.5.en.html#How_APT_Interprets_Priorities) for more information on `Pin-Priority`.

With the example preferences file give above, `6:7.4.8-1rl1~noble1` is the latest version that matches the pinned version and it will be installed when you run this command:

{{< highlight bash >}}
sudo apt-get install redis-server redis-sentinel redis-tools
{{< /highlight >}}

Redis should start automatically after the initial installation and also at boot time.
Should that not be the case on your system, run the following commands:

{{< highlight bash >}}
sudo systemctl enable redis-server
sudo systemctl start redis-server
{{< /highlight >}}

## Signing key change

The key that used to sign the packages on packages.redis.io has been **compromised and is revoked**:

| | |
|---|---|
| Fingerprint | `5431 8FA4 052D 1E61 A6B6  F7BB 5F43 49D6 BF53 AA0C` |
| Key ID | `5F4349D6BF53AA0C` |
| Downloaded from | `https://packages.redis.io/gpg` |

Since December 16, 2026, https://packages.redis.io/deb is signed with a new key, and all existing package
versions were re-signed with it. If you installed the old key, remove it. This does not remove or
stop any installed package.

Find every file that holds the old key:

```sh
for f in /usr/share/keyrings/* /etc/apt/keyrings/* /etc/apt/trusted.gpg /etc/apt/trusted.gpg.d/*; do
  gpg --show-keys "$f" 2>/dev/null | grep -q 54318FA4052D1E61A6B6F7BB5F4349D6BF53AA0C && echo "$f"
done
```

Remove each file it prints, except `/etc/apt/trusted.gpg`: for that one, run
`sudo apt-key del 5F4349D6BF53AA0C`.

Then proceed with the [installation](#redis-open-source---install-using-debian-advanced-package-tool-apt)
above. It installs the new key and replaces the old source file. In Dockerfiles and scripts,
replace `https://packages.redis.io/gpg` with `https://packages.redis.io/keys/deb`.

### Typical errors while the old key is still configured

With gpgv (Ubuntu, Debian 12 and older):

```text
W: GPG error: https://packages.redis.io/deb jammy InRelease: The following signatures couldn't be verified because the public key is not available: NO_PUBKEY 1DAFBC586C45B649
E: The repository 'https://packages.redis.io/deb jammy InRelease' is not signed.
```

With sqv (Debian 13 and newer):

```text
W: OpenPGP signature verification failed: https://packages.redis.io/deb trixie InRelease: Sub-process /usr/bin/sqv returned an error code (1), error message is: Missing key 7D18B3118601AE8E7164060C1DAFBC586C45B649, which is needed to verify signature.
E: The repository 'https://packages.redis.io/deb trixie InRelease' is not signed.
```

Both mean that the new key is not installed: remove the old key and install as described above.