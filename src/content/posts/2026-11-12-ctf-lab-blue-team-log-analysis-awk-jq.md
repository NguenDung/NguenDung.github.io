---
title: "CTF Field Lab — Blue Team Log Triage with grep, awk, sort & jq"
description: "Defensive log analysis field guide: slicing Apache/Nginx access logs and JSON cloud logs with grep, awk, uniq -c, and jq to spot anomalies rapidly."
pubDate: "2026-06-12"
slug: "ctf-lab-blue-team-log-analysis-awk-jq"
category: "Linux"
series: "ctf-labs"
seriesOrder: 6
difficulty: "Beginner"
tags: ["ctf-labs", "linux", "bash-cli", "forensics", "automation", "threat-hunting"]
officialUrl: "https://ctftime.org/"
comments: true
readingTime: 6
---

# CTF Field Lab — Blue Team Log Triage with grep, awk, sort & jq

You SSH onto a jump host with 4 GB of compressed `.log.gz` and `.jsonl` audit exports, no SIEM UI, and fifteen minutes to figure out which account got popped. At that scale, the bottleneck isn't remembering regex syntax—it's knowing why UTF-8 locale sorting stalls your terminal and why `awk '{print $7}'` silently shifts columns the moment a scanner sends a space inside a request or User-Agent.

![Suisei](/assets/images/maze/suipad.gif)

Standard POSIX tools handle multi-gigabyte telemetry surprisingly well once you treat log triage as a streaming pipeline rather than ad-hoc text searching.

## Streaming Hygiene & Why `LC_ALL=C` Matters

Before touching a single query, protect the evidence and fix your shell's byte-comparison path:

1. **Stream compressed archives read-only:** Pipe `.gz` bundles through `gzip -dc` (or `zcat`) instead of unpacking gigabytes of plain text onto a cramped lab disk. Verify archive integrity first with `sha256sum` so you know the input hasn't changed mid-investigation.
2. **Force `LC_ALL=C` everywhere:** Under `en_US.UTF-8`, `sort`, `grep`, and `uniq` decode multibyte characters and evaluate Unicode Collation Algorithm weights (`strcoll`) for every line. Setting `LC_ALL=C` drops comparisons back to raw byte order (`memcmp`), routinely cutting CPU time by 3×–5× and keeping character ranges like `[A-Z]` predictable.
3. **Give `sort` real memory:** Add `-S 50%` (and `--parallel=4` on multi-core boxes) so `sort` doesn't thrash `/tmp` with hundreds of tiny spill files.

```text
  access.log.gz / audit.jsonl
         │
         ▼  gzip -dc (read-only stream, zero disk unpack)
  Field Extraction
   ├─ HTTP text  ──▶ LC_ALL=C awk -F'"'   (quote-safe boundary split)
   └─ JSONL      ──▶ jq -r '... | @tsv'   (line-by-line, null-safe)
         │
         ▼  LC_ALL=C sort -S 50% | uniq -c | sort -rn
  Macro Outliers ──▶ Pivot by IP / session / timestamp across logs
```

When hunting a list of known bad IPs or paths (`iocs.txt`), use `LC_ALL=C grep -F -f iocs.txt` instead of regex mode. The `-F` flag switches `grep` to fixed-string Aho-Corasick matching, avoiding regex backtracking and treating dots in IPv4 addresses literally rather than as wildcards.

## Slicing HTTP Access Logs Without Breaking on Spaces

A typical Nginx Combined Log Format row packs client IP, timestamp, request line, status code, body bytes, referrer, and User-Agent onto one line:

```text
198.51.100.77 - - [12/Jun/2026:03:14:22 +0000] "GET /admin/.env HTTP/1.1" 404 153 "-" "Mozilla/5.0 (compatible; Nuclei)"
198.51.100.77 - - [12/Jun/2026:03:14:23 +0000] "POST /api/v1/auth/login HTTP/1.1" 200 1142 "https://portal.lab/" "python-requests/2.31.0"
203.0.113.19 - - [12/Jun/2026:03:14:24 +0000] "GET /health HTTP/1.1" 200 24 "-" "kube-probe/1.29"
```

Instead of guessing attack keywords blindly, start with **macro traffic shapes**—status code ratios, top talkers, and minute-level `401`/`404` spikes—then narrow down onto suspicious peers:

```bash
# 1. Rank HTTP status codes and top 10 client IPs
LC_ALL=C awk '{print $9}' access.log | LC_ALL=C sort -S 50% | uniq -c | LC_ALL=C sort -rn
LC_ALL=C awk '{print $1}' access.log | LC_ALL=C sort -S 50% | uniq -c | LC_ALL=C sort -rn | head -n 10

# 2. Bucket 401/404 bursts per minute (characters 2..18 of "[12/Jun/2026:03:14:22")
LC_ALL=C awk '$9 ~ /^(401|404)$/ {print substr($4, 2, 17), $1}' access.log \
  | LC_ALL=C sort -S 50% | uniq -c | LC_ALL=C sort -rn | head -n 10

# 3. Extract distinct User-Agents safely using quote delimiters
LC_ALL=C awk -F'"' '$1 ~ /^198\.51\.100\.77 / {print $6}' access.log | LC_ALL=C sort | uniq -c

# 4. Pivot: inspect every 200 OK served to the scanning IP
LC_ALL=C awk '$1 == "198.51.100.77" && $9 == 200 {print $4, $6, $7}' access.log
```

Notice why command 3 uses `-F'"'`. Splitting on whitespace breaks the instant a User-Agent contains spaces (`Mozilla/5.0 (X11; Linux x86_64)`), whereas quote splitting cleanly separates `$1` (IP and timestamp), `$2` (`METHOD /path HTTP/1.1`), `$3` (` status bytes `), `$4` (referrer), and `$6` (User-Agent).

Watch out for one classic edge case: internet scanners routinely send raw TLS ClientHello bytes (`\x16\x03\x01...`) or malformed HTTP/0.9 lines to plain HTTP listeners. Those lines contain zero quotes, which collapses `NF` under `-F'"'` and shifts `$9` under whitespace splitting. Filtering `NF >= 6` (with `-F'"'`) or checking `$9 ~ /^[0-9]{3}$/` keeps garbage probes from polluting your status-code table.

Running that sequence against the lab dataset surfaces the intrusion pivot right away:

```text
    412 12/Jun/2026:03:14 198.51.100.77
     19 12/Jun/2026:03:15 198.51.100.77
[12/Jun/2026:03:14:23 "POST /api/v1/auth/login
[12/Jun/2026:03:15:02 "GET /api/v1/export?format=csv
```

The timeline tells the story clearly: automated directory probing at `03:14` switched clients (`Nuclei` to `python-requests`), authenticated at `/api/v1/auth/login`, and pulled `/api/v1/export` thirty-nine seconds later.

## Streaming JSONL Audit Logs with `jq`

Application and cloud IAM logs usually arrive as newline-delimited JSON (`audit.jsonl`). Never pass `-s` (slurp) to `jq` on big files—`-s` loads every object into one giant in-memory JSON array, multiplying RAM usage by 5×–10× over the file size. Keep `jq` in default streaming mode, emit tab-separated values with `@tsv`, and guard optional keys with `// "-"` so missing fields never collapse columns:

```bash
# 1. Summarize event types and outcomes without slurping
jq -r '[.event // "-", .outcome // "-"] | @tsv' audit.jsonl \
  | LC_ALL=C sort -S 50% | uniq -c | LC_ALL=C sort -rn

# 2. Detect password spraying (one source IP failing across >= 5 distinct usernames)
jq -Rr 'fromjson? | select(.event == "auth.login" and .outcome == "failure")
  | [.src_ip // "-", .actor.username // "-"] | @tsv' audit.jsonl \
  | LC_ALL=C sort -u \
  | LC_ALL=C awk -F'\t' '{count[$1]++} END {for (ip in count) if (count[ip] >= 5) print count[ip], ip}' \
  | LC_ALL=C sort -rn
```

Two details make that second pipeline reliable in messy captures. First, `jq -Rr 'fromjson? | ...'` skips truncated or non-JSON lines cleanly instead of aborting halfway through a 2 GB file. Second, running `sort -u` on `(src_ip, username)` pairs before counting separates **password spraying** (one IP touching dozens of accounts) from a single legitimate user mistyping their password ten times.

## Cross-Log Correlation & Three Parser Traps

Once `audit.jsonl` confirms which source IPs authenticated, join them back against `access.log` in a single pass using `awk`'s `NR==FNR` two-file pattern:

```bash
jq -r 'select(.event == "auth.login" and .outcome == "success") | .src_ip' audit.jsonl \
  | LC_ALL=C sort -u > /tmp/auth_ips.txt

LC_ALL=C awk 'NR==FNR {ips[$1]=1; next} ($1 in ips) && $9==200 {print $1, $4, $7}' \
  /tmp/auth_ips.txt access.log | head -n 20
```

Before attributing an incident, double-check three subtle failure modes that trip up quick scripts:

- **Spoofed or chained `X-Forwarded-For`:** If Nginx logs `$http_x_forwarded_for` in column 1 instead of `$remote_addr`, clients can forge `127.0.0.1` or inject comma-separated chains (`"1.2.3.4, 10.0.0.8"`), breaking whitespace field offsets.
- **Timezone drift and rotation jitter:** Edge proxies often stamp local offsets (`+0700`) while cloud audit trails emit UTC (`Z`), and high-volume workers flush log buffers slightly out of chronological order across `.log` and `.log.1.gz`.
- **ANSI escape injection:** Attackers occasionally place `\x1b[2J` or OSC sequences inside User-Agents to scramble a responder's terminal. Inspect untrusted rows with `cat -v` or `less` (without `-r`) so control characters stay harmlessly escaped.

## Production Logging & Detection Takeaways

- Configure Nginx with `log_format json_combined escape=json` and log `$remote_addr` separately from proxy-validated forwarding headers so quotes, spaces, and spoofed headers never break downstream parsers.
- Forward edge and auth logs continuously to append-only remote storage so local file tampering after an intrusion cannot erase early recon.
- Turn your `awk`/`jq` pivots directly into alerting rules: trigger on distinct-username failure bursts per source IP, and alert whenever a newly authenticated session hits bulk-export routes (`/export`, `/dump`) seconds after login.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Suihi](/assets/images/re/sui.gif)
