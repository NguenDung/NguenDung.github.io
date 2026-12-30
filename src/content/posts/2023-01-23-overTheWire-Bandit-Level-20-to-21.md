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
readingTime: 2
---

## Login

Log in as **bandit20** using the password you obtained from Level 19 → 20.

```bash
ssh bandit20@bandit.labs.overthewire.org -p 2220
# password: 0qXahG8ZjOVMN9Ghs7iOWsCfZyXOUbYO
````

> Why? Each Bandit level is a separate UNIX user. To solve 20 → 21, you must be the `bandit20` user.

## Task

![Task placeholder](/assets/images/bandit/level-20-to-21/task.jpg)

There is a **setuid helper** called **`suconnect`** in your home.
`suconnect` will **connect to a TCP port on localhost** and expects you to send the **current password** (for `bandit20`).
If the password is correct, it returns the **password for bandit21** over the same connection.

## A little bit of Theory

* **setuid** binaries run with the **effective UID of the file owner**. Here, `suconnect` is owned by `bandit21`, so the connection it makes and the check it performs happen as `bandit21`.
* Plan:

  1. Start a **Netcat listener** on `localhost:<PORT>`.
  2. Run `./suconnect <PORT>` so it dials your listener.
  3. Type the **bandit20 password** into the listener → it replies with the **bandit21 password**.
* Netcat flavors:

  * OpenBSD: `nc -l 12345`
  * Traditional: `nc -l -p 12345`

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

   *Why?* Confirms setuid (`-rwsr-x---`) and usage `suconnect <port>`.

   ![inspect placeholder](/assets/images/bandit/level-20-to-21/inspect.jpg)

2. **Start a listener on a random high port (Terminal A)**

   ```bash
   PORT=$(shuf -i 20000-65000 -n 1); echo "Using port: $PORT"
   nc -l $PORT       # or: nc -l -p $PORT
   ```

   *Why?* Avoid port collisions on the shared host.

3. **Run the connector (Terminal B)**

   ```bash
   ./suconnect $PORT
   ```

   *Why?* `suconnect` (running as `bandit21`) connects to your listener and waits for a line.

   ![suconnect placeholder](/assets/images/bandit/level-20-to-21/suconnect.jpg)

4. **Send the current password (Terminal A)**

   Paste the **bandit20** password and press **Enter**:

   ```
   0qXahG8ZjOVMN9Ghs7iOWsCfZyXOUbYO
   ```

   You should receive the **bandit21** password back.

   ![receive placeholder](/assets/images/bandit/level-20-to-21/receive.jpg)

5. **Copy the printed password** (no trailing spaces/newlines).

6. **Log into the next level (bandit21)**

   ```bash
   exit
   ssh bandit21@bandit.labs.overthewire.org -p 2220
   # paste the password you just obtained
   ```

## Password

> This is the password from my run; if yours differs, use the one that your terminal printed.

```
EeoULMCra2q0dSkYj561DX7s1CpBuOBt
```

**Troubleshooting**

* **`nc: Address already in use`** → Pick another port, e.g. `PORT=$(shuf -i 30000-65000 -n 1)`.
* **No response after typing** → Press **Enter** to send a newline.
* **`Connection refused`** → Start the listener first, then run `./suconnect`.
* **Only one terminal?** → Use `tmux` (`tmux; Ctrl+B "`) or a second SSH session.
* **Garbage/extra spaces** → Type the password carefully; only the exact line plus newline.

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

**Congrats 🎉** You used a setuid connector and a local listener to exfiltrate the next password — welcome to **bandit21**!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)

