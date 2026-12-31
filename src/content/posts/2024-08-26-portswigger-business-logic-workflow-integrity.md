---
title: "PortSwigger — Business Logic Flaws: Price, Quantity & State-Machine Audits"
description: "Preventing negative quantities, client-supplied prices, integer overflow, and skipped checkout steps through server-side state machines."
pubDate: "2024-08-26"
slug: "portswigger-business-logic-workflow-integrity"
category: "Web"
series: "portswigger"
seriesOrder: 27
difficulty: "Intermediate"
tags: ["portswigger","web","api-security","idor","auth-bypass"]
officialUrl: "https://portswigger.net/web-security"
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **PortSwigger — Business Logic Flaws: Price, Quantity & State-Machine Audits**, focusing on **Server-authoritative pricing, integer bounds, and enforced multi-step workflow states** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-6.gif)

---

## 1. Overview & Security Context

Preventing negative quantities, client-supplied prices, integer overflow, and skipped checkout steps through server-side state machines.

### Root Cause & Core Principle
Trusting client-submitted prices, negative item counts, or step indices lets users bypass payment totals or jump directly to order confirmation.

| Field | Detail |
|---|---|
| **Core Focus** | Server-authoritative pricing, integer bounds, and enforced multi-step workflow states |
| **Difficulty** | Intermediate |
| **Category** | Web |
| **Tags** | `#portswigger` · `#web` · `#api-security` · `#idor` · `#auth-bypass` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```python
# Compute totals exclusively from server-side catalog prices and validate positive bounded quantities
if not (1 <= qty <= 99):
    raise ValueError("Invalid quantity")
unit_price_cents = catalog.get_price_cents(item_id)
total_cents = unit_price_cents * qty
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Never accept prices, discounts, or totals from client requests—recompute from server records.
- **Action:** Validate strict min/max integer bounds (`1 <= qty <= MAX`) and prevent signed integer wrap-around.
- **Action:** Persist workflow states server-side and verify the previous step completed before transitioning.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
