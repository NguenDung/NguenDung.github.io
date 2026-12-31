---
title: "CTF Field Lab — Terminal Data Wrangling: jq, awk, ripgrep & xxd One-Liners"
description: "Slicing gigabyte JSON logs, hex dumps, and CSV datasets in milliseconds — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2026-08-14"
slug: "ctf-lab-jq-awk-sed-log-triage-oneliners"
category: "Linux"
series: "ctf-labs"
seriesOrder: 14
difficulty: "Beginner"
tags: ["ctf-labs", "linux", "bash-cli", "automation"]
officialUrl: "https://ctftime.org/"
featured: false
comments: true
readingTime: 4
---

Konmachi! **SuiiKawaii** here! ☄️✨ Nothing kills momentum in a log forensics challenge faster than running `json.load()` in Python on a 4 GB CloudTrail dump and watching your laptop swap itself into a coma. Unix stream filters—`jq`, `awk`, `rg` (`ripgrep`), `sed`, and `xxd`—process records line-by-line in constant memory. Here is my field kit of fast, composable terminal one-liners for log triage and binary carving.

![Suisei Intro](/assets/images/picoctf/suisei-9.gif)

---

## Streaming Over Loading: Why Classic Pipes Scale

Standard Unix text tools read sequentially from `stdin`, hold only one record (or small buffer) in RAM, and pass structured lines down a pipeline. Set `LC_ALL=C` ahead of `awk`, `sort`, and `grep` whenever working with ASCII logs or hex strings—switching from UTF-8 locale collation to raw byte comparison routinely accelerates sorting and regex matching by 5x to 10x.

---

## Slicing Nested JSONL Telemetry with `jq`

Cloud audit logs, WAF exports, and EDR events almost always arrive as newline-delimited JSON (`.jsonl` or `.jsonl.gz`). Stream compressed archives directly through `zcat` into `jq -r` (raw string output) to filter signals and flatten fields into tab-separated columns ready for `sort` or `awk`.

```bash
# Find non-200 API calls by unauthenticated or unusual principals in compressed JSONL
zcat cloudtrail_2026_08.jsonl.gz \
  | jq -r 'select(.errorCode != null or .eventName == "AssumeRole")
           | [.eventTime, .sourceIPAddress, .userIdentity.arn // "anon", .eventName, .errorCode // "OK"]
           | @tsv' \
  | head -n 8

# Sample output:
# 2026-08-14T02:11:04Z	198.51.100.44	anon	ConsoleLogin	Failed authentication
# 2026-08-14T02:14:29Z	203.0.113.19	arn:aws:iam::111122223333:user/ci-bot	AssumeRole	AccessDenied
# 2026-08-14T02:15:02Z	203.0.113.19	arn:aws:iam::111122223333:user/ci-bot	AssumeRole	OK
```

If a single JSON array spans an entire gigabyte file (not newline-delimited), `jq -c '.Records[]'` or `jq --stream` avoids loading multiple copies, keeping triage responsive.

---

## Frequency Counting & Time-Window Aggregation in `awk`

Once `jq` gives you clean TSV—or when dealing directly with Nginx/Apache access logs—`awk` excels at in-flight counting, numeric thresholds, and per-minute spike detection without spawning dozens of subshells.

```bash
# Count 4xx/5xx probes per (source IP, path) and flag large (>50 KB) responses
LC_ALL=C awk '
  $9 ~ /^[45][0-9][0-9]$/ { err[$1 " " $7]++ }
  $10 ~ /^[0-9]+$/ && $10 > 51200 { big[$1 " " $7 " (" $10 "B)"]++ }
  END {
    print "--- Top Error Probes ---"
    for (k in err) if (err[k] >= 5) printf "%6d  %s\n", err[k], k
    print "--- Large Payloads ---"
    for (k in big) printf "%6d  %s\n", big[k], k
  }
' access.log | sort -rn | head -n 10

# Sample output:
# --- Top Error Probes ---
#    412  198.51.100.77 /api/v1/admin/export
#     89  198.51.100.77 /.env
# --- Large Payloads ---
#      2  203.0.113.19 /backup/db_dump.tar.gz (18429012B)
```

Guarding `$10 ~ /^[0-9]+$/` prevents Nginx `-` missing-byte markers from corrupting numeric comparisons.

---

## High-Speed Pattern Hunting with `ripgrep` & Byte Carving with `xxd`

When hunting across hundreds of unpacked firmware files, `.gz` archives, or mixed log directories, `rg` (`ripgrep`) automatically skips `.git` noise and parallelizes across CPU cores. Pair `-a` (treat binary files as text) and `-z` (search inside `.gz`/`.bz2`/`.xz`) when looking for embedded tokens or magic headers, then carve exact offsets with `xxd`.

```bash
# Hunt JWTs across mixed compressed archives and logs
rg -a -z -n --no-heading 'eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+' ./artifacts/

# Inspect 48 bytes at offset 0x1A0 inside a binary blob, then convert hex back to raw bytes
xxd -s 0x1a0 -l 48 suspicious.bin
xxd -p -s 0x1a0 -l 32 suspicious.bin | tr -d '\n' | xxd -r -p > extracted_key.bin
```

Unlike `grep -oP`, `rg` respects `.gitignore` by default; pass `-uuu` (`--unrestricted` ×3) in forensic directories so hidden dotfiles or ignored extensions are never silently skipped.

---

## Safe Extraction with `sed`, `tr` & Checksums

When extracting encoded parameters from raw logs—say hex or base64 tokens tucked inside query strings—anchor your `sed` capture strictly and pipe straight to decoding and hashing:

```bash
LC_ALL=C sed -nE 's/.*[?&]chunk=([0-9a-fA-F]+).*/\1/p' http_trace.log \
  | tr -d '\r\n' \
  | xxd -r -p \
  | tee recovered_blob.bin \
  | sha256sum
```

Using `LC_ALL=C` here is essential whenever `http_trace.log` might contain stray non-UTF-8 bytes; without it, GNU `sed` or `tr` on some distributions can fail mid-stream on invalid multibyte sequences.

---

## Defensive Logging & Parser Takeaways

- **Log structured JSON, not space-delimited text:** Space-separated logs break downstream `awk` field positions (`$7`, `$9`) whenever an attacker embeds spaces or quotes inside a User-Agent or query string. Emit schema-validated JSONL.
- **Avoid double-encoding logs:** Sanitizing control characters (`\r`, `\n`, ANSI escapes) before log emission prevents log-injection spoofing from fooling terminal triage pipelines.
- **Keep original evidence untouched:** Always stream from read-only files (`zcat`, `awk`, `rg`) and write carved artifacts into a dedicated scratch folder.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
