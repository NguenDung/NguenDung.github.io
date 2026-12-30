---
title: "PortSwigger Academy — Path Traversal & Safe File Path Canonicalization"
description: "Understanding dot-dot-slash normalization, URL double-decoding bugs, and how to confine static asset handlers strictly inside an intended base directory."
pubDate: "2023-05-15"
slug: "portswigger-path-traversal-and-canonicalization"
category: "Web"
series: "portswigger"
seriesOrder: 8
difficulty: "Beginner"
tags: ["portswigger", "web", "lfi-rfi", "linux", "permissions", "sql-injection"]
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ Today we're diving into **PortSwigger Academy — Path Traversal & Safe File Path Canonicalization**, focusing on **Filesystem path resolution, symlinks, and directory confinement** from a practical engineering and defensive perspective.

![Suisei Intro](/assets/images/picoctf/suisei-8.gif)

---

## 1. Core Concept & Architecture

Understanding dot-dot-slash normalization, URL double-decoding bugs, and how to confine static asset handlers strictly inside an intended base directory.

### Why This Matters in Practice
Joining user-controlled filenames onto a base path with naive string replacement fails against nested traversal sequences or encoded path separators.

| Focus Area | Practical Engineering Takeaway |
|---|---|
| **Primary Topic** | Filesystem path resolution, symlinks, and directory confinement |
| **Difficulty** | Beginner |
| **Key Tags** | `#portswigger` · `#web` · `#lfi-rfi` · `#linux` · `#permissions` |

---

## 2. Technical Breakdown & Reference Implementation

Below is the clean reference pattern and verification snippet I keep in my personal field notes when auditing or hardening this exact surface:

```javascript
import path from 'node:path';
import fs from 'node:fs';

const BASE = fs.realpathSync('/var/app/uploads');
export function resolveSafeFile(userName) {
  const safeBase = path.basename(userName);
  const full = path.resolve(BASE, safeBase);
  if (!full.startsWith(BASE + path.sep)) throw new Error('Invalid path');
  return full;
}
```

### Key Observations During Review
1. **Identify the trust boundary first:** Trace exactly where untrusted input enters the parser, OS interface, or log pipeline.
2. **Eliminate ambiguity instead of filtering strings:** Strict allow-lists, parameterized APIs, typed schemas, and kernel-enforced boundaries consistently beat fragile denylists.
3. **Verify with reproducible tests:** Capture both positive functional checks and negative boundary cases so regressions never slip back into production.

---

## 3. Defensive Hardening & Audit Checklist

- **Check:** Store uploaded files under generated UUID names and keep original names in metadata only.
- **Check:** Resolve canonical real paths and assert the target remains inside the root prefix.
- **Check:** Serve user files from an isolated object store or sandboxed domain.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
