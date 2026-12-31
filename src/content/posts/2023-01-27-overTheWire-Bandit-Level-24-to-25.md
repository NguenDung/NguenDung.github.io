---
title: "OverTheWire Bandit — Level 24 → 25"
description: "A step by step tutorial for OverTheWire Bandit Level 24 → 25."
pubDate: "2023-06-01"
slug: "overTheWire-Bandit-Level-24-to-25"
category: "Linux"
series: "bandit"
seriesOrder: 25
difficulty: "Beginner"
tags: ["overthewire", "linux", "bash-cli", "networking", "ssh"]
officialUrl: "https://overthewire.org/wargames/bandit/bandit25.html"
comments: true
readingTime: 6
---

## Login

Log in as **bandit24** using the password you obtained from Level 23 → 24.

```bash
ssh bandit24@bandit.labs.overthewire.org -p 2220
# password: gb8KRRCsshuZXI0tUuR6ypOFjiZbf3G8
```

> Why? Each Bandit level is a separate UNIX user. To solve 24 → 25, you must be the `bandit24` user.

## Task

![Task placeholder](/assets/images/bandit/level-24-to-25/task.jpg)

A **daemon** is listening on **`localhost:30002`**. It will print the password for **`bandit25`** when you send **two values on one line**:

1. the **current password** (for `bandit24`)
2. a secret **4-digit pincode**.

There’s no trick to the pincode — you must **brute force** it (0000–9999). The service lets you try **many codes over one connection**, which is a huge hint about how we should talk to it.

## A little bit of Theory

At first glance, 10,000 guesses sounds like nothing—computers eat 10k iterations for breakfast. The real bottleneck here isn’t CPU math, it’s **how you move bytes over TCP**.

If you wrote a bash `for` loop that invoked `nc localhost 30002` on every single guess, two things would happen fast:

1. **Process + handshake overhead:** Every iteration calls `fork()` + `execve()` to spawn a new `nc` process, performs a full TCP 3-way handshake (`SYN` → `SYN-ACK` → `ACK`), sends one line, waits for the daemon’s reply, and tears down the socket (`FIN` / `TIME_WAIT`). Ten thousand handshakes on a shared lab box is noisy, slow, and can exhaust ephemeral source ports (`net.ipv4.ip_local_port_range`, typically 32768–60999) as closed sockets sit in `TIME_WAIT`.
2. **Daemon timeouts:** On a busy server, a naive per-connection loop often hits network/session timeouts long before `9999`.

Instead, the daemon reads lines in a loop on **one persistent socket** until it either hits a match or sees EOF / idle timeout:

```text
Naive approach (10,000 connections):
  [seq/for] ──► fork nc ──► SYN/SYN-ACK/ACK ──► 1 guess ──► FIN/TIME_WAIT  (x10,000)

Pipelined single-socket approach (1 connection):
  [seq -w 0000 9999] ──► [sed prefix] ──► [nc localhost 30002]
                                               │
                                    1 TCP socket (SO_SNDBUF)
                                    streams 10,000 lines back-to-back
                                               ▼
                                    daemon readline() loop ──► match!
```

A few pipeline tools make this clean in pure shell:

* **`seq -w 0000 9999`** generates zero-padded 4-digit strings (`0000`, `0001`, …, `9999`) in a single compiled C binary—zero subshell forks per number. Note that `seq` prints sequentially in one process, whereas bash brace expansion `{0000..9999}` works too, though `seq -w` streams cleanly into a pipe.
* **`sed "s/^/$PASS /"`** rewrites each line in-flight by anchoring (`^`) the start of the line and prepending the `bandit24` password plus a space.
* **`nc localhost 30002`** keeps one TCP file descriptor open, drains stdin into the kernel’s socket send buffer (`SO_SNDBUF`), and streams the daemon’s responses to stdout.
* **`tee`** duplicates a stream to both stdout and a file so you can inspect the full attempt log or server replies after the pipe finishes.

**Further reading:**

* <a href="https://man7.org/linux/man-pages/man1/seq.1.html" target="_blank" rel="noopener">`seq` manual</a> · <a href="https://linux.die.net/man/1/nc" target="_blank" rel="noopener">`nc` (netcat)</a>

## Solution

1. **Confirm the prompt (optional)**

   ```bash
   nc localhost 30002
   # You'll see a prompt asking for "password for bandit24 and the secret pincode"
   ```

   *Why?* Before automating anything against a network daemon, always fingerprint the exact wire protocol manually. Here you learn three critical facts: it expects `<password> <pin>` separated by a single space on one line, it echoes a failure message and keeps the socket open for another try, and it uses `\n` line delimiters.

   ![prompt placeholder](/assets/images/bandit/level-24-to-25/prompt.jpg)

2. **Brute-force all 4-digit pins in a single connection**

   ```bash
   PASS='gb8KRRCsshuZXI0tUuR6ypOFjiZbf3G8'
   seq -w 0000 9999 | sed "s/^/$PASS /" | tee /tmp/b25_attempts.log | nc localhost 30002 | tee /tmp/b25_output.log
   ```

   *Why?*

   * Single quotes around `PASS` protect against accidental shell expansion if a password ever contains `$` or `!`.
   * `seq -w` generates `0000…9999` with fixed 4-character width.
   * `sed "s/^/$PASS /"` prefixes each pin with your password plus a space. (Double quotes are intentional here so `$PASS` expands inside the `sed` expression.)
   * `nc localhost 30002` sends all 10,000 attempts over **one** TCP session instead of 10,000 handshakes.
   * `tee` saves both what we sent (`/tmp/b25_attempts.log`) and what the daemon sent back (`/tmp/b25_output.log`), which is invaluable if `nc` closes mid-stream or your terminal scrollback overflows. Remember `/tmp` is world-readable on shared boxes—fine for a wargame run, or use `mktemp` for a private directory.

   ![brute force placeholder](/assets/images/bandit/level-24-to-25/brute.jpg)

3. **Extract the password from the output**

   After the loop finishes (or as it runs), look for a line that contains the next password:

   ```bash
   grep -iE 'password|bandit25' /tmp/b25_output.log
   ```

   *Why?* Out of 10,000 response lines, 9,999 are identical "Wrong!" messages. Filtering case-insensitively (`-i`) with extended regex (`-E`) for `password` or `bandit25` (or inverting the match with `grep -v "Wrong!"`) isolates the winning response immediately.

   ![success placeholder](/assets/images/bandit/level-24-to-25/success.jpg)

4. **Log in to the next level (bandit25)**

   ```bash
   exit
   ssh bandit25@bandit.labs.overthewire.org -p 2220
   # paste the password you just found
   ```

### Alternative: Pure Bash (`/dev/tcp`) or Python

If `nc` were missing on a stripped-down box (or if OpenBSD `nc` hangs waiting for input after EOF without `-N`/`-q`), bash itself can open TCP sockets via its virtual `/dev/tcp` device:

```bash
exec 3<>/dev/tcp/localhost/30002
seq -w 0000 9999 | sed "s/^/gb8KRRCsshuZXI0tUuR6ypOFjiZbf3G8 /" >&3
cat <&3 | grep -v "Wrong!"
```

In a real pentest script, Python’s `socket` module is even better because you can check each `recv()` chunk and stop sending the millisecond the password appears instead of blindly pushing all 10,000 lines.

## Password

> This is the password shown in my run; copy the one from your terminal if it differs.

```
iCi86ttT4KSNe1armKiwbQNmB3YJP3q4
```

**Troubleshooting**

* **“Timeout. Exiting.”** → The daemon enforces an idle or total-session timeout. Just re-run the pipeline, or pipe a pre-generated file (`cat /tmp/b25_attempts.log | nc localhost 30002`) so `nc` doesn’t wait on upstream pipes.
* **No output captured?** → Keep `tee /tmp/b25_output.log` in the pipeline. Also note that some `nc` variants close as soon as stdin hits EOF before reading the final socket buffer; adding `-q 1` (GNU/traditional `nc`) or `-w 2` (OpenBSD `nc`) gives the server a second to flush the winning line.
* **Wrong input format** → Make sure each line is exactly `password<space>4digits`. Check `head -n 3 /tmp/b25_attempts.log` to verify there are no extra spaces or `\r` characters.
* **Too slow?** → Avoid `while` / `for` loops calling `nc` per iteration; keep everything inside **one** `nc` session as shown.
* **Accidental newline/extra spaces** → Copy the `bandit24` password carefully; mismatched whitespace causes all 10,000 attempts to fail silently with "Wrong!".

---

## Real-world takeaway

A 4-digit PIN only has $10^4$ possibilities (~13.3 bits of entropy), and allowing unlimited retries on a single keep-alive TCP socket turns brute force from a noisy network scan into a sub-second local pipe. In production services:

* **Bound attempts per connection and per account:** Close the socket or enforce exponential backoff after 3–5 failed tries, regardless of whether the guesses arrive over 1 socket or 10,000.
* **Rate-limit at the daemon, not just the firewall:** Perimeter tools like `fail2ban` often count *new connections* or log lines per IP—meaning a single persistent connection can slip past connection-rate rules if the application doesn’t throttle inside its read loop.
* **Use high-entropy tokens:** Replace short numeric PINs with cryptographically random tokens (128+ bits) or short-lived TOTP/HMAC codes with strict retry windows.

---

## Copy-paste quick run (one shot)

```bash
PASS='gb8KRRCsshuZXI0tUuR6ypOFjiZbf3G8'
seq -w 0000 9999 | sed "s/^/$PASS /" | tee /tmp/b25_attempts.log | nc localhost 30002 | tee /tmp/b25_output.log
grep -iE 'password|bandit25' /tmp/b25_output.log
```

---

**Congrats 🎉** You brute-forced the 4-digit pincode over a single TCP session and grabbed the credentials — welcome to **bandit25**!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
