---
title: "OverTheWire Bandit — Level 20 → 21"
description: "A step by step tutorial for OverTheWire Bandit Level 20 → 21."
pubDate: "2023-05-17"
slug: "overTheWire-Bandit-Level-20-to-21"
category: "Linux"
series: "bandit"
seriesOrder: 21
difficulty: "Beginner"
tags: ["overthewire", "linux", "bash-cli", "suid", "networking", "ssh"]
officialUrl: "https://overthewire.org/wargames/bandit/bandit21.html"
comments: true
readingTime: 6
---

## Login

Log in as **bandit20** using the password you obtained from Level 19 → 20.

```bash
ssh bandit20@bandit.labs.overthewire.org -p 2220
# password: 0qXahG8ZjOVMN9Ghs7iOWsCfZyXOUbYO
```

> Why? Each Bandit level is a separate UNIX user. To solve 20 → 21, you must be the `bandit20` user.

## Task

![Task placeholder](/assets/images/bandit/level-20-to-21/task.jpg)

There is a **setuid helper** called **`suconnect`** in your home directory.
`suconnect` will **connect to a TCP port on localhost** and expects you to send the **current password** (for `bandit20`).
If the password is correct, it returns the **password for `bandit21`** over the same connection.

## Under the Hood: SUID Meets Loopback TCP

Just like `bandit20-do` in the previous level, `suconnect` carries the **setuid** bit (`-rwsr-x---`), except this binary is owned by **`bandit21`**. When the kernel loads it via `execve()`, the process acquires `EUID=bandit21`, which grants it read access to `/etc/bandit_pass/bandit21`. Instead of taking a shell command, `suconnect` acts as a **TCP client** that dials `127.0.0.1:<PORT>` on the loopback interface.

Here is the exact sequence across both terminals:

```text
  Terminal A (bandit20)                       Terminal B (EUID = bandit21)
  ─────────────────────                       ────────────────────────────
  nc -l $PORT  (LISTEN on loopback)
         ▲
         │ 1. TCP 3-way handshake             ./suconnect $PORT
         └─────────────────────────────────── (connects to 127.0.0.1:$PORT)
         │
         │ 2. Send bandit20 password + '\n'
         ───────────────────────────────────▶ checks password line
         │                                    reads /etc/bandit_pass/bandit21
         │ 3. Receive bandit21 password
         ◀─────────────────────────────────── writes password over socket
```

A couple of subtle details explain why this works cleanly:

* **Line-buffered reading:** `suconnect` reads until a newline (`\n`) before validating the password, which is why nothing happens until you press **Enter** in Terminal A. Behind the scenes, the socket receives raw bytes, and the helper looks for a complete line ending in `\n` (or `\r\n` if stripped) before comparing it against the expected `bandit20` password.
* **Loopback isolation & port selection:** On a shared wargame box, hundreds of ports may be busy or even bound by other players. Picking a random high ephemeral port (`20000–65000`) reduces collisions, and `localhost` traffic stays strictly on the `lo` interface without leaving the host. If you want to verify your socket is listening before firing `./suconnect`, `ss -tln` (or `netstat -tln`) will show `LISTEN` on your chosen port—and with OpenBSD `nc`, passing `nc -l 127.0.0.1 $PORT` restricts the bind specifically to `127.0.0.1` instead of wildcard `0.0.0.0`.
* **Netcat syntax varies by distribution:**
  * **OpenBSD `nc`** (modern Debian/Ubuntu default): `nc -l 12345` (or `nc -l 127.0.0.1 12345` to bind loopback explicitly)
  * **Traditional `nc`:** `nc -l -p 12345` (requires `-p` before the port)
* **Why `suconnect` still checks the current password:** Notice that having `EUID=bandit21` lets `suconnect` open `/etc/bandit_pass/bandit21`, while its check on the `bandit20` password acts as an application-level gate so you prove you solved the previous level before it writes the next password onto the TCP stream.

**Further reading:**

* <a href="https://man7.org/linux/man-pages/man7/setuid.7.html" target="_blank" rel="noopener">setuid overview</a>
* <a href="https://linux.die.net/man/1/nc" target="_blank" rel="noopener">`nc` manual</a>

## Solution

1. **Inspect the helper**

   ```bash
   ls -l
   file suconnect
   strings suconnect | head
   ```

   *Why?* `ls -l` confirms the binary is setuid and owned by `bandit21` (`-rwsr-x---`). `file` verifies it is a dynamically linked ELF executable, and `strings` quickly reveals usage strings (`suconnect <port>`) or error messages without needing a full disassembler.

   ![inspect placeholder](/assets/images/bandit/level-20-to-21/inspect.jpg)

2. **Start a listener on a random high port (Terminal A)**

   ```bash
   PORT=$(shuf -i 20000-65000 -n 1); echo "Using port: $PORT"
   nc -l $PORT       # or: nc -l -p $PORT
   ```

   *Why?* `shuf` picks a random port in the high range to avoid `Address already in use` errors from other Bandit players. Keep this terminal open—`nc` blocks in `accept()` waiting for `suconnect` to dial in.

3. **Run the connector (Terminal B)**

   ```bash
   ./suconnect $PORT
   ```

   *Why?* Running `suconnect` in a second SSH session (or a second `tmux` pane) makes it connect to `localhost:$PORT` as `bandit21` and wait for your input.

   ![suconnect placeholder](/assets/images/bandit/level-20-to-21/suconnect.jpg)

4. **Send the current password (Terminal A)**

   Paste the **bandit20** password and press **Enter**:

   ```
   0qXahG8ZjOVMN9Ghs7iOWsCfZyXOUbYO
   ```

   Once `suconnect` verifies the line, it prints a confirmation locally and writes the **bandit21** password back over the TCP socket into Terminal A.

   ![receive placeholder](/assets/images/bandit/level-20-to-21/receive.jpg)

5. **Copy the printed password** (no trailing spaces/newlines).

6. **Log into the next level (bandit21)**

   ```bash
   exit
   ssh bandit21@bandit.labs.overthewire.org -p 2220
   # paste the password you just obtained
   ```

### Single-Terminal Alternative (No Second SSH Needed)

If you don't want to open a second SSH connection or start `tmux`, you can run the listener non-interactively in the background by feeding it the password from a subshell or pipe—just make sure `nc` stays open long enough to receive the reply before exiting on EOF:

```bash
PORT=$(shuf -i 20000-65000 -n 1)
(echo "0qXahG8ZjOVMN9Ghs7iOWsCfZyXOUbYO"; sleep 2) | nc -l $PORT &
sleep 0.5
./suconnect $PORT
```

The `sleep 2` keeps stdin open for two seconds after sending the password so `nc` doesn't tear down the socket before `suconnect` sends the `bandit21` password back. Alternatively, `tmux` (`tmux`, then `Ctrl+B "` to split horizontally) gives you two interactive panes inside a single SSH session.

## Password

> This is the password from my run; if yours differs, use the one that your terminal printed.

```
EeoULMCra2q0dSkYj561DX7s1CpBuOBt
```

**Troubleshooting & Common Gotchas**

* **`nc: Address already in use`** → Another process or player already bound that port. Re-roll with `PORT=$(shuf -i 30000-65000 -n 1)`.
* **No response after typing** → You must press **Enter** to send `\n`; if you piped via `printf` without `\n`, `suconnect` keeps waiting for end-of-line.
* **`Connection refused`** → `suconnect` ran before `nc` finished binding the socket. Start the listener first, verify it is waiting, then run `./suconnect`.
* **Only one terminal?** → Use `tmux` (`tmux; Ctrl+B "`), `screen`, or the backgrounded `(echo ...; sleep 2) | nc -l $PORT &` trick above.
* **Wrong `nc` flags (`nc: invalid option -- 'p'`)** → OpenBSD `nc` rejects `-p` alongside `-l`; drop `-p` and pass just `nc -l $PORT`.
* **Garbage/extra spaces** → Copy only the password characters; trailing spaces cause validation to fail silently or drop the connection.

---

## Copy-paste quick run (two terminals)

```bash
# Terminal A (listener)
PORT=$(shuf -i 20000-65000 -n 1); echo "Using port: $PORT"
nc -l $PORT          # or: nc -l -p $PORT

# Terminal B (connector)
./suconnect $PORT

# Back to Terminal A: paste bandit20 password, press Enter → it prints bandit21 password.
```

---

## Why This Matters in Production

`suconnect` models a real pattern—**user-controlled callback targets**—that frequently turns into security bugs when privileged processes or internal services make outbound connections based on untrusted input:

* **Loopback SSRF & local port hijacking:** If a privileged daemon connects to a user-supplied port on `localhost`, an unprivileged local user can spin up a listener on that port to intercept credentials, tokens, or plaintext protocol traffic—or redirect the daemon toward another sensitive local service (like Redis, a database admin port, or a local metadata proxy).
* **Trusting `localhost` without peer authentication:** Loopback sockets do not automatically prove which local user sits on the other end. On multi-user Linux hosts, services listening on `127.0.0.1` are reachable by *every* local user unless the service uses **Unix domain sockets** (`AF_UNIX`) protected by filesystem permissions (`0600` / `0660`) and kernel `SO_PEERCRED` checks to verify the connecting PID/UID.
* **Shared-secret validation over plaintext sockets:** Passing secrets in cleartext over local TCP assumes no local process can sniff or race the port. Binding to an explicit `0600` Unix socket owned by the target user eliminates both port-collision races and cross-user interception.

---

**Congrats 🎉** You used a setuid connector and a local listener to exfiltrate the next password — welcome to **bandit21**!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
