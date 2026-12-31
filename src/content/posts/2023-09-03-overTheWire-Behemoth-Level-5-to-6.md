---
title: "OverTheWire Behemoth — Level 5 → 6"
description: "A full step-by-step detailed write-up for OverTheWire Behemoth Level 5 → 6."
pubDate: "2024-09-29"
slug: "overTheWire-Behemoth-Level-5-to-6"
category: "Pwn"
series: "behemoth"
seriesOrder: 6
difficulty: "Intermediate"
tags: ["overthewire", "pwn", "networking", "sockets", "ltrace-strace", "gdb", "nmap"]
officialUrl: "https://overthewire.org/wargames/behemoth/behemoth6.html"
comments: true
readingTime: 4
---

## Login

Log in as **behemoth5** using the password you obtained from Level 4 → 5.

```bash
ssh behemoth5@behemoth.labs.overthewire.org -p 2221
# password: aizeeshing
```

---

## Task

The binary **`/behemoth/behemoth5`** looks like it’s trying to open the next password file, but fails.
Instead, it sets up a UDP socket and **sends the password over the network**.
Your job: capture that UDP message to read the password for **behemoth6**.

---

## A little bit of Theory

When a SUID binary runs normally without a debugger attached, the Linux kernel sets its effective UID (`euid`) to the owner of the binary (`behemoth6`), so `fopen("/etc/behemoth_pass/behemoth6", "r")` succeeds. Under `ltrace`, `strace`, or `gdb`, however, the kernel strips the SUID privilege bit (`AT_SECURE`) as a safety mechanism—which is why `ltrace` shows `fopen(...) = 0` (`NULL`) even though the real run reads the file cleanly and ships its contents out over a UDP socket!

```text
  behemoth5 (euid=behemoth6)
      │
      ├── 1. fopen("/etc/behemoth_pass/behemoth6", "r") ──▶ reads password
      ├── 2. socket(AF_INET=2, SOCK_DGRAM=2, 0)         ──▶ creates IPv4 UDP fd 3
      ├── 3. htons(atoi("1337"))                        ──▶ port 1337, loopback 127.0.0.1
      └── 4. sendto(fd=3, buf, len, 0, dst, 16)         ──▶ fire-and-forget datagram
                                                               │
                                                               ▼
                                                    nc -ulp 1337 (listener)
```

* **`socket(AF_INET, SOCK_DGRAM, 0)`:** Domain `2` (`AF_INET`) selects IPv4, type `2` (`SOCK_DGRAM`) selects connectionless UDP datagrams, and protocol `0` lets the kernel pick the default (`IPPROTO_UDP`).
* **Fire-and-forget semantics:** Unlike TCP (`connect()` + 3-way handshake), UDP performs zero handshake and never waits for an acknowledgment. If no process is bound to `127.0.0.1:1337` at the exact millisecond `sendto()` fires, the kernel replies internally with ICMP Port Unreachable and drops the datagram silently—which is why running `./behemoth5` alone appears to exit with no output.
* **Loopback privilege boundary:** Binding an unprivileged port (`>= 1024`, here `1337`) on `127.0.0.1` requires zero root rights, so any local user on the host can claim the listener socket and receive whatever a privileged process transmits there.
* **Companion inspection (`strace` & `objdump`):** Even if `ltrace` weren't installed, `strace -e trace=network ./behemoth5` reveals the exact `sockaddr_in` struct (`sin_family=AF_INET`, `sin_port=htons(1337)`, `sin_addr=inet_addr("127.0.0.1")`), and `objdump -d -M intel ./behemoth5` confirms the hardcoded loopback target without executing anything.

---

## Solution

### 1. Run the binary normally

```bash
cd /behemoth
./behemoth5
```

It exits instantly with no output. Suspicious.

---

### 2. Trace library/system calls

```bash
ltrace ./behemoth5
```

Key output:

```
fopen("/etc/behemoth_pass/behemoth6", "r") = 0
socket(2, 2, 0)                           = 3
atoi("1337")                              = 1337
sendto(3, "mayiroeche\n", 11, 0, ..., 16) = 11
```

👉 This shows exactly what happens:

1. `fopen` fails (returns 0).
2. `socket(2,2,0)` → IPv4, UDP.
3. Port parsed with `atoi("1337")`.
4. `sendto()` actually transmits the string `"mayiroeche\n"`.

---

### 3. Confirm with `gdb` (optional)

```bash
gdb -q ./behemoth5
(gdb) disas main
```

Inside you’ll see calls to `socket`, `atoi("1337")`, and `sendto`.
This confirms the UDP behavior and port number.

---

### 4. Capture the UDP traffic

Open two shells (or tmux panes):

* **Shell A**: set up UDP listener on port 1337.

```bash
nc -ulp 1337
```

* **Shell B**: run the binary.

```bash
/behemoth/behemoth5
```

Back in Shell A, you should see:

```
mayiroeche
```

That’s the password for the next level 🎉

---

## Password

```
mayiroeche
```

---

## Troubleshooting

* **Nothing received** → make sure you start `nc -ulp 1337` **before** running the binary.
* **Different netcat** → try `ncat -ul 1337` (Nmap’s netcat) or `socat - UDP-RECV:1337`.
* **Still no output** → confirm the port by running `strings ./behemoth5 | grep 1337`.
* **Firewall issues** → not likely in OTW labs, but locally make sure UDP/1337 isn’t blocked.
* **Port already in use on shared lab hosts** → if another player holds `1337/udp`, check with `ss -ulnp | grep 1337` and wait a few seconds before binding, or inspect the raw packet stream if you have capture privileges on your own local replica.
* **One-terminal background trick** → you don't strictly need two SSH windows: run `(nc -ulp 1337 > /tmp/out.txt &); sleep 0.2; /behemoth/behemoth5; cat /tmp/out.txt` in a single shell.

---

## Defensive Takeaway: Why Localhost Isn't a Trust Boundary

Treating `127.0.0.1` or an unauthenticated high-numbered port as "private" is a classic local privilege-escalation mistake on multi-user Linux servers and shared containers. Because any unprivileged account can bind ports `>= 1024` (and race to claim the port before a legitimate daemon starts, or intercept UDP datagrams), sending secrets over unauthenticated localhost sockets exposes credentials to every local account on the box.

**How production systems harden IPC:**
* Prefer **Unix domain sockets** (`AF_UNIX`) inside a directory restricted to `0700` owned by the service user, and verify the peer's UID/PID on the receiving side with `SO_PEERCRED` (`getsockopt`).
* If network loopback sockets are unavoidable, bind privileged ports (`< 1024`), enforce mutual TLS or a per-boot random HMAC token stored in a `0600` file, and never transmit plaintext secrets over connectionless UDP.

---

## Copy-paste quick run

```bash
ssh behemoth5@behemoth.labs.overthewire.org -p 2221
# password: aizeeshing

# Terminal 1
nc -ulp 1337

# Terminal 2
/behemoth/behemoth5
# → Terminal 1 prints: mayiroeche
```

---

**Congrats 🎉** You captured a UDP packet sent by the binary and extracted the password for **behemoth6**!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)