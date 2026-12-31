---
title: "OverTheWire Bandit — Level 8 → 9"
description: "A step by step tutorial for OverTheWire Bandit Level 8 → 9."
pubDate: "2023-04-05"
slug: "overTheWire-Bandit-Level-8-to-9"
category: "Linux"
series: "bandit"
seriesOrder: 9
difficulty: "Beginner"
tags: ["overthewire", "linux", "bash-cli", "ssh"]
officialUrl: "https://overthewire.org/wargames/bandit/bandit9.html"
comments: true
readingTime: 4
---

## Login

Log in as **bandit8** using the password you just obtained from Level 7 → 8.

```bash
ssh bandit8@bandit.labs.overthewire.org -p 2220
# password: dfwvzFQi4mU0wfNbFOe9RoWskMLg7eEc
```

> Why? Each Bandit level is a separate UNIX user. To solve 8 → 9, you must be the `bandit8` user.

## Task

![Task](/assets/images/bandit/level-8-to-9/task.jpg)

The password for the next level is stored in **`data.txt`** and is the **only line** that occurs **exactly once**.

## A little bit of Theory

At first glance, **`uniq`** looks like it should solve this on its own—until you try `uniq -u data.txt` and it dumps the entire file back at you.

That happens because **`uniq` is an O(1)-memory streaming filter**: it only keeps **one previous line** in memory and compares each incoming line against its immediate neighbor. Any identical lines separated by something else look completely unrelated to `uniq`. Piping through **`sort`** first fixes this by forcing every duplicate copy to sit adjacent to its twins:

```text
unsorted data.txt         sort                    uniq -u
  AAA                       AAA  ┐                  (dropped: count > 1)
  XYZ      ─────────►       AAA  ┘
  AAA                       BBB  ┐                  (dropped: count > 1)
  BBB                       BBB  ┘
  BBB                       XYZ  ── single line ──► XYZ  (kept: count == 1)
```

Two details save a ton of confusion here:

1. **`sort -u` vs `uniq -u` (and `-d` / `-c`)**: These flags do very different things! `sort -u` (or plain `uniq`) **deduplicates**—a line appearing 10 times still gets printed once. **`uniq -u`** prints lines that were **strictly unique** in the input (`count == 1`), dropping every line that had duplicates. Meanwhile `uniq -d` prints only duplicated lines, and `uniq -c` prepends the exact count for each run.
2. **Why `LC_ALL=C` matters**: Under UTF-8 locales like `en_US.UTF-8`, `sort` invokes `strcoll()` on every comparison to apply multi-level locale collation rules (case weighting, punctuation skipping). Setting `LC_ALL=C` switches comparisons to raw `memcmp()` byte order—dramatically faster on large files, and guaranteed to agree byte-for-byte with `uniq`'s equality check. On truly huge inputs that exceed RAM, GNU `sort` also splits sorted chunks to temporary files (external merge sort) and merges them cleanly without exhausting memory.

**Further reading:**

* <a href="https://man7.org/linux/man-pages/man1/sort.1.html" target="_blank" rel="noopener">`sort` manual</a>
* <a href="https://man7.org/linux/man-pages/man1/uniq.1.html" target="_blank" rel="noopener">`uniq` manual</a>
* <a href="https://ryanstutorials.net/linuxtutorial/piping.php" target="_blank" rel="noopener">Piping and Redirection </a>

## Solution

1. **Confirm the file exists**

   ```bash
   ls -l
   ```

   *Why?* Sanity check—confirms `data.txt` is present in `/home/bandit8` and gives you a feel for its size before running pipelines.

![ls data.txt](/assets/images/bandit/level-8-to-9/file.jpg)

2. **Find the line that appears exactly once**

   ```bash
   sort data.txt | uniq -u
   # or (locale-agnostic & often faster)
   LC_ALL=C sort data.txt | uniq -u
   ```

   *Why?* `sort` brings identical lines together using external merge sort; `uniq -u` discards any adjacent run of length >= 2 and outputs only the lone non-repeated line.

![sort](/assets/images/bandit/level-8-to-9/succes.jpg)

3. **(Optional) Inspect counts to be sure**

   ```bash
   LC_ALL=C sort data.txt | uniq -c | sort -n
   # then pick the one with count 1 (print only the line):
   LC_ALL=C sort data.txt | uniq -c | awk '$1==1{$1=""; sub(/^ /,""); print}'
   ```

   *Why?* `uniq -c` prefixes each group with its occurrence count, and `sort -n` orders numerically so the `1`-count line floats right to the top alongside `10`-count decoys. Great sanity check when verifying there really is only one outlier.

4. **Copy the password** (no extra spaces/newlines).

5. **Log into the next level (bandit9)**

   ```bash
   exit
   ssh bandit9@bandit.labs.overthewire.org -p 2220
   # paste the password you just found when prompted
   ```

### Alternative: O(N) frequency map in `awk` (no sorting)

If you don't want to sort the file at all, `awk` can count occurrences in a hash table in a single pass:

```bash
awk '{count[$0]++} END {for (line in count) if (count[line] == 1) print line}' data.txt
```

This runs in linear `O(N)` time instead of `O(N log N)`, though it keeps all distinct lines in RAM—whereas `LC_ALL=C sort` gracefully spills temporary chunks to `/tmp` when files exceed memory.

## Real-world takeaway: log anomaly hunting & locale bugs

The `LC_ALL=C sort | uniq -c | sort -rn` pipeline is one of the highest-signal DFIR one-liners you can memorize. Blue teams run it on web access logs, `auth.log`, or DNS query dumps to spot both **volume anomalies** at the top (brute-force IPs, scanner User-Agents) and **rare outliers** at the bottom with `uniq -u` (a lone C2 callback domain or one-off privileged login).

Also keep the `LC_ALL=C` lesson in mind when automating security scripts: under a human locale like `en_US.UTF-8`, `sort` can treat two different punctuation strings as equal during collation while `uniq` treats them as distinct bytes, silently corrupting diff and allowlist checks unless `LC_ALL=C` is pinned.

## Password

> This is the password shown in my run; if yours differs, copy the one from your own terminal output.

```
4CKMh1JI91bUIZZPXDqGanal4xvAg0JM
```

**Troubleshooting**

* Using `sort -u`? → That removes duplicates but still **keeps one copy** of repeated lines; you want lines that occur **only once** → use `uniq -u`.
* Slow `sort`? → Use `LC_ALL=C sort` to avoid locale collation overhead.
* Garbled output? → Check for weird control characters or `\r` CRLF endings with `cat -A data.txt | head`—an extra `\r` on one copy of a line makes `uniq` see it as different.

---

**Congrats 🎉** You sifted through a massive file and found the unique line — on to **bandit9**!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
