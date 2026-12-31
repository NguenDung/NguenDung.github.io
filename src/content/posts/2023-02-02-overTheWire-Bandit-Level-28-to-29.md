---
title: "OverTheWire Bandit — Level 28 → 29"
description: "A step by step tutorial for OverTheWire Bandit Level 28 → 29."
pubDate: "2023-06-16"
slug: "overTheWire-Bandit-Level-28-to-29"
category: "Linux"
series: "bandit"
seriesOrder: 29
difficulty: "Beginner"
tags: ["overthewire", "linux", "bash-cli", "permissions", "git", "networking", "ssh"]
officialUrl: "https://overthewire.org/wargames/bandit/bandit29.html"
comments: true
readingTime: 5
---

## Login

Log in as **bandit28** using the password you obtained from Level 27 → 28.

```bash
ssh bandit28@bandit.labs.overthewire.org -p 2220
# password: Yz9IpL0sBcCeuG7m9uQFt8ZNpS4HZRcN
```

> Why? Each Bandit level is a separate UNIX user. To solve 28 → 29, you must be the `bandit28` user.

## The Objective

![Task placeholder](/assets/images/bandit/level-28-to-29/task.jpg)

There is another **git repository** waiting at:

```
ssh://bandit28-git@localhost:2220/home/bandit28-git/repo
```

The password for **bandit28-git** is the same as for **bandit28**.
Clone the repo, hunt through the revisions, and recover the password for **bandit29**.

## Theory: Reading Redaction Diffs

In Level 27 → 28, we looked at how Git stores snapshots as blobs and trees inside `.git/objects/`. This level shows the exact same underlying storage from an **incident-forensics angle**: someone accidentally committed a live password to `README.md`, realized their mistake, and pushed a follow-up commit to "fix" it by replacing the secret with `xxxxxxxxxx`.

When you inspect that fix commit with `git show <hash>`, Git takes two trees—the parent commit’s tree (`a/README.md`) and the new commit’s tree (`b/README.md`)—and runs a unified diff between them on the fly:

```text
  Parent Commit Tree                "fix info leak" Commit Tree
  ┌─────────────────────────┐       ┌─────────────────────────┐
  │ password: <REAL_SECRET> │  ───► │ password: xxxxxxxxxx    │
  └─────────────────────────┘       └─────────────────────────┘
                     │                         │
                     └──────── git show ───────┘
                                  │
                                  ▼
                      @@ -x,y +x,y @@
                      -password: <REAL_SECRET>   <-- deleted line!
                      +password: xxxxxxxxxx      <-- redacted replacement
```

Two practical lessons fall straight out of this:

* **Snapshots first, diffs on demand:** Internally, Git stores full file snapshots in each commit’s tree (later delta-compressed inside `.git/objects/pack/*.pack` for disk efficiency), not a chain of forward diffs. When you run `git show <hash>`, Git compares the commit’s snapshot against its parent’s snapshot and prints unified diff headers (`--- a/README.md`, `+++ b/README.md`, `@@ ... @@`) highlighting removed lines with `-` and added lines with `+`.
* **Why `git blame` isn’t enough:** If you ran `git blame README.md`, the `xxxxxxxxxx` line would only point to the *redaction* commit. You have to read the diff (`git show` or `git log -p README.md`) to see the `-` line that was removed.
* **Commit messages are breadcrumbs:** Developers love writing honest messages like `"fix info leak"`, `"remove hardcoded key"`, or `"oops"`. To anyone auditing a repo, those messages act like giant neon arrows pointing directly at the exact commit where the secret was stripped out.

**Further reading:**

* <a href="https://git-scm.com/docs/git-log" target="_blank" rel="noopener">`git log` manual</a> · <a href="https://git-scm.com/docs/git-show" target="_blank" rel="noopener">`git show` manual</a>

## Investigation & Recovery

1. **Clone the repository to a writable temp folder**

   ```bash
   WORKDIR=$(mktemp -d)
   cd "$WORKDIR"
   git clone ssh://bandit28-git@localhost:2220/home/bandit28-git/repo "repo-$RANDOM"
   cd repo-*
   ```

   *Why?* `/home/bandit28` isn’t writable, so `mktemp -d` gives us a safe, clean directory under `/tmp` with restrictive permissions. The remote user `bandit28-git` over port `2220` authenticates using your **bandit28** password.

   ![git clone placeholder](/assets/images/bandit/level-28-to-29/git-clone.jpg)

2. **Open the `README.md` to see what’s currently shown**

   ```bash
   ls -la
   cat README.md
   ```

   *Why?* Checking the working tree at `HEAD` confirms the layout of the project. Here `README.md` mentions credentials for `bandit29`, except the actual password field has been masked out as `xxxxxxxxxx`—a textbook sign that the real value existed in an earlier revision.

   ![readme placeholder](/assets/images/bandit/level-28-to-29/readme.jpg)

3. **List commit history and spot the suspicious one**

   ```bash
   git log --oneline --decorate
   ```

   *Why?* In one glance, the commit log tells the whole story—you’ll typically see entries like:
   `fix info leak`, `add missing data`, `initial commit`. The `"fix info leak"` commit is our prime target because a patch that *fixes* a leak must touch the leaked string.

   ![git log placeholder](/assets/images/bandit/level-28-to-29/git-log.jpg)

4. **Show the diff of the leaking commit**

   ```bash
   # replace <hash> with the commit ID of "fix info leak"
   git show <hash>
   ```

   *Why?* Looking at the unified diff for `"fix info leak"` shows the red line (`-`) that was deleted and the green line (`+`) `xxxxxxxxxx` that replaced it. That deleted `-` line holds the real **bandit29** password.

   ![git show placeholder](/assets/images/bandit/level-28-to-29/git-show.jpg)

### One-Liner Alternatives

You don’t even have to copy-paste commit hashes manually if you target the file, search diffs directly, or inspect the parent revision:

* **Full patch history for one file:**
  ```bash
  git log -p README.md
  ```
  Streams every diff that ever touched `README.md`, making redactions stick out immediately.
* **Regex search across every diff (`-G`):**
  Running `git log -G 'bandit29|password' -p` filters history down to only commits whose *added or deleted lines* match the pattern—super handy when a real-world repo has hundreds of commits and vague or misleading commit messages.
* **Check out or diff the parent revision directly:**
  If `fix info leak` is `HEAD`, `git show HEAD~1:README.md` (or `git diff HEAD~1 HEAD`) prints the pre-redaction file or diff without changing your working tree or touching `HEAD`. Similarly, `git show <hash>^:README.md` pulls the exact pre-fix version of `README.md` for any arbitrary commit `<hash>`.

---

## Password

> This is the password revealed by the leaking commit on my run:

```
4pT1t5DENaYuqnqvadYs1oE4QLCdjmJ7
```

---

**Troubleshooting**

* **Permission denied (publickey) or connection refused?** → Make sure the URL specifies `bandit28-git@localhost` on port **`2220`** (`ssh://bandit28-git@localhost:2220/home/bandit28-git/repo`) and enter **bandit28**’s password when prompted.
* **“not a git repository”** → Confirm you `cd`’d into the cloned folder (`cd repo-*`) before running `git log` or `git show`.
* **Commit not found / `ambiguous argument`?** → Copy the exact 7-character hash (or full 40-char SHA) printed by `git log --oneline` for `"fix info leak"`, without any trailing punctuation.
* **Nothing in `README.md` except `xxxxxxxxxx`?** → That’s expected in `HEAD`; the real secret lives in the `-` lines of the older revision’s diff.

---

## Hardening note: Secrets, Commit Messages, and Rotation

In real-world bug bounty and incident-response triage, `"fix info leak"` and `"remove secret"` commits are some of the fastest ways attackers find valid cloud keys. Automated scanners watch public Git feeds specifically for commit messages containing words like `secret`, `token`, `leak`, `oops`, and `redact`, then pull the diff to grab the `-` lines seconds after the developer thinks they fixed the problem.

Even rewriting history with `git filter-repo` isn’t enough on its own if:

* **Forks, mirrors, or CI runners** already fetched the old commit hash.
* **Pull request refs** (`refs/pull/*/head`) on GitHub/GitLab keep orphaned commits reachable even after a branch force-push.
* **Local reflogs or clones** still hold the unpruned packfile.

Bottom line: **rotate the credential immediately** the moment it’s committed to a shared remote, scrub history *second*, and wire up secret scanning before commits leave a developer’s laptop.

---

**Congrats 🎉** You performed **git history forensics** to recover a removed secret and unlocked **bandit29**!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
