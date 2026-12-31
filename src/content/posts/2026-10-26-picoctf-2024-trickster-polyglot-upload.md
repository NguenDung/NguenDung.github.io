---
title: "picoCTF 2024 — Trickster: PNG Magic-Byte Validation & Upload Isolation"
description: "Analyzing how naive magic-byte + substring filename checks fail on PHP uploads and how to isolate user uploads safely."
pubDate: "2026-10-26"
slug: "picoctf-2024-trickster-polyglot-upload"
category: "Web"
series: "picoctf"
seriesOrder: 90
difficulty: "Intermediate"
tags: ["picoctf","web","file-upload","php","polyglot"]
officialUrl: "https://play.picoctf.org/"
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **picoCTF 2024 — Trickster: PNG Magic-Byte Validation & Upload Isolation**, focusing on **Magic-byte prefix bypass, `.png.php` double extension handling, and non-executable upload storage** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-7.gif)

---

## 1. Overview & Security Context

Analyzing how naive magic-byte + substring filename checks fail on PHP uploads and how to isolate user uploads safely.

### Root Cause & Core Principle
Checking only the first bytes (`PNG`) and substring `.png` while storing files inside an executable PHP webroot allows arbitrary server-side script execution.

| Field | Detail |
|---|---|
| **Core Focus** | Magic-byte prefix bypass, `.png.php` double extension handling, and non-executable upload storage |
| **Difficulty** | Intermediate |
| **Category** | Web |
| **Tags** | `#picoctf` · `#web` · `#file-upload` · `#php` · `#polyglot` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```python
# Verify file signature + extension strictly using allowlisted final extension only
ALLOWED_EXT = {".png", ".jpg", ".webp"}
ext = Path(filename).suffix.lower()
assert ext in ALLOWED_EXT and data.startswith(b"\x89PNG\r\n\x1a\n")
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Store user uploads outside the executable webroot or on object storage with `Content-Disposition: attachment`.
- **Action:** Generate random server-side filenames and re-encode uploaded images with Pillow/Sharp.
- **Action:** Disable PHP execution in upload directories via web server configuration.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
