---
title: "OverTheWire Leviathan — Level 3 → 4"
description: "A step by step tutorial for OverTheWire Leviathan Level 3 → 4."
pubDate: "2023-12-07"
slug: "overTheWire-Leviathan-Level-3-to-4"
category: "Linux"
series: "leviathan"
seriesOrder: 4
difficulty: "Beginner"
tags: ["overthewire", "linux", "priv-esc", "suid", "ltrace-strace", "ssh"]
officialUrl: "https://overthewire.org/wargames/leviathan/leviathan4.html"
comments: true
readingTime: 2
---

---

## Login

Log in as **leviathan3** using the password from Level 2 → 3.

```bash
ssh leviathan3@leviathan.labs.overthewire.org -p 2223
# password: f0n8h2iWLP
```

> Why? Each Leviathan level is a different UNIX user. To solve 3 → 4, you must be `leviathan3`.

---

## Task

There’s a **SUID** binary named `level3` in the home directory. Find the password for **leviathan4**.

---

## A little bit of Theory

* **SUID binaries** run with the **owner’s** privileges (here: `leviathan4`).
* **`ltrace`** shows **library calls** and their arguments (e.g., `strcmp`), which often leaks the expected password.
* Many “password checkers” simply do `strcmp(user_input, "secret")`.

**Further reading:**

* <a href="https://man7.org/linux/man-pages/man1/ltrace.1.html" target="_blank" rel="noopener">`ltrace` — Linux man page</a>
* <a href="https://en.wikipedia.org/wiki/Setuid" target="_blank" rel="noopener">`setuid` — Wikipedia</a>
* <a href="https://man7.org/linux/man-pages/man3/strcmp.3.html" target="_blank" rel="noopener">`strcmp(3)` manual</a>

---

## Solution

1. **List files and spot SUID binary**

   ```bash
   ls -la
   ```

   *Why?* We confirm `level3` is owned by `leviathan4` and has the SUID bit.

   ![inspect](/assets/images/leviathan/level-3-to-4/inspect.jpg)

2. **Run it once to see behavior**

   ```bash
   ./level3
   # Enter anything, e.g. Ahdiemoo1j
   ```

   *Why?* Baseline: it prompts for a password and prints “WRONG”.

   ![run](/assets/images/leviathan/level-3-to-4/run.jpg)

3. **Trace with `ltrace` to leak the real string**

   ```bash
   ltrace ./level3
   # when prompted, type: test
   ```

   *Why?* The trace shows `strcmp("test\n", "snlprintf\n")` → expected password is **snlprintf**.

   ![ltrace](/assets/images/leviathan/level-3-to-4/ltrace.jpg)

4. **Use the discovered password to get a subshell**

   ```bash
   ./level3
   Enter the password> snlprintf
   $ whoami
   leviathan4
   ```

   *Why?* SUID program spawns a shell running as **leviathan4**.

   ![shell](/assets/images/leviathan/level-3-to-4/shell.jpg)

5. **Read the real password from `/etc/leviathan_pass`**

   ```bash
   cat /etc/leviathan_pass/leviathan4
   ```

   *Why?* All level credentials live here.

   ![decrypt](/assets/images/leviathan/level-3-to-4/decrypt.jpg)

---

## Password

```
WG1egElCvO
```

---

## Troubleshooting

* **`ltrace` shows no `strcmp`?** Make sure you’re tracing `./level3` (not through a shell wrapper).
* **Typed `snlprintf` but still “WRONG”?** Remember `fgets` includes the newline automatically when you press **Enter** — you just type `snlprintf` then hit Enter.
* **No subshell prompt (`$`) after success?** Try `whoami` anyway; some shells don’t change the prompt string.

---

## Copy-paste quick run

```bash
ssh leviathan3@leviathan.labs.overthewire.org -p 2223
# password: f0n8h2iWLP

ls -la                    # see SUID ./level3
ltrace ./level3           # strcmp(..., "snlprintf\n")

./level3                  # enter: snlprintf
whoami                    # → leviathan4
cat /etc/leviathan_pass/leviathan4
# → WG1egElCvO
```

---

**Congrats 🎉** You used **`ltrace`** to catch a lazy `strcmp` password check and escalated via **SUID**. On to **leviathan4**!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
