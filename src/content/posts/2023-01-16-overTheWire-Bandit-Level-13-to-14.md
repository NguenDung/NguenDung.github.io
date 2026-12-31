---
title: "OverTheWire Bandit — Level 13 → 14"
description: "A step by step tutorial for OverTheWire Bandit Level 13 → 14."
pubDate: "2023-04-23"
slug: "overTheWire-Bandit-Level-13-to-14"
category: "Linux"
series: "bandit"
seriesOrder: 14
difficulty: "Beginner"
tags: ["overthewire", "linux", "bash-cli", "ssh", "permissions", "networking"]
officialUrl: "https://overthewire.org/wargames/bandit/bandit14.html"
comments: true
readingTime: 4
---

## Login

Log in as **bandit13** using the password you just obtained from Level 12 → 13.

```bash
ssh bandit13@bandit.labs.overthewire.org -p 2220
# password: FO5dwFsc0cbaIiH0h8J2eUks2vdTDwAn
```

> Why? Each Bandit level is a different UNIX user. To solve 13 → 14 you must be logged in as `bandit13`.

## Task

![Task](/assets/images/bandit/level-13-to-14/task.jpg)

The password for the next level is stored in **`/etc/bandit_pass/bandit14`** and **can only be read by user `bandit14`**.
You’re given a private SSH key in your home directory to log into **`bandit14@localhost`**.

## How SSH Key Auth Works Under the Hood

Notice a twist here: Bandit **doesn't** give you the `bandit14` password up front. Instead, `bandit13`'s home directory holds `sshkey.private`, and you pivot locally over `localhost` (`127.0.0.1`) to authenticate as `bandit14`.

Unlike password login, your private key **never leaves the client**. During public-key authentication:
1. Your `ssh` client sends the public key (or its signature identifier) derived from `sshkey.private` to `sshd` on `localhost:2220`.
2. `sshd` reads `/home/bandit14/.ssh/authorized_keys` to confirm that public key is allowed for user `bandit14`.
3. `sshd` issues a cryptographic challenge bound to the current session ID; your client signs it locally with `sshkey.private` and returns the signature.
4. Once `sshd` verifies the signature, it forks a session under UID `bandit14`, unlocking `/etc/bandit_pass/bandit14` (mode `0400`, owned by `bandit14`).

```text
[bandit13 shell]                                   [sshd on localhost:2220]
  ssh -i sshkey.private ──(1) offer public key──▶ checks ~bandit14/.ssh/authorized_keys
                        ◀─(2) session challenge──
  signs with privkey    ──(3) signature─────────▶ verifies & spawns UID=bandit14 shell
                                                    └─▶ reads /etc/bandit_pass/bandit14
```

Two built-in OpenSSH guardrails show up right here:
* **Strict key permissions:** OpenSSH refuses to read a private key that is group- or world-accessible (`0644`, `0777`, etc.) and throws `UNPROTECTED PRIVATE KEY FILE!`. On a multi-user system, any key readable by other users isn't private—tightening it to `0600` (owner read/write only) or `0400` satisfies the check.
* **Host key verification (TOFU):** On first connect to `localhost:2220`, OpenSSH checks `~/.ssh/known_hosts`. Since there is no entry yet, it asks you to trust the server fingerprint (Trust On First Use) before continuing.

**Further reading:**

* <a href="https://help.ubuntu.com/community/SSH/OpenSSH/Keys" target="_blank" rel="noopener">SSH/OpenSSH/Keys</a>
* <a href="https://manpages.debian.org/openssh-client/ssh.1.en.html" target="_blank" rel="noopener">`ssh` manual (Debian manpages)</a>
* <a href="https://www.ssh.com/academy/ssh/key" target="_blank" rel="noopener">SSH keys explained (ssh.com)</a>
* <a href="https://manpages.debian.org/openssh-client/ssh_config.5.en.html" target="_blank" rel="noopener">`ssh_config` options (Debian manpages)</a>

## Solution

1. **Verify the private key is present**

   ```bash
   ls -l ~
   ```

   *Why?* Confirms `sshkey.private` exists, checks its ownership and permissions, and verifies you're reading the right file.

![key file](/assets/images/bandit/level-13-to-14/file.jpg)

2. **(If needed) Restrict the key’s permissions**

   ```bash
   chmod 600 sshkey.private
   ```

   *Why?* If you copied the key to `/tmp` or inherited loose permissions, OpenSSH refuses to load it until group and world bits are cleared (`-rw-------`).

3. **SSH into `bandit14` on the same host using the key**

   ```bash
   ssh -i ./sshkey.private bandit14@localhost -p 2220
   ```

   When asked about authenticity/fingerprint, type `yes`.

   *Why?* `localhost` loops back over `127.0.0.1` to the same Bandit server's `sshd` on port `2220`, switching your effective UID to `bandit14` once the signature check passes.

![ssh connection](/assets/images/bandit/level-13-to-14/ssh.jpg)

4. **Read the password file as `bandit14`**

   ```bash
   cat /etc/bandit_pass/bandit14
   ```

   *Why?* Discretionary access control (`0400`, owner `bandit14`) blocked `bandit13` from reading it; now that you're `bandit14`, the kernel grants read access.

![cat password](/assets/images/bandit/level-13-to-14/succes.jpg)

5. **Copy the password** (no extra spaces/newlines).

6. **Log into the next level (bandit14)**

   ```bash
   exit
   ssh bandit14@bandit.labs.overthewire.org -p 2220
   # paste the password you just found when prompted
   ```

## Alternative One-Shot & Agent Pitfall

You don't even need an interactive shell as `bandit14`—passing a command directly to `ssh` executes it, prints stdout, and exits right back to `bandit13`:

```bash
ssh -i ./sshkey.private -o IdentitiesOnly=yes bandit14@localhost -p 2220 cat /etc/bandit_pass/bandit14
```

Why `-o IdentitiesOnly=yes`? If you run an `ssh-agent` locally with SSH agent forwarding enabled (`ssh -A`), OpenSSH tries your agent's keys *before* `-i ./sshkey.private`. Having 5+ keys in your agent hits `sshd`'s `MaxAuthTries` limit (`Too many authentication failures`) before `sshkey.private` ever gets offered. `IdentitiesOnly=yes` forces `ssh` to try only the key you specified.

## Password

> This is the password I got in my run; if yours is different, copy the one shown in your terminal.

```
MU4VWeTyJk8ROof1qqmcBPaLh7lDCPvS
```

## Troubleshooting

* **`Permission denied (publickey)`** → Make sure you used `-i ./sshkey.private`, the path is correct, and the key has strict perms (`chmod 600 sshkey.private`). Also keep `-p 2220` and add `-o IdentitiesOnly=yes` if you have agent keys loaded.
* **Host key prompt appears every time** → That's expected in Bandit's ephemeral home directories if `~/.ssh/known_hosts` doesn't persist; just answer `yes`.
* **`cat: /etc/bandit_pass/bandit14: Permission denied`** → You're still in `bandit13`'s shell. Check `whoami` and run the `ssh` command first.
* **`ssh: connect to host localhost port 2220: Connection refused`** → Double-check the port (`2220`, not default `22`) and confirm you're inside the Bandit container already.

## Hardening Note: Leftover Keys & Lateral Movement

Finding an unencrypted SSH private key sitting in a home directory, build workspace, or container layer is one of the fastest paths to lateral movement in real environments. Unlike a password hash, an unpassphrased key grants immediate access wherever its matching public key sits in `authorized_keys`—including `localhost` privilege pivots just like this level.

In production:
* Protect interactive SSH keys with a passphrase (or hardware-backed FIDO2/YubiKey `ed25519-sk` keys) so reading the file from disk isn't enough on its own.
* Scope automation keys inside `authorized_keys` using `from="10.0.1.0/24"`, `command="/usr/local/bin/deploy"`, and `no-pty,no-port-forwarding` so a leaked key can't open an interactive shell.
* Rotate keys when engineers leave or servers are decommissioned, and block private-key commits in CI with pre-commit secret scanners.

---

**Congrats 🎉** You used a private key to hop to the next user and grabbed the Level 14 password. See you in **Level 14 → 15**!

---
## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
