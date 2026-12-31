---
title: "OverTheWire Bandit — Level 30 → 31"
description: "A step by step tutorial for OverTheWire Bandit Level 30 → 31."
pubDate: "2023-06-21"
slug: "overTheWire-Bandit-Level-30-to-31"
category: "Linux"
series: "bandit"
seriesOrder: 31
difficulty: "Beginner"
tags: ["overthewire", "linux", "bash-cli", "git", "networking", "ssh"]
officialUrl: "https://overthewire.org/wargames/bandit/bandit31.html"
comments: true
readingTime: 5
---

## Login

Log in as **bandit30** using the password you obtained from Level 29 → 30.

```bash
ssh bandit30@bandit.labs.overthewire.org -p 2220
# password: qp30ex3VLz5MDG1n91YowTv4Q8l7CDZL
```

> Why? Each Bandit level is a separate UNIX user. To solve 30 → 31, you must be the `bandit30` user.

## Task

![Task placeholder](/assets/images/bandit/level-30-to-31/task.jpg)

There is a **git repository** at
`ssh://bandit30-git@localhost:2220/home/bandit30-git/repo`
The password for `bandit30-git` is the **same** as for `bandit30`.
Clone the repo and find the password for **bandit31**.

## A little bit of Theory

After checking commit history (Level 28) and branches (Level 29), there is one more place Git hides data outside your working directory: **tags**.

Git actually has two very different kinds of tags under `.git/refs/tags/`:

1. **Lightweight tags** — just a plain pointer file containing a commit SHA-1, identical to a static branch.
2. **Annotated tags** (`git tag -a`) — a **real Git object** stored in `.git/objects/` with its own SHA-1 hash, tagger identity, timestamp, optional GPG signature, and a freeform text message.

```text
.git/refs/tags/secret
        │
        ▼
┌─────────────────────────────┐
│ tag object (annotated)      │
│  object: <commit-sha1>      │
│  type:   commit             │
│  tag:    secret             │
│  tagger: ...                │
│  ─────────────────────────  │
│  <tag message: password!>   │
└───────┬─────────────────────┘
        │
        ▼
  commit object ──▶ tree ──▶ README.md blob ("just an empty file...")
```

That object layout explains why `git log --all` alone can trick you: `git log` walks **commit** objects and only prints the tag *name* (`(tag: secret)`) as a decoration, skipping the tag object's message body. To read what is inside an annotated tag, you have to inspect the tag object itself.

Under the hood, every object inside `.git/objects/` (whether `blob`, `tree`, `commit`, or `tag`) is stored zlib-compressed with a header of `<type> <size>\0`, addressed by the SHA-1 digest of that header plus payload. When `git tag -a` creates an annotated tag, Git hashes the tag metadata and message into a new `tag` object, writes it to `.git/objects/`, and stores that `tag` object's SHA-1 inside `.git/refs/tags/<name>`. That is why `git rev-parse secret` returns the hash of the **tag object**, whereas `git rev-parse secret^{commit}` dereferences it down to the underlying commit hash.

* `git tag -l` — list all tags in `refs/tags/`
* `git show <tag>` — display the tag object metadata, message, and target commit
* `git cat-file -p <tag>` — pretty-print the raw Git tag object without diff noise
* `git cat-file -t <tag>` — check whether a ref points to a `tag` object (annotated) or directly to a `commit` (lightweight)

**Further reading:**

* <a href="https://git-scm.com/docs/git-tag" target="_blank" rel="noopener">`git tag` manual</a>
* <a href="https://git-scm.com/docs/git-cat-file" target="_blank" rel="noopener">`git cat-file` manual</a>

## Solution

1. **Clone the repository into a writable temp dir**

   ```bash
   WORKDIR=$(mktemp -d)
   cd "$WORKDIR"
   git clone ssh://bandit30-git@localhost:2220/home/bandit30-git/repo "repo-$RANDOM"
   cd repo-*
   ```

   *Why?* `/tmp` is writable (unlike `/home/bandit30`), and `mktemp -d` gives you a private directory owned by `bandit30`. When prompted for `bandit30-git@localhost`'s password, use your **bandit30** password (`qp30ex3VLz5MDG1n91YowTv4Q8l7CDZL`).

   ![git clone placeholder](/assets/images/bandit/level-30-to-31/git-clone.jpg)

2. **Quick look at the repo**

   ```bash
   ls -la
   cat README.md
   ```

   *Why?* Always check the working tree and `git branch -a` / `git log` first to rule out earlier tricks. Here `README.md` looks empty or unhelpful ("just an empty file... move along"), and there are no extra branches or leaking commits—pointing us straight toward Git refs outside `refs/heads/`.

   ![ls placeholder](/assets/images/bandit/level-30-to-31/ls.jpg)

3. **List tags**

   ```bash
   git tag -l
   ```

   You should see something like:

   ```
   secret
   ```

   *Why?* `git clone` fetches `refs/tags/*` automatically alongside branches. Seeing a tag literally named `secret` confirms the target is an annotated tag (or points to a hidden commit).

4. **Show the tag’s contents**

   ```bash
   git show secret
   # alt: git cat-file -p secret
   ```

   *Why?* `git show secret` dereferences `refs/tags/secret`, prints the tagger header and the annotated **tag message**—which contains the **bandit31** password—and then prints the underlying commit. Using `git cat-file -p secret` prints *only* the raw tag object cleanly without the commit diff beneath it.

   ![git show placeholder](/assets/images/bandit/level-30-to-31/git-show.jpg)

### Alternative: dumping all tag objects in one pass

If a repository has dozens of tags, you do not need to inspect them one by one. You can tell `git tag` to print annotation lines directly, or iterate over every ref in `refs/tags/`:

```bash
git tag -n99
# or inspect every tag object type + raw content:
git for-each-ref refs/tags/ --format='%(refname:short) %(objecttype) -> %(contents)'
```

Checking `%(objecttype)` immediately distinguishes lightweight tags (`commit`) from annotated tags (`tag`) and dumps every tag message in a single command. While you are enumerating a suspect repo, it is also smart to run `git show-ref` without filters so you catch non-standard refs outside `refs/heads/` and `refs/tags/`—for example `refs/notes/*` (Git notes attached after a commit), `refs/replace/*`, or `refs/stash`—all of which live in the same `.git/objects/` store and can carry forgotten text without ever showing up in `ls -la` or `git log`.

Don't forget to clean up your `/tmp` clone directory (`rm -rf "$WORKDIR"`) once you copy the password, keeping the shared box tidy.

## Password

> This is the password revealed by the tag in my run (use the one your terminal prints):

```
fb5S2xb7bRyFmAvQYQGEqsbhVyJqhnDy
```

---

## Gotchas

* **Checking out the tag shows nothing** → Running `git checkout secret` switches your working tree to the *commit* `secret` points to (in detached `HEAD` state) and never prints the tag object's message. Always inspect tags with `git show <tag>` or `git cat-file -p <tag>`.
* **"unknown revision or path not in the working tree"** → Make sure you ran `cd repo-*` so you are inside the cloned repository, and confirm the tag exists with `git tag -l`.
* **Tag name differs** → Run `git tag -n` to list all tags with their first message line, or target the full ref path with `git show refs/tags/<name>`.
* **Auth issues cloning** → Use the exact URL and port: `ssh://bandit30-git@localhost:2220/home/bandit30-git/repo` and enter your **bandit30** password when prompted.

---

## Hardening note

Release tags are easy to overlook during repository audits because developers focus on source files and commit diffs. In practice, CI/CD release scripts and manual `git tag -a` workflows occasionally embed internal build hostnames, staging URLs, deployment notes, or temporary tokens inside tag messages—or tag a hotfix commit that was never merged back into `main`.

Two operational habits matter here:

1. **Audit `git show-ref` and `git for-each-ref`**, not just `git log main`, when reviewing what a repository exposes. Annotated tags and custom refs (like `refs/pull/*` or `refs/notes/*`) hold full objects on the server.
2. **Deleting a tag locally does not remove it upstream.** Unlike branches, `git tag -d <name>` only deletes your local ref; removing a sensitive tag from a remote requires `git push origin :refs/tags/<name>` **plus** rotating any leaked secret, since anyone who already pulled `refs/tags/*` retains a local copy.

---

**Congrats 🎉** You used **git tags** to uncover a hidden secret. On to **bandit31**!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
