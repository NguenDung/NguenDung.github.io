---
title: "OverTheWire Bandit — Level 25 → 26"
description: "A step by step tutorial for OverTheWire Bandit Level 25 → 26."
pubDate: "2023-06-04"
slug: "overTheWire-Bandit-Level-25-to-26"
category: "Linux"
series: "bandit"
seriesOrder: 26
difficulty: "Beginner"
tags: ["overthewire", "linux", "bash-cli", "ssh", "permissions", "networking"]
officialUrl: "https://overthewire.org/wargames/bandit/bandit26.html"
comments: true
readingTime: 5
---

## Login

Log in as **bandit25** using the password you obtained from Level 24 → 25.

```bash
ssh bandit25@bandit.labs.overthewire.org -p 2220
# password: iCi86ttT4KSNe1armKiwbQNmB3YJP3q4
```

> Why? Each Bandit level is a separate UNIX user. To solve 25 → 26, you must be the `bandit25` user.

## The Setup

![Task placeholder](/assets/images/bandit/level-25-to-26/task.jpg)

Inside `bandit25`’s home directory sits a **private SSH key** (`bandit26.sshkey`) for `bandit26`.
Normally that would be game over in ten seconds—except `bandit26`’s login shell is set to **`/usr/bin/showtext`**, which runs the pager `more` on a banner file and immediately closes your SSH session.
Your job is to figure out how to break out of that pager before it exits and grab the password for **bandit26**.

## How the Shell Trap Actually Works

When you authenticate over SSH, `sshd` looks up the target user in `/etc/passwd` and reads the 7th colon-separated field (the login shell). For a normal user, that’s `/bin/bash`. For `bandit26`, it’s `/usr/bin/showtext`.

Inside `/usr/bin/showtext`, the script does something subtle:

```text
sshd (bandit26)
  └── execve("/usr/bin/showtext")
        └── exec more ~/text.txt      <-- `exec` replaces showtext's PID!
              │
              ├── if terminal rows >= file height: prints file & exit(0) -> SSH closes
              └── if terminal rows <  file height: pauses at "--More--"
                    │
                    └── press 'v' ──► forks $VISUAL / vi / vim
                                        │
                                        └── :set shell=/bin/bash + :shell ──► bash!
```

Two classic UNIX mechanics make this escape possible:

1. **Terminal geometry (`TIOCGWINSZ`) controls `more`:** When SSH allocates a pseudo-terminal (PTY), it forwards your local window dimensions (rows and columns) to the remote kernel. `more` queries those dimensions via the `TIOCGWINSZ` `ioctl`. If `~/text.txt` fits inside your terminal height, `more` dumps the whole text to stdout and exits—meaning SSH sees the login process end and hangs up. If you shrink your terminal height smaller than `text.txt`, `more` cannot fit it on one screen, switches `/dev/tty` into interactive paging mode, and pauses at `--More--`.
2. **Pager editor escape + `SHELL` inheritance:** Interactive `more` binds the **`v`** key to open the current file in an editor (`$VISUAL`, `$EDITOR`, or `vi`/`vim` by default). Once you’re inside Vim, you might think `:shell` or `:!id` would instantly give you a shell—except Vim uses the `SHELL` environment variable to decide *which* shell binary to spawn, and `sshd` set `SHELL=/usr/bin/showtext` from `/etc/passwd`! Overriding Vim’s internal option with `:set shell=/bin/bash` breaks that loop cleanly.

**Further reading:**

* <a href="https://man7.org/linux/man-pages/man1/more.1.html" target="_blank" rel="noopener">`more(1)` manual</a>
* <a href="https://www.vim.org/docs.php" target="_blank" rel="noopener">Vim documentation</a>

## Breaking Out Step by Step

1. **Inspect the home directory**

   ```bash
   ls -la
   ```

   *Why?* Confirms the presence of `bandit26.sshkey` and checks its permissions (SSH refuses private keys that are readable by group/others, though here `bandit25` owns it with `0600` or readable-only-to-you permissions).

   ![ls placeholder](/assets/images/bandit/level-25-to-26/ls.jpg)

2. **Check the shell of bandit26**

   ```bash
   grep '^bandit26:' /etc/passwd
   ```

   Output shows:

   ```
   bandit26:x:11026:11026:bandit level 26:/home/bandit26:/usr/bin/showtext
   ```

   *Why?* Confirms that `bandit26` does not spawn `/bin/bash` on login, but `/usr/bin/showtext` (and gives you UID/GID `11026` as well as `/home/bandit26`).

   ![passwd placeholder](/assets/images/bandit/level-25-to-26/passwd.jpg)

3. **Inspect the `showtext` script**

   ```bash
   cat /usr/bin/showtext
   ```

   It runs:

   ```bash
   #!/bin/sh
   export TERM=linux
   exec more ~/text.txt
   exit 0
   ```

   *Why?* Reading the wrapper tells you everything: `export TERM=linux` guarantees cursor-capable terminal handling for pagers/editors, and `exec more ~/text.txt` replaces the shell process directly with `more` (notice `exit 0` after `exec` is unreachable dead code). Because `more` is reading a regular file (`~/text.txt`) rather than a pipe, the `v` edit binding is enabled.

   ![showtext placeholder](/assets/images/bandit/level-25-to-26/showtext.jpg)

4. **Log in as `bandit26` with the SSH key**

   ```bash
   ssh -i bandit26.sshkey -p 2220 bandit26@localhost
   ```

   *Why?* Authenticates locally to `sshd` on port `2220` using the private key instead of a password.

   If your terminal is tall, `more` prints the whole file and kicks you straight back to `bandit25` (`Connection to localhost closed.`).
   → **Fix:** Resize your terminal window down to **~5–10 lines tall** *before* running `ssh` (or while running it) so `more` stops at the `--More--` prompt.

   ![ssh placeholder](/assets/images/bandit/level-25-to-26/ssh.jpg)

5. **Escape into Vim, then Bash**

   * Inside `more` at `--More--`, press **`v`** → this launches Vim on `text.txt`. (Once Vim opens, you can maximize your terminal window again so it’s comfortable to read!)
   * In Vim, type:

     ```
    :set shell=/bin/bash
    :shell
     ```

   *Why?* `:set shell=/bin/bash` overrides Vim’s `SHELL` setting (which defaulted to `/usr/bin/showtext`), and `:shell` spawns an interactive `/bin/bash` process running with `bandit26`’s UID/GID. Keep this shell handy—you’ll need `bandit26` again right away in Level 26 → 27.

   ![vim escape placeholder](/assets/images/bandit/level-25-to-26/vim.jpg)

6. **Read the password**

   ```bash
   cat /etc/bandit_pass/bandit26
   ```

   Output:

   ```
   s0773xxkk0MXfdqOfPRVr9L3jJBUOgCZ
   ```

   *Why?* Now that you hold a real shell as `bandit26`, `/etc/bandit_pass/bandit26` (mode `0400`, owned by `bandit26`) is readable.

   ![password placeholder](/assets/images/bandit/level-25-to-26/password.jpg)

### Skipping the Subshell (Vim Shortcut)

Once you’re inside Vim, you don’t strictly have to spawn Bash just to read a file—Vim itself is running as `bandit26`. Running `:e /etc/bandit_pass/bandit26` (or `:r /etc/bandit_pass/bandit26`) opens the password file directly inside the editor buffer. That said, spawning `:shell` is still better practice here because Level 26 → 27 starts right inside `bandit26`’s shell.

## Password

> This is the password I got; copy yours from your own run.

```
s0773xxkk0MXfdqOfPRVr9L3jJBUOgCZ
```

**Troubleshooting**

* **Immediately disconnected (`Connection to localhost closed`)?** → Your terminal window has more rows than `text.txt` has lines. Shrink the window until it’s very short (~5–8 lines), then re-run `ssh`.
* **`:shell` kicks you out or shows the banner again?** → You forgot `:set shell=/bin/bash` before running `:shell` (or `:!bash` works too, though `:set shell=/bin/bash` fixes all subsequent `:!` commands).
* **Can’t escape from `more`?** → Make sure you’re sitting at `--More--(XX%)` and press lowercase **`v`** (not `Ctrl+V` or `Esc`). If your terminal still won’t fit, try `stty rows 5` locally before SSHing.
* **Permission errors on ssh key** → Ignore if just checking; `bandit26.sshkey` is already locked down properly for `bandit25`.

---

## Hardening note: Restricted Shells & Pagers

Using a wrapper script around `more`, `less`, or `man` as a "kiosk" or restricted login shell is a classic GTFOBins footgun. Interactive UNIX utilities were designed for convenience, not isolation: `more` and `less` both invoke `$EDITOR`/`vi` (`v`) and shell escapes (`!`), and `vim` exposes `:shell`, `:!`, and `:python3`.

If an account truly should only display text or run one command over SSH:

* Never rely on a pager for confinement. Print the text with `cat` (non-interactive) and exit, or use `ForceCommand` with `PermitTTY no` and `AllowTcpForwarding no` in `sshd_config`.
* If an interactive pager is unavoidable, set `LESSSECURE=1` (for `less`, which disables shell escapes, editing, and pipe commands) and force restricted editors (`rvim`)—or better yet, drop the shell altogether with `/usr/sbin/nologin`.

---

**Congrats 🎉** You successfully escaped a restricted shell using `more → vim → bash` and obtained the credentials for **bandit26**!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
