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
readingTime: 5
---

Running `json.load()` in Python on a 4 GB CloudTrail export doesn't just feel slow—it builds an in-memory object tree several times larger than the raw JSON text, pushing an 8 GB laptop straight into swap thrashing before your filter loop even starts. Standard Unix stream filters (`zcat`, `jq`, `awk`, `rg`, `sed`, `xxd`) chew through the exact same archive line-by-line in roughly 10 MB of RSS memory, finishing before Python finishes allocating dictionaries.

![Suisei Intro](/assets/images/bandit/suipad.gif)

---

## Why Streaming Pipes & `LC_ALL=C` Beat Ad-Hoc Scripts

Each process in a Unix pipeline reads sequential chunks over a kernel pipe buffer (typically 64 KB on Linux) and emits filtered records downstream immediately, keeping memory `O(1)` with respect to file size:

```text
  archive.jsonl.gz ──► zcat ──► jq -r (@tsv) ──► LC_ALL=C awk ──► sort -rn | head
                      (stream)  (1 record/line)  (hash-agg/line)  (bounded top-N)
```

One environment flag makes a dramatic difference across every text utility in that chain: **`LC_ALL=C`**. Under default `en_US.UTF-8` locales, `awk`, `sed`, `grep`, and `sort` run multibyte UTF-8 state machines and locale collation (`strcoll()`) on every line. Setting `LC_ALL=C` drops them back to raw single-byte comparisons—regularly speeding up `sort` and regex matching by 5x–10x while preventing GNU `sed` or `tr` from aborting mid-stream on stray binary bytes inside corrupted HTTP logs.

---

## Flattening JSONL & Huge JSON Arrays with `jq`

Cloud audit logs, WAF exports, and EDR telemetry typically arrive as newline-delimited JSON (`.jsonl` or `.jsonl.gz`). Stream compressed files straight through `zcat` into `jq -r` (raw string output without JSON quotes) and emit `@tsv` columns for downstream `awk` or `cut`:

```bash
# Extract failed calls or AssumeRole events from compressed JSONL
zcat cloudtrail_2026_08.jsonl.gz \
  | jq -r 'select(.errorCode != null or .eventName == "AssumeRole")
           | [.eventTime, .sourceIPAddress, (.userIdentity.arn // "anon"), .eventName, (.errorCode // "OK")]
           | @tsv' \
  | head -n 8
```

Notice two subtle `jq` traps:
- **Null fields collapse TSV alignment** unless you guard optional paths with `(.field // "fallback")`; `@tsv` preserves column counts cleanly when every array slot is a string or number.
- **Single-object exports (`{"Records": [...]}`):** CloudTrail `.json.gz` S3 deliveries often wrap thousands of events inside one giant JSON object rather than JSONL. Running plain `jq '.Records[]'` still parses the outer document into RAM. When a monolithic `.json` file exceeds available memory, switch to `jq -c --stream` (SAX-style path/value tuples) or split `.Records` once into `.jsonl`. Avoid passing `--slurp` (`-s`) on multi-gigabyte JSONL files—`-s` buffers the entire stream into one giant array and reintroduces the exact out-of-memory blowup you were trying to avoid.

---

## Counting, Thresholds & Time-Window Buckets in `awk`

Once `jq` hands you clean TSV—or when triaging Nginx/Apache combined logs—`awk` handles associative-array counting, numeric comparisons, and per-minute spike detection in a single pass:

```bash
# Aggregate 4xx/5xx probes, flag >50 KB responses, and bucket requests per minute
LC_ALL=C awk '
  $9 ~ /^[45][0-9][0-9]$/ { err[$1 " " $7]++ }
  $10 ~ /^[0-9]+$/ && $10 > 51200 { big[$1 " " $7 " (" $10 "B)"]++ }
  { minute = substr($4, 2, 17); rpm[minute]++ }
  END {
    print "--- Top Error Probes (>=5) ---"
    for (k in err) if (err[k] >= 5) printf "%6d  %s\n", err[k], k
    print "--- Large Payloads ---"
    for (k in big) printf "%6d  %s\n", big[k], k
    print "--- Peak Minutes (>100 req/min) ---"
    for (m in rpm) if (rpm[m] > 100) printf "%6d  %s\n", rpm[m], m
  }
' access.log | sort -rn | head -n 15
```

Look closely at `$10 ~ /^[0-9]+$/`: Apache and Nginx log `-` when zero bytes were sent (such as `304 Not Modified` or aborted connections). Without the regex check, `awk` coerces `"-"` to `0` or misbehaves on non-numeric fields if a rogue user-agent shifts whitespace columns. When your artifact is a CSV with quoted commas (for instance, `"Mozilla/5.0 (X11; Linux, x86_64)"`), naive `-F,` splits inside quotes; GNU `awk`'s `FPAT = "([^,]+)|(\"[^\"]+\")"` parses quoted fields cleanly in a single pass without pulling in Python's `csv` module.

---

## Multi-Core Artifact Hunting (`rg`) & Byte Carving (`xxd`)

When digging through unpacked firmware trees, `.tar` extractions, or mixed `.gz` archives, `ripgrep` (`rg`) parallelizes across CPU cores using memory-mapped buffers and SIMD literal prefiltering. By default, however, `rg` skips hidden dotfiles, `.gitignore` paths, binary files, and compressed files—an easy way to miss implanted secrets during forensics. Override those defaults explicitly with `-uuu` (`--unrestricted` ×3), `-a` (scan binary as text), and `-z` (search inside `.gz`/`.bz2`/`.xz`). Need negative lookahead—say matching `Authorization: Bearer ` tokens that aren't dummy `test` values? Add `--pcre2` so `rg` switches from its finite-automaton engine to PCRE2 lookarounds only where needed:

```bash
# Hunt JWTs across hidden files, binaries, and compressed logs
rg -uuu -a -z -n --no-heading 'eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+' ./artifacts/

# Inspect 48 bytes at offset 0x1A0, then carve 32 raw bytes cleanly
xxd -s 0x1a0 -l 48 suspicious.bin
xxd -p -s 0x1a0 -l 32 suspicious.bin | tr -d '\n' | xxd -r -p > extracted_key.bin
sha256sum extracted_key.bin
```

Never skip `tr -d '\n'` when piping `xxd -p` back into `xxd -r -p`—older `xxd` builds wrap plain hex output at 60 characters, and explicit newline stripping guarantees continuous raw byte reconstruction. Likewise, if you are verifying a 4-byte or 8-byte little-endian integer at a binary offset (`0x1a0`), `xxd -e -l 8 -s 0x1a0` swaps byte order to human-readable endianness on the spot, saving a throwaway Python `struct.unpack` call.

---

## Extracting Query Chunks Safely with `sed`

To reassemble hex-encoded chunks scattered across HTTP query parameters without accidentally matching neighboring fields, anchor the delimiter (`[?&]chunk=`) and terminate strictly on non-hex characters:

```bash
LC_ALL=C sed -nE 's/.*[?&]chunk=([0-9a-fA-F]+)(&| HTTP\/|$).*/\1/p' http_trace.log \
  | tr -d '\r\n' \
  | xxd -r -p \
  | tee recovered_blob.bin \
  | sha256sum
```

---

## Hardening Telemetry Pipelines Against Triage Spoofing

- **Emit schema-validated JSONL, never space-delimited text:** Space-separated access logs break positional `awk` fields (`$7`, `$9`, `$10`) the moment an attacker sends unescaped spaces, quotes, or tabs inside a `User-Agent` or `Referer` header.
- **Neutralize log injection & ANSI escapes (CWE-117):** Escape `\r`, `\n`, and `\x1b` (`ESC`) before writing user-controlled headers to disk—otherwise an attacker can forge fake log lines or inject terminal control sequences (`OSC` / cursor rewrites) that corrupt an analyst's terminal during live `tail` or `rg` triage.
- **Keep forensic inputs read-only:** Write carved artifacts to a separate scratch directory and hash originals (`sha256sum`) beforehand so pipeline experiments never alter evidence.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/binary/sui.gif)
