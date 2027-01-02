---
title: "OverTheWire Bandit — Level 16 → 17"
description: "A step by step tutorial for OverTheWire Bandit Level 16 → 17."
pubDate: "2023-05-03"
slug: "overTheWire-Bandit-Level-16-to-17"
category: "Linux"
series: "bandit"
seriesOrder: 17
difficulty: "Beginner"
tags: ["overthewire", "linux", "bash-cli", "ssh", "permissions", "networking", "nmap"]
officialUrl: "https://overthewire.org/wargames/bandit/bandit17.html"
comments: true
readingTime: 5
---

## Login

Log in as **bandit16** using the password you just obtained from Level 15 → 16.

```bash
ssh bandit16@bandit.labs.overthewire.org -p 2220
# password: kSkvUpMQ7lBYyCM4GBPvCvT1BfWRy0Dx
```

> Why? Each Bandit level is a separate UNIX user. To solve 16 → 17, you must be the `bandit16` user.

## Task

![Task](/assets/images/bandit/level-16-to-17/task.jpg)

The credentials for the next level can be retrieved by submitting the **current password** to **one port in the range `31000–32000`** on **localhost**.

## Recon & Key Mechanics

This level chains three classic UNIX/networking primitives together: service fingerprinting, TLS transport, and OpenSSH private-key hygiene.

* **Why `nmap` needs `-sV` here.** A basic TCP port scan only checks whether `SYN` -> `SYN-ACK` succeeds—telling you a port is `open`, not what protocol it speaks. With `-sV` (service/version detection), Nmap sends probes from its `nmap-service-probes` database (`NULL` wait, `GenericLines`, `TLSv1.2 ClientHello`, etc.). When a port responds to the TLS probe, Nmap labels the tunnel `ssl/*` (`ssl/echo` vs `ssl/unknown`) and probes *inside* TLS to classify the underlying service. That instantly separates decoy `echo` listeners from the real credential daemon.
* **Why OpenSSH demands `chmod 600`.** Before using an identity file, `ssh` calls `stat()` on the key and checks `(st_mode & 077)`. If any group or world permission bit is readable or writable (like default `0644` from your `umask`), OpenSSH prints `WARNING: UNPROTECTED PRIVATE KEY FILE!` and outright refuses to load the key. On shared UNIX boxes, a world-readable private key compromises the target account for every local user.
* **Why we jump through `/tmp` and SSH flags.** `/home/bandit16` is owned by root/read-only to `bandit16`, so you cannot save files or let `ssh` create `~/.ssh/known_hosts`. Creating a `0700` directory with `mktemp -d` under `/tmp` gives you a private workspace, while `-o IdentitiesOnly=yes` stops `ssh` from burning auth attempts on unrelated keys in your agent, and `-o UserKnownHostsFile=/dev/null` prevents host-key write errors.

```text
[ nmap -sV 31000-32000 ] --> finds ssl/* ports (31518, 31790)
          |
          v
[ openssl s_client + pass ] --> returns PEM RSA private key (bandit17)
          |
          v
[ /tmp/b16.XXXXXX/key (0600) ] --> ssh -o IdentitiesOnly=yes -i key bandit17@...
```

**Further reading:**

* <a href="https://nmap.org/book/man-version-detection.html" target="_blank" rel="noopener">Nmap: Service/Version detection (`-sV`)</a>
* <a href="https://docs.openssl.org/master/man1/openssl/" target="_blank" rel="noopener">OpenSSL manual</a>
* <a href="https://en.wikipedia.org/wiki/Port_scanner" target="_blank" rel="noopener">Port scanner on Wikipedia</a>
* <a href="https://en.wikipedia.org/wiki/Localhost" target="_blank" rel="noopener">Localhost</a> · <a href="https://en.wikipedia.org/wiki/Port_(computer_networking)" target="_blank" rel="noopener">TCP Port</a>

## Solution

1. **Scan the target range with version detection**

   ```bash
   nmap -p31000-32000 -sV localhost
   ```

   *Why?* `-p31000-32000` scans all 1,001 candidate ports on loopback, and `-sV` identifies which open ports accept TLS handshakes instead of plain TCP echo.

   Typical output:

   ```
   PORT      STATE SERVICE    VERSION
   31046/tcp open  echo
   31518/tcp open  ssl/echo
   31691/tcp open  echo
   31790/tcp open  ssl/unknown
   31960/tcp open  echo
   ```

   → Candidates are **31518** and **31790** (both SSL/TLS). Notice **31518** is already fingerprinted as `ssl/echo`, making **31790** (`ssl/unknown`) the prime suspect.

   ![nmap output](/assets/images/bandit/level-16-to-17/nmap.jpg)

   *Fast alternative if `nmap` feels slow or isn't installed:* sweep open ports first with `nc -zv -w 1 localhost 31000-32000 2>&1 | grep succeeded` (or `nmap -p31000-32000 localhost` without `-sV`), then test only the handful of open ports manually with `openssl s_client`.

2. **Connect to the likely TLS port and keep it quiet**

   Try **31790** first:

   ```bash
   openssl s_client -connect localhost:31790 -quiet
   ```

   *Why?* `-quiet` hides certificate noise and keeps the socket open nicely; a self-signed warning is expected.

3. **Send the current password**

   Paste the password for `bandit16` and press **Enter**:

   ```
   kSkvUpMQ7lBYyCM4GBPvCvT1BfWRy0Dx
   ```

   If the port is correct, the service prints an **RSA private key** block. If it just echoes your input or answers *Wrong!* try the other TLS port (**31518**).

   ![service returns key](/assets/images/bandit/level-16-to-17/openssl.jpg)

4. **Create a writable workspace and save the key (exactly)**

   ```bash
   WORKDIR=$(mktemp -d /tmp/b16.XXXXXX)
   cd "$WORKDIR"
   cat > bandit17.key
   # paste the whole block:
   # -----BEGIN RSA PRIVATE KEY-----
   # ...
   # -----END RSA PRIVATE KEY-----
   # then press Ctrl+D
   ```

   *Why?* `~` is not writable for `bandit16`; `mktemp -d` creates an isolated directory in `/tmp` with `0700` permissions so other users on the Bandit box can't peek inside.

    ![](/assets/images/bandit/level-16-to-17/cat.jpg)

5. **Fix permissions (required by SSH)**

   ```bash
   chmod 600 bandit17.key
   ```

   Make sure you keep both the `-----BEGIN RSA PRIVATE KEY-----` header and `-----END RSA PRIVATE KEY-----` footer intact—missing a single dash breaks PEM parsing.

6. **Log in to bandit17 with the key**

   ```bash
   ssh -o IdentitiesOnly=yes \
       -o UserKnownHostsFile=/dev/null -o StrictHostKeyChecking=no \
       -i ./bandit17.key bandit17@bandit.labs.overthewire.org -p 2220
   ```

   *Why?* `IdentitiesOnly=yes` forces SSH to offer *only* `./bandit17.key`, and routing `known_hosts` to `/dev/null` avoids write failures inside a read-only home directory.

    ![connect](/assets/images/bandit/level-16-to-17/connect.jpg)
    ![succes](/assets/images/bandit/level-16-to-17/succes.jpg)

## Password

> This level returns an **RSA private key** (not a plaintext string). Save the entire block and use it with `ssh -i`.

```
-----BEGIN RSA PRIVATE KEY-----
(…many lines…)
-----END RSA PRIVATE KEY-----
```

## Troubleshooting

* **“Permission denied (publickey)”** → The key was truncated/mangled during copy-paste or permissions are too open (`0644`). Re-grab the key, verify `ls -l bandit17.key` shows `-rw-------`, and confirm `-o IdentitiesOnly=yes -i ./bandit17.key`.
* **Can’t save the key in home** → Use `/tmp` (home is not writable for `bandit16`).
* **Only “Wrong!” or echoed password appears** → You pasted the wrong password or hit the `ssl/echo` decoy port (**31518** vs **31790**).
* **Session stuck after printing the key** → Press **Ctrl+D** to send EOF and return to your shell.
* **Still failing?** → Inspect the public-key handshake with verbose SSH:

  ```bash
  ssh -vvv -o IdentitiesOnly=yes \
      -o UserKnownHostsFile=/dev/null -o StrictHostKeyChecking=no \
      -i ./bandit17.key bandit17@bandit.labs.overthewire.org -p 2220
  ```

---

## Copy-paste quick run (one shot)

```bash
# Create a writable temp dir and go there
WORKDIR=$(mktemp -d /tmp/b16.XXXXXX) && cd "$WORKDIR"

# Try both TLS ports, extract the key block automatically
PW='kSkvUpMQ7lBYyCM4GBPvCvT1BfWRy0Dx'
for p in 31790 31518; do
  echo "$PW" | openssl s_client -connect localhost:$p -quiet 2>/dev/null \
  | awk '/BEGIN RSA PRIVATE KEY/,/END RSA PRIVATE KEY/' > bandit17.key
  if [ -s bandit17.key ]; then
    echo "[+] Got key from port $p"
    break
  fi
done

chmod 600 bandit17.key

# Login with the key (skip known_hosts writes)
ssh -o IdentitiesOnly=yes \
    -o UserKnownHostsFile=/dev/null -o StrictHostKeyChecking=no \
    -i ./bandit17.key bandit17@bandit.labs.overthewire.org -p 2220
```

## Real-World Takeaway: `/tmp` Hygiene & Key Handling

Writing an unencrypted private key to `/tmp` works for a wargame pivot, but on a multi-tenant production server `/tmp` is a classic credential-harvesting target (especially if someone drops files directly in `/tmp` instead of a `0700` `mktemp -d` directory, or leaves them behind after disconnecting). When you finish logging into `bandit17`, remove `$WORKDIR` (`rm -rf "$WORKDIR"`) so no leftover artifact sits around. In real infrastructure, prefer short-lived SSH certificates, passphrase-protected keys loaded into `ssh-agent` (`ssh-add`), or hardware-backed keys rather than copying raw PEM files across jump hosts.

---

**Congrats 🎉** You scanned, spoke TLS, and authenticated with a private key — welcome to **bandit17**!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/linux/suimaid.gif)
