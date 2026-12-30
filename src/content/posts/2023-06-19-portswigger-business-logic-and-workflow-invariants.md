---
title: "PortSwigger Academy — Auditing Business Logic & State Machine Invariants"
description: "Detecting negative quantities, coupon stacking, race conditions, and skipped checkout steps by enforcing immutable server-side domain invariants."
pubDate: "2023-06-19"
slug: "portswigger-business-logic-and-workflow-invariants"
category: "Web"
series: "portswigger"
seriesOrder: 10
difficulty: "Intermediate"
tags: ["portswigger", "web", "race-condition", "api-security", "burp-suite", "sql-injection"]
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ Today we're diving into **PortSwigger Academy — Auditing Business Logic & State Machine Invariants**, focusing on **Domain-level state transitions, server-side pricing, and atomic transactions** from a practical engineering and defensive perspective.

![Suisei Intro](/assets/images/advice/suihi.gif)

---

## 1. Core Concept & Architecture

Detecting negative quantities, coupon stacking, race conditions, and skipped checkout steps by enforcing immutable server-side domain invariants.

### Why This Matters in Practice
Relying on client-submitted totals, non-atomic balance checks, or UI-enforced step ordering permits inconsistent workflow states.

| Focus Area | Practical Engineering Takeaway |
|---|---|
| **Primary Topic** | Domain-level state transitions, server-side pricing, and atomic transactions |
| **Difficulty** | Intermediate |
| **Key Tags** | `#portswigger` · `#web` · `#race-condition` · `#api-security` · `#burp-suite` |

---

## 2. Technical Breakdown & Reference Implementation

Below is the clean reference pattern and verification snippet I keep in my personal field notes when auditing or hardening this exact surface:

```sql
-- Enforce non-negative invariants and atomic balance updates inside the database
UPDATE wallets
SET balance_cents = balance_cents - ?
WHERE user_id = ? AND balance_cents >= ?;
-- Check affected_rows == 1 before fulfilling the order
```

### Key Observations During Review
1. **Identify the trust boundary first:** Trace exactly where untrusted input enters the parser, OS interface, or log pipeline.
2. **Eliminate ambiguity instead of filtering strings:** Strict allow-lists, parameterized APIs, typed schemas, and kernel-enforced boundaries consistently beat fragile denylists.
3. **Verify with reproducible tests:** Capture both positive functional checks and negative boundary cases so regressions never slip back into production.

---

## 3. Defensive Hardening & Audit Checklist

- **Check:** Recompute prices, discounts, and taxes exclusively on the server from catalog records.
- **Check:** Enforce positive numeric bounds and database CHECK constraints.
- **Check:** Wrap multi-step balance or coupon redemptions in serializable transactions or atomic UPDATEs.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
