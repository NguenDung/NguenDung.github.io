---
title: "OverTheWire Leviathan — Level 1 → 2"
description: "A step by step tutorial for OverTheWire Leviathan Level 1 → 2."
pubDate: "2023-11-26"
slug: "overTheWire-Leviathan-Level-1-to-2"
category: "Linux"
series: "leviathan"
seriesOrder: 2
difficulty: "Beginner"
tags: ["overthewire", "linux", "priv-esc", "suid", "ltrace-strace", "ssh"]
officialUrl: "https://overthewire.org/wargames/leviathan/leviathan2.html"
comments: true
readingTime: 2
---

---

## Login

Log in as **leviathan1** using the password from Level 0 → 1.

```bash
ssh leviathan1@leviathan.labs.overthewire.org -p 2223
# password: 3QJ3TgzHDq
````

> Why? Each Leviathan level is a different UNIX user. To solve 1 → 2, you must be `leviathan1`.

---

## Task

OTW says there is a **SUID binary** in the home directory of `leviathan1`.
Your goal: use it to obtain the password for **leviathan2**.

---

## A little bit of Theory

* **SUID**: when an executable has the setuid bit, it runs with the **owner’s** privileges (here, `leviathan2`).
* **`strings`**: prints printable strings inside binaries—sometimes reveals clues.
* **`ltrace`**: traces **library calls** (like `strcmp`) and shows the arguments the program uses—often enough to leak the expected password.

**Further reading:**

* <a href="https://en.wikipedia.org/wiki/Setuid" target="_blank" rel="noopener">setuid (Wikipedia)</a>
* <a href="https://man7.org/linux/man-pages/man1/ltrace.1.html" target="_blank" rel="noopener">ltrace — Linux man page</a>

---

## Solution

1. **Explore the directory**

   ```bash
   ls -la
   ```
   *Why?* `r-s` on the owner means SUID; executing `check` will run as **leviathan2**.

   Look for a SUID binary:

   ```
   -r-sr-x--- 1 leviathan2 leviathan1 15084 Aug 15 13:17 check
   ```

   ![inspect](/assets/images/leviathan/level-1-to-2/inspect.jpg)


---

2. **Run the binary once**

   ```bash
   ./check
   password: test
   Wrong password, Good Bye ...
   ```
    *Why?* Confirms it asks for a password and exits on failure.

   ![run](/assets/images/leviathan/level-1-to-2/run.jpg)


---

3. **Try `strings` for quick wins**

   ```bash
   strings check
   ```
      *Why?* Not all binaries keep secrets as plaintext—so we escalate to tracing.

   You’ll see things like `password:`, `Wrong password, Good Bye ...`, `strcmp`, etc., but **no plaintext secret**.

   ![strings](/assets/images/leviathan/level-1-to-2/strings.jpg)


---

4. **Trace with `ltrace` to catch `strcmp`**

   ```bash
   ltrace ./check
   ```

   Type any guess (e.g., `1341232`) and watch the trace:

   ```
   printf("password: ")                              = 10
   getchar(... )                                     = '1'
   getchar(... )                                     = '3'
   getchar(... )                                     = '4'
   strcmp("134", "sex")                              = -1
   puts("Wrong password, Good Bye ...")              = 29
   +++ exited (status 0) +++
   ```
   *Why?* `ltrace` reveals the exact argument passed to `strcmp`, which is the expected password.

   → The program compares our input to **"sex"**.

   ![ltrace](/assets/images/leviathan/level-1-to-2/ltrace.jpg)


---

5. **Use the discovered password**

   ```bash
   ./check
   password: sex
   $ whoami
   leviathan2
   ```
   *Why?* The SUID binary spawned a subshell running as **leviathan2**.

   ![shell](/assets/images/leviathan/level-1-to-2/shell.jpg)

---

6. **Read the actual level password**

   All level passwords live in `/etc/leviathan_pass/`.

   ```bash
   cat /etc/leviathan_pass/leviathan2
   ```
   *Why?* On Leviathan, the definitive credential is in this path; the SUID shell gives you permission to read it.

   Output:

   ```
   NsN1HwFoyN
   ```

   ![decrypt](/assets/images/leviathan/level-1-to-2/decrypt.jpg)

---

## Password

```
NsN1HwFoyN
```

---

## Troubleshooting

* **`ltrace` shows nothing?** Make sure you’re tracing `./check` directly, not via a shell wrapper.
* **Only gibberish from `strings`?** That’s normal; `ltrace` is the key here.
* **Didn’t get a subshell?** You must type the exact string `sex` when `./check` prompts.

---

## Copy-paste quick run

```bash
ssh leviathan1@leviathan.labs.overthewire.org -p 2223
# password: 3QJ3TgzHDq

ls -la                 # spot SUID ./check
ltrace ./check         # reveals strcmp(..., "sex")
./check
password: sex          # get subshell as leviathan2
whoami                 # → leviathan2
cat /etc/leviathan_pass/leviathan2
# → NsN1HwFoyN
```

---

**Congrats 🎉** You used **`ltrace`** to leak a hard-coded comparison and escalated via a **SUID** binary. On to **leviathan2**!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)


