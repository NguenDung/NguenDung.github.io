---
title: "OverTheWire Bandit — Level 15 → 16"
description: "A step by step tutorial for OverTheWire Bandit Level 15 → 16."
pubDate: "2023-04-29"
slug: "overTheWire-Bandit-Level-15-to-16"
category: "Linux"
series: "bandit"
seriesOrder: 16
difficulty: "Beginner"
tags: ["overthewire", "linux", "bash-cli", "ssh", "networking", "nmap"]
officialUrl: "https://overthewire.org/wargames/bandit/bandit16.html"
comments: true
readingTime: 5
---

## Login

Log in as **bandit15** using the password you just obtained from Level 14 → 15.

```bash
ssh bandit15@bandit.labs.overthewire.org -p 2220
# password: 8xCjnmgoKbGLhHFAZlGE5Tmu4M2tKJQo
```

> Why? Each Bandit level is a different UNIX user. To solve 15 → 16 you must be logged in as `bandit15`.

## Task

![Task](/assets/images/bandit/level-15-to-16/task.jpg)

Send the **current level password** over a **TLS/SSL connection** to **`localhost` port `30001`**. The service will reply with the password for **bandit16**.

## A little bit of Theory

Level 14 → 15 sent your password over raw TCP. Level 15 → 16 keeps the exact same line-based protocol—one password followed by `\n`—but wraps the TCP socket in **TLS** (Transport Layer Security).

```text
Level 14 (port 30000):  [ stdin ] ---> [ Plain TCP ] -----------------------> [ Daemon ]
Level 15 (port 30001):  [ stdin ] ---> [ TLS Handshake + AEAD Record Layer ] -> [ TCP ] -> [ Daemon ]
```

Why does plain `nc` fail here? When you connect to port `30001`, the server expects the very first bytes to be a TLS `ClientHello` record (`0x16 0x03 0x01 ...`) advertising supported cipher suites and TLS versions. If you send an ASCII password instead, the TLS parser sees an invalid record header and drops the connection (or sends a fatal TLS alert).

* **`openssl s_client` handles the cryptographic handshake for you.** Before any application data flows, it completes the TCP 3-way handshake, exchanges `ClientHello` / `ServerHello`, receives the server's X.509 certificate, negotiates ephemeral session keys (typically ECDHE + AES-GCM or ChaCha20-Poly1305), and then proxies your `stdin`/`stdout` into the encrypted tunnel.
* **Self-signed certificates still encrypt the wire.** The Bandit service presents a self-signed certificate that no system CA trusts, so `s_client` prints `Verify return code: 18 (self-signed certificate)`. By default `s_client` logs the warning and keeps the connection alive—encryption works fine, only identity verification failed.
* **Line endings still apply inside the tunnel.** TLS only protects the transport; the daemon behind it still reads a line terminated by `\n`.

**Further reading:**

* <a href="https://www.openssl.org/docs/man3.0/man1/openssl-s_client.html" target="_blank" rel="noopener">OpenSSL: `openssl s_client` (official manual)</a>
* <a href="https://www.feistyduck.com/library/openssl-cookbook/online/testing-with-openssl/index.html" target="_blank" rel="noopener">OpenSSL Cookbook — Testing with OpenSSL</a>
* <a href="https://en.wikipedia.org/wiki/Transport_Layer_Security" target="_blank" rel="noopener">Transport Layer Security (TLS)</a>
* <a href="https://man.openbsd.org/nc" target="_blank" rel="noopener">`nc` (netcat) manual — OpenBSD</a> · <a href="https://manpages.debian.org/nc.openbsd/nc.1.en.html" target="_blank" rel="noopener">Debian mirror</a>
* <a href="https://en.wikipedia.org/wiki/Localhost" target="_blank" rel="noopener">Localhost (Wikipedia)</a>

## Solution

### Way A — Interactive with `openssl s_client`

1. **Open a TLS connection to the local service**

   ```bash
   openssl s_client -connect localhost:30001
   ```

   *Why?* Runs the full TLS handshake against `localhost:30001`, dumps the certificate chain and cipher details, and then hands stdin over to the encrypted channel.

    ![Connect with s_client](/assets/images/bandit/level-15-to-16/connect.jpg)

2. **Type/paste the current password, then press Enter**

   ```
   8xCjnmgoKbGLhHFAZlGE5Tmu4M2tKJQo
   ```

   *Why?* Your password rides inside encrypted TLS application-data records. Once the daemon reads `\n`, it verifies the credential and returns **bandit16**’s password.

    ![Service response](/assets/images/bandit/level-15-to-16/succes.jpg)

3. **Copy the returned password** (avoid extra whitespace).
4. **Log into the next level (bandit16)**

   ```bash
   exit
   ssh bandit16@bandit.labs.overthewire.org -p 2220
   # paste the password you just found when prompted
   ```

> Too chatty? Add `-quiet` to hide the certificate dump:

```bash
openssl s_client -connect localhost:30001 -quiet
```
![quiet](/assets/images/bandit/level-15-to-16/quiet.jpg)

`-quiet` suppresses handshake/session chatter *and* implicitly turns on `-ign_eof` so piped input doesn't immediately tear down the socket before the reply arrives.

### Way B — Clean one-liner (recommended)

```bash
printf '%s\n' '8xCjnmgoKbGLhHFAZlGE5Tmu4M2tKJQo' \
  | openssl s_client -connect localhost:30001 -quiet
```

*Why?* `printf` guarantees the trailing newline; `-quiet` strips certificate noise and prevents premature `EOF` disconnect so you see the reply cleanly.

![One-liner](/assets/images/bandit/level-15-to-16/oneline.jpg)

### Way C — Using `ncat` or `socat` (TLS-capable netcat alternatives)

```bash
printf '%s\n' '8xCjnmgoKbGLhHFAZlGE5Tmu4M2tKJQo' | ncat --ssl localhost 30001
```

*Why?* `ncat` (bundled with Nmap) adds `--ssl` directly onto the familiar netcat UX without dumping certificate PEM blocks.

![ncat example](/assets/images/bandit/level-15-to-16/netcat.jpg)

If you ever land on a host with `socat` instead of `ncat`, the equivalent one-liner is:

```bash
printf '%s\n' '8xCjnmgoKbGLhHFAZlGE5Tmu4M2tKJQo' | socat - OPENSSL:localhost:30001,verify=0
```

## Password

> This is the password I got in my run; if yours differs, copy the one shown in your terminal.

```
kSkvUpMQ7lBYyCM4GBPvCvT1BfWRy0Dx
```

## Pitfalls & Troubleshooting

* **The `R` / `Q` interactive `s_client` trap.** By default, `openssl s_client` intercepts lines starting with uppercase `R` (trigger TLS renegotiation) or `Q` (quit immediately). Not an issue for `8xCjnmgo...`, but if a future password or payload starts with `R` or `Q`, `s_client` eats the line instead of sending it! Pass `-nocommands` (or use `ncat --ssl`) when scripting arbitrary inputs.
* **Piped `s_client` exits before printing anything.** Without `-quiet` (or `-ign_eof`), piping input into `openssl s_client` hits `EOF` on stdin right after `printf` finishes and closes the TLS session before the server's response comes back.
* **Self-signed certificate warnings?** Normal on Bandit. They don’t block the exchange. Use `-quiet` if the output is too noisy.
* **`connect: Connection refused`.** Make sure you’re on the Bandit host as `bandit15`, and the port is **30001**.
* **Echoed input but no “Correct!”.** Double-check you pasted the correct **bandit15** password and sent the newline.

## Defender's View: Encryption Without Verification

Notice how `openssl s_client`, `ncat --ssl`, and `socat ... verify=0` all happily transmitted a secret to a server whose certificate failed verification. Across `localhost`, that's harmless; across any routed network, encryption without certificate validation only stops passive eavesdroppers—an active on-path attacker can present their own self-signed certificate and harvest the password in plaintext. In production tooling, always enable hostname + CA verification (`--ssl-verify` in `ncat`, `verify=1` + `cafile=` in `socat`, `-verify_return_error` in `openssl s_client`) or pin the expected public key / mTLS client certificate.

---

**Congrats 🎉** You spoke TLS with `openssl s_client` and grabbed the Level 16 password. See you in **Level 16 → 17**!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
