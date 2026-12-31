---
title: "OverTheWire Bandit — Level 31 → 32"
description: "A step by step tutorial for OverTheWire Bandit Level 31 → 32."
pubDate: "2023-06-25"
slug: "overTheWire-Bandit-Level-31-to-32"
category: "Linux"
series: "bandit"
seriesOrder: 32
difficulty: "Beginner"
tags: ["overthewire", "linux", "bash-cli", "git", "networking", "priv-esc", "ssh"]
officialUrl: "https://overthewire.org/wargames/bandit/bandit32.html"
comments: true
readingTime: 5
---

## Login

Log in as **bandit31** using the password you obtained from Level 30 → 31.

```bash
ssh bandit31@bandit.labs.overthewire.org -p 2220
# password: fb5S2xb7bRyFmAvQYQGEqsbhVyJqhnDy
```

> Why? Each Bandit level is a separate UNIX user. To solve 31 → 32, you must be the `bandit31` user.

## Task

![Task placeholder](/assets/images/bandit/level-31-to-32/task.jpg)

There’s a **git repository** at
`ssh://bandit31-git@localhost:2220/home/bandit31-git/repo`
The password for `bandit31-git` is the **same** as for `bandit31`.

Clone the repo, follow the instructions inside, and obtain the password for **bandit32**.

## A little bit of Theory

Unlike the previous three Git levels, you are not hunting for an existing secret in the repo—you have to **push** a valid commit back to the server and trigger a **server-side Git hook**.

Two Git mechanisms collide here:

1. **`.gitignore` is only an untracked-file filter, not a lock.** Putting `*.txt` in `.gitignore` stops `git status` and `git add .` from picking up `.txt` files automatically, but passing `-f` (`--force`) to `git add` tells Git to stage the file anyway.
2. **Server-side `pre-receive` hooks.** When you `git push`, your client sends a packfile over SSH to `git-receive-pack` on the server. Git places your incoming objects into a temporary quarantine area and executes `hooks/pre-receive` *before* moving `refs/heads/master`:

```text
git push origin master
   │
   ▼  SSH -> git-receive-pack (bandit31-git)
┌────────────────────────────────────────────────┐
│ 1. Receive packfile into quarantine objects    │
│ 2. Run hooks/pre-receive (stdin: old new ref)  │
│    ├─ Checks branch == master                  │
│    ├─ Checks key.txt == "May I come in?\n"     │
│    ├─ Prints password via remote: stderr/out   │
│    └─ Exits non-zero to keep master untouched! │
└────────────────────────────────────────────────┘
```

That non-zero exit at the end is clever multi-user design: the hook validates your commit, prints the **bandit32** password back over the `remote:` channel, and then **declines the push** so `master` stays clean for the next player.

In modern Git servers, incoming packfiles stay inside a temporary quarantine directory (`GIT_QUARANTINE_PATH`) while `pre-receive` runs. Because the hook receives `<old-oid> <new-oid> <refname>` on standard input before any branch pointer moves, the server script can inspect the exact tree you tried to push via `git ls-tree "$new_oid"` and `git cat-file -p "$new_oid:key.txt"` without ever letting unvalidated objects permanently pollute `master`. If the hook exits with status `0`, Git promotes the objects and updates the ref; if it exits non-zero, Git drops the quarantine directory and discards the ref update. Notice also that `.gitignore` rules are only evaluated client-side when staging untracked files—the server's `pre-receive` hook never blocks a commit just because `.gitignore` matches its filename.

**Further reading:**

* <a href="https://git-scm.com/docs/gitignore" target="_blank" rel="noopener">`.gitignore` manual</a>
* <a href="https://git-scm.com/docs/git-add" target="_blank" rel="noopener">`git add` manual</a>
* <a href="https://git-scm.com/docs/git-push" target="_blank" rel="noopener">`git push` manual</a>

## Solution

1. **Clone to a writable temp dir and open the repo**

   ```bash
   WORKDIR=$(mktemp -d)
   cd "$WORKDIR"
   git clone ssh://bandit31-git@localhost:2220/home/bandit31-git/repo "repo-$RANDOM"
   cd repo-*
   ls -la
   cat README.md
   ```

   *Why?* `/tmp` is writable, and `README.md` gives the exact specification: **create `key.txt` with content `May I come in?` and push it to branch `master`.** Notice `ls -la` also reveals a `.gitignore` file containing `*.txt`.

   ![clone placeholder](/assets/images/bandit/level-31-to-32/clone.jpg)

2. **Create the required file with the exact content**

   ```bash
   printf 'May I come in?\n' > key.txt
   ```

   *Why?* `printf` guarantees exact bytes—no accidental leading spaces, wrong quotes, or missing trailing newline. Server-side validation scripts typically compare file contents strictly.

3. **Stage the file (force add if it’s ignored)**

   ```bash
   git add key.txt 2>/dev/null || git add -f key.txt
   git commit -m "Add key.txt as requested"
   ```

   *Why?* Because `.gitignore` matches `*.txt`, plain `git add key.txt` refuses to stage it and prints an ignore warning. Passing `-f` overrides `.gitignore` and writes `key.txt` into the Git index (`.git/index`), after which `git commit` snapshots it into a new commit on `master`.

   ![git add](/assets/images/bandit/level-31-to-32/gitadd.jpg)

4. **Push to `master` and read the hook output**

   ```bash
   git push origin master
   ```

   *Why?* Pushing invokes the remote `pre-receive` hook. When it verifies `key.txt` on `master`, it streams lines prefixed with `remote:` containing the **bandit32** password. Even though Git prints `[remote rejected] master -> master (pre-receive hook declined)` right after, the validation succeeded and you already have the password.

   ![push placeholder](/assets/images/bandit/level-31-to-32/push.jpg)

### Alternative: inspecting ignore rules & byte-exactness first

Before forcing anything into the index, you can check *which* ignore pattern is blocking a file and verify the exact bytes you wrote:

```bash
git check-ignore -v key.txt
od -c key.txt
```

`git check-ignore -v` prints the exact file and line number (`.gitignore:1:*.txt`) responsible for ignoring `key.txt`, and `od -c` shows every character including `\n` (helpful if you suspect stray `\r\n` endings from a Windows editor or extra whitespace). You can also inspect the staged blob hash directly with `git ls-files --stage` to confirm `key.txt` is actually recorded in `.git/index` before committing, and `git log -1 --stat` right after committing to verify `key.txt` is included in the commit tree.

Also, if you ever hit a stripped container where `git commit` complains about a missing `user.name` or `user.email`, pass them inline for that single commit without writing a global `~/.gitconfig`:

```bash
git -c user.name="bandit31" -c user.email="bandit31@localhost" commit -m "Add key.txt"
```

## Password

> Copy the password the server prints during the `git push`. (Replace the placeholder below with yours.)

```
3O9RfhqyAlVBEZpVb6LYStshZoqoSx5K
```

---

## Common push failures

* **"The following paths are ignored by one of your .gitignore files: key.txt"** → Expected because of `*.txt` in `.gitignore`. Stage it with `git add -f key.txt`.
* **Hook says "Wrong!" or rejects without a password** → Verify three things: the filename is lowercase `key.txt`, the content is **exactly** `May I come in?` (capital `M`, capital `I`, question mark, UNIX LF newline), and you committed and pushed to `master`, not another branch.
* **`[remote rejected] ... (pre-receive hook declined)`** → Normal! Check the `remote:` lines immediately above the rejection summary; the password is printed there.
* **Auth prompt** → Enter your **bandit31** password when SSH asks for `bandit31-git@localhost` on port `2220`.

---

## Real-world takeaway

Two separate security myths show up in this single level:

1. **`.gitignore` is not a secret boundary.** Developers frequently assume adding `.env` or `*.pem` to `.gitignore` prevents accidental commits, but `.gitignore` is purely advisory—`git add -f` bypasses it, and any file tracked *before* `.gitignore` was updated stays tracked indefinitely. Real protection requires keeping secrets out of the repo directory altogether and enforcing server-side push scanning.
2. **Git hooks execute code inside the server's trust boundary.** A `pre-receive` hook runs with the privileges of the Git service account (`bandit31-git` or `git`). Historically, naive hooks that interpolate untrusted branch names, commit messages, or pushed filenames into unquoted shell commands (`eval`, `sh -c`, unquoted `$ref`) have turned simple `git push` permissions into full server-side remote code execution—and verbose hook `stderr` output leaks server internals straight back to the client over `remote:`.

---

**Congrats 🎉** You used a server-side Git hook to validate a push and reveal the next secret. On to **bandit32**!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
