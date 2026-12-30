---
title: "PortSwigger Academy — Hardening XML Parsers Against XXE"
description: "How Document Type Definitions (DTDs) and external XML entities work in legacy parsers and how to disable external entity resolution across Java, Python, and .NET."
pubDate: "2023-04-02"
slug: "portswigger-xxe-xml-parser-hardening"
category: "Web"
series: "portswigger"
seriesOrder: 5
difficulty: "Intermediate"
tags: ["portswigger", "web", "xxe", "api-security", "burp-suite", "sql-injection"]
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ Today we're diving into **PortSwigger Academy — Hardening XML Parsers Against XXE**, focusing on **XML DTD processing and external entity resolution controls** from a practical engineering and defensive perspective.

![Suisei Intro](/assets/images/picoctf/suisei-5.gif)

---

## 1. Core Concept & Architecture

How Document Type Definitions (DTDs) and external XML entities work in legacy parsers and how to disable external entity resolution across Java, Python, and .NET.

### Why This Matters in Practice
Default XML parser configurations in older libraries allow DOCTYPE declarations and external entity references, causing unintended local file reads or outbound network lookups.

| Focus Area | Practical Engineering Takeaway |
|---|---|
| **Primary Topic** | XML DTD processing and external entity resolution controls |
| **Difficulty** | Intermediate |
| **Key Tags** | `#portswigger` · `#web` · `#xxe` · `#api-security` · `#burp-suite` |

---

## 2. Technical Breakdown & Reference Implementation

Below is the clean reference pattern and verification snippet I keep in my personal field notes when auditing or hardening this exact surface:

```python
# Prefer defusedxml in Python or explicitly forbid DTDs in SAX/DOM parsers
import defusedxml.ElementTree as ET

def parse_invoice(xml_bytes: bytes):
    # Automatically blocks DOCTYPE, external entities, and billion-laughs expansion
    return ET.fromstring(xml_bytes, forbid_dtd=True, forbid_entities=True)
```

### Key Observations During Review
1. **Identify the trust boundary first:** Trace exactly where untrusted input enters the parser, OS interface, or log pipeline.
2. **Eliminate ambiguity instead of filtering strings:** Strict allow-lists, parameterized APIs, typed schemas, and kernel-enforced boundaries consistently beat fragile denylists.
3. **Verify with reproducible tests:** Capture both positive functional checks and negative boundary cases so regressions never slip back into production.

---

## 3. Defensive Hardening & Audit Checklist

- **Check:** Prefer JSON over XML for new APIs wherever possible.
- **Check:** Disable DOCTYPE declarations and external general/parameter entities in every XML/SVG/DOCX parser.
- **Check:** Pin safe parser wrappers like defusedxml or hardened DocumentBuilderFactory features.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/markdown/suii.gif)
