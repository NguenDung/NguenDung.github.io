---
title: "OverTheWire Bandit — Level 14 → 15"
description: "A step by step tutorial for OverTheWire Bandit Level 14 → 15."
pubDate: "2023-04-25"
slug: "overTheWire-Bandit-Level-14-to-15"
category: "Linux"
series: "bandit"
seriesOrder: 15
difficulty: "Beginner"
tags: ["overthewire", "linux", "bash-cli", "ssh", "networking"]
officialUrl: "https://overthewire.org/wargames/bandit/bandit15.html"
comments: true
readingTime: 4
---

## Login

Log in as **bandit14** using the password you just obtained from Level 13 → 14.

```bash
ssh bandit14@bandit.labs.overthewire.org -p 2220
# password: MU4VWeTyJk8ROof1qqmcBPaLh7lDCPvS
```

> Why? Each Bandit level is a different UNIX user. To solve 14 → 15 you must be logged in as `bandit14`.

## Task

![Task](/assets/images/bandit/level-14-to-15/task.jpg)

The password for the next level can be retrieved by **sending the current password** to **port `30000` on `localhost`**.

## A little bit of Theory

On the surface this looks like "type a string into netcat," so it helps to unpack what the kernel and the listening daemon are actually doing underneath.

* **`localhost` (`127.0.0.1` / `::1`) stays inside the kernel.** Loopback traffic never touches a physical network card or leaves the machine. When your client calls `connect()` to `127.0.0.1:30000`, the Linux TCP/IP stack routes segments directly through the virtual `lo` interface back to a socket owned by a local daemon. Because the service binds to loopback instead of `0.0.0.0`, external machines cannot hit port `30000` directly.
* **TCP is a byte stream, not a message queue.** Unlike UDP datagrams, a TCP socket (`SOCK_STREAM`) has no built-in record boundary—just an ordered stream of bytes. Simple socket servers (often launched via `systemd` socket activation or `xinetd`) read from the file descriptor with `readline()` or `fgets()`, waiting for a newline byte (`0x0a`, `\n`) before they even attempt to check your input.
* **`nc` (netcat) bridges standard I/O to a socket.** Anything written to `nc`'s `stdin` goes straight out over the TCP connection, and anything the daemon writes back lands on `stdout`. Send the password without `\n`, and the server sits blocked waiting for the rest of the line.

```text
[ printf / terminal ] --(stdin + '\n')--> [ nc ] ===(lo: 127.0.0.1:30000)===> [ daemon readline() ]
[    stdout/screen  ] <---(next pass)---- [ nc ] <==(TCP reply + EOF/close)== [ validates & prints  ]
```

**Further reading:**

* <a href="https://linux.die.net/man/1/nc" target="_blank" rel="noopener">`nc` (netcat) manual</a>
* <a href="https://en.wikipedia.org/wiki/Localhost" target="_blank" rel="noopener">Localhost (Wikipedia)</a>
* <a href="https://en.wikipedia.org/wiki/IP_address" target="_blank" rel="noopener">IP address (Wikipedia)</a>
* <a href="https://en.wikipedia.org/wiki/Port_(computer_networking)" target="_blank" rel="noopener">Port (computer networking)</a>
* <a href="https://www.youtube.com/watch?v=x3c1ih2NJEg" target="_blank" rel="noopener">What is a port? (short explainer)</a>
* <a href="https://computer.howstuffworks.com/web-server5.htm" target="_blank" rel="noopener">How Web Servers Work: Ports</a>
* <a href="https://computer.howstuffworks.com/web-server8.htm" target="_blank" rel="noopener">How Web Servers Work: TCP/IP basics</a>

## Solution

### Way A — Interactive

1. **Connect to the service**

   ```bash
   nc localhost 30000
   ```

   *Why?* Opens a raw TCP connection to `127.0.0.1:30000` (falling back from `::1` if IPv6 loopback isn't listening) and attaches your terminal directly to the socket.

2. **Paste the current level’s password** and press **Enter**:

   ```
   MU4VWeTyJk8ROof1qqmcBPaLh7lDCPvS
   ```

   *Why?* Pressing Enter appends `\n`, unblocking the daemon's line reader. The service compares the line against `bandit14`'s password and writes back `Correct!` followed by the password for **bandit15**.

![pass](/assets/images/bandit/level-14-to-15/succes1.jpg)

3. **Copy the returned password** (no extra spaces/newlines).
4. **Log into the next level (bandit15)**

   ```bash
   exit
   ssh bandit15@bandit.labs.overthewire.org -p 2220
   # paste the password you just found when prompted
   ```

### Way B — One-liner (copy-paste friendly)

```bash
printf '%s\n' 'MU4VWeTyJk8ROof1qqmcBPaLh7lDCPvS' | nc localhost 30000
```

*Why?* `printf '%s\n'` is safer than `echo` because it never interprets escape sequences or flags inside a password, and it guarantees the trailing newline before `nc` sends the buffer and closes stdin.

![succes](/assets/images/bandit/level-14-to-15/succes2.jpg)

### Way C — Pure Bash (`/dev/tcp`, zero external tools)

On stripped-down containers or restricted boxes where `nc` isn't installed, Bash itself can open TCP sockets through its `/dev/tcp/<host>/<port>` virtual path:

```bash
exec 3<>/dev/tcp/127.0.0.1/30000
printf '%s\n' 'MU4VWeTyJk8ROof1qqmcBPaLh7lDCPvS' >&3
cat <&3
exec 3>&-
```

Bash translates `/dev/tcp/...` internally into a `socket()` + `connect()` syscall (no real file exists under `/dev`). Opening file descriptor `3` read-write (`<>`), writing one line, reading until the server closes the socket, and tearing down FD `3` reproduces `nc` in pure shell builtins.

## Password

> This is the password I got in my run; if yours is different, copy the one shown in your terminal.

```
8xCjnmgoKbGLhHFAZlGE5Tmu4M2tKJQo
```

## Troubleshooting

* **`Connection refused`** → You’re running `nc` on your own workstation instead of the Bandit box, or the port is wrong. Confirm you’re SSH’d into `bandit14` and hitting **30000**.
* **No response / hangs** → You sent the password without a newline, or piped with `printf '%s'` instead of `'%s\n'`. On some BSD/OpenBSD `nc` builds, piping also closes stdin immediately (`EOF`); if a picky server drops the connection before replying, add `-N` (or `-q 1` on traditional netcat) to keep the socket open briefly until the server finishes writing.
* **Garbled or TLS-alert behavior** → This port speaks **plain TCP**. TLS encryption arrives in the next level.

## Hardening Note: Loopback Isn't a Security Boundary

Binding a daemon to `127.0.0.1` stops random internet scanners, not local attackers or web SSRF bugs. In real environments, Redis instances, metrics exporters, and internal admin APIs are routinely left unauthenticated on `localhost` on the assumption that "only local processes can reach it." The moment an attacker lands a low-privilege shell on the host—or triggers an HTTP redirect / Server-Side Request Forgery (SSRF) against `http://127.0.0.1:PORT`—that loopback service becomes a direct lateral-movement pivot. Treat local sockets like untrusted network endpoints: require real authentication (tokens, Unix domain socket permissions like `0660`, or mTLS) instead of relying on `localhost` alone.

---

**Congrats 🎉** You used netcat to talk to a local TCP service and grabbed the Level 15 password. See you in **Level 15 → 16**!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
