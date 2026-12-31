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
readingTime: 4
---

# CTF Field Lab — Blue Team Log Triage with grep, awk, sort & jq

Halloo **SuiiKawaii** dessu!! In blue-team CTFs and live incident response, you rarely get a cozy SIEM dashboard out of the box—you get compressed `access.log` archives and noisy JSONL audit trails. Knowing how to slice raw telemetry with standard UNIX filters turns huge log dumps into crisp timelines in seconds.

![Suisei](/assets/images/advice/linux.gif)

## Evidence Layout & Pre-Flight Hygiene

Most web-and-cloud forensics challenges provide two complementary logs: **Nginx/Apache Combined Log Format** for HTTP edge traffic and **newline-delimited JSON (JSONL)** for application or IAM authentication events. Before running queries, keep two habits locked in:

1. **Stream read-only:** Pipe `.gz` files through `zcat` or `gzip -dc` instead of inflating multi-gigabyte archives to disk, and leave raw evidence untouched.
2. **Force `LC_ALL=C`:** UTF-8 collation (`en_US.UTF-8`) slows down comparisons on every line. Prefixing `LC_ALL=C` to `grep`, `sort`, and `uniq` cuts CPU time by 3×–5× on ASCII logs.

## Slicing HTTP Access Logs with grep, awk & sort

A standard Nginx Combined Log Format line packs IP, timestamp, request line, status, bytes, referrer, and User-Agent onto one row:

```text
198.51.100.77 - - [12/Jun/2026:03:14:22 +0000] "GET /admin/.env HTTP/1.1" 404 153 "-" "Mozilla/5.0 (compatible; Nuclei)"
198.51.100.77 - - [12/Jun/2026:03:14:23 +0000] "POST /api/v1/auth/login HTTP/1.1" 200 1142 "https://portal.lab/" "python-requests/2.31.0"
203.0.113.19 - - [12/Jun/2026:03:14:24 +0000] "GET /health HTTP/1.1" 200 24 "-" "kube-probe/1.29"
```

Rather than guessing keywords with `grep`, start from **macro traffic shapes** (status distribution, top talkers, minute-level error spikes), then pivot onto suspicious IPs:

```bash
# 1. Rank HTTP status codes and top 10 client IPs
LC_ALL=C awk '{print $9}' access.log | LC_ALL=C sort | uniq -c | LC_ALL=C sort -rn
LC_ALL=C awk '{print $1}' access.log | LC_ALL=C sort | uniq -c | LC_ALL=C sort -rn | head -n 10

# 2. Bucket 404/401 bursts by minute (chars 2..18 of "[12/Jun/2026:03:14:22")
LC_ALL=C awk '$9 ~ /^(401|404)$/ {print substr($4, 2, 17), $1}' access.log \
  | LC_ALL=C sort | uniq -c | LC_ALL=C sort -rn | head -n 10

# 3. Extract distinct User-Agents safely using quote delimiters
LC_ALL=C awk -F'"' '$1 ~ /^198\.51\.100\.77 / {print $6}' access.log | LC_ALL=C sort | uniq -c

# 4. Pivot: endpoints returning 200 OK to the scanner IP
LC_ALL=C awk '$1 == "198.51.100.77" && $9 == 200 {print $4, $6, $7}' access.log
```

Splitting on `"` with `-F'"'` in command 3 avoids the classic whitespace trap when User-Agents contain spaces (`Mozilla/5.0 (X11; Linux x86_64)`), cleanly isolating the request line (`$2`), status/bytes (`$3`), referrer (`$4`), and User-Agent (`$6`).

Typical output immediately highlights the intrusion pivot:

```text
    412 12/Jun/2026:03:14 198.51.100.77
     19 12/Jun/2026:03:15 198.51.100.77
[12/Jun/2026:03:14:23 "POST /api/v1/auth/login
[12/Jun/2026:03:15:02 "GET /api/v1/export?format=csv
```

That tells the full story: automated scanning at `03:14` switched tools mid-minute, authenticated at `/api/v1/auth/login`, and pulled `/api/v1/export` 39 seconds later.

## Querying Structured JSONL Audit Trails with jq

Avoid `jq -s` (slurp) on large JSONL logs—loading a 500 MB file as one JSON array spikes memory fast. Stream line-by-line with `jq -r` and pipe `@tsv` output into `sort | uniq -c` or `awk`:

```bash
# 1. Summarize event types and outcomes
jq -r '[.event, .outcome] | @tsv' audit.jsonl | LC_ALL=C sort | uniq -c | LC_ALL=C sort -rn

# 2. Spot password-spraying IPs targeting many distinct usernames
jq -r 'select(.event == "auth.login" and .outcome == "failure")
  | [.src_ip, .actor.username] | @tsv' audit.jsonl \
  | LC_ALL=C sort -u \
  | LC_ALL=C awk '{count[$1]++} END {for (ip in count) if (count[ip] >= 5) print count[ip], ip}' \
  | LC_ALL=C sort -rn
```

Deduplicating `(src_ip, username)` pairs with `sort -u` before counting cleanly separates **password spraying** (one IP probing dozens of accounts) from a single user mistyping their password repeatedly.

## Cross-Log Correlation & Parsing Pitfalls

Cross-reference confirmed auth IPs from `audit.jsonl` back against `access.log` while watching for three classic traps:

- **Spoofed `X-Forwarded-For`:** If Nginx logs `$http_x_forwarded_for` as `$1` instead of `$remote_addr`, clients can inject fake IPs. Verify the real TCP peer address before attributing.
- **Timezone drift:** Access logs often record local offsets (`+0700`) while cloud JSONL emits UTC `Z`. Normalize timestamps to UTC before correlating.
- **ANSI terminal injection:** Untrusted User-Agents can embed terminal escape sequences; inspect raw lines with `cat -v` rather than bare `cat`.

```bash
jq -r 'select(.event == "auth.login" and .outcome == "success") | .src_ip' audit.jsonl \
  | LC_ALL=C sort -u > /tmp/auth_ips.txt

LC_ALL=C awk 'NR==FNR {ips[$1]=1; next} ($1 in ips) && $9==200 {print $1, $4, $7}' \
  /tmp/auth_ips.txt access.log | head -n 20
```

## Blue-Team Hardening Checklist

- Emit structured JSON logs at the reverse proxy (`escape=json` in Nginx) so quotes and spaces never break field boundaries.
- Log `$remote_addr` separately from proxy-validated forwarding headers.
- Rate-limit login and export routes by IP and account, alerting on high distinct-username failure ratios.
- Ship logs in real time to append-only remote storage so local tampering cannot hide early recon.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Suihi](/assets/images/advice/suihi.gif)
