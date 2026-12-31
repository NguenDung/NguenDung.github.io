---
title: "PortSwigger — Limit Overrun Race Conditions & Atomic DB Locks"
description: "How HTTP/2 single-packet concurrency widens sub-millisecond TOCTOU windows on coupons/balances, and how database constraints stop double-spends."
pubDate: "2024-05-29"
slug: "portswigger-race-conditions-single-packet-attack"
category: "Web"
series: "portswigger"
seriesOrder: 20
difficulty: "Advanced"
tags: ["portswigger","web","race-condition","http","api-security"]
officialUrl: "https://portswigger.net/web-security"
featured: false
comments: true
readingTime: 8
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **PortSwigger — Limit Overrun Race Conditions & Atomic DB Locks**, focusing on **HTTP/2 concurrent arrival windows, database row locking (`SELECT ... FOR UPDATE`), and idempotency keys** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-8.gif)

---

## 1. Overview & Security Context

How HTTP/2 single-packet concurrency widens sub-millisecond TOCTOU windows on coupons/balances, and how database constraints stop double-spends.

### Root Cause & Core Principle
Check-then-act application logic without transactional row locking or unique constraints lets parallel requests redeem the same coupon or balance multiple times.

| Field | Detail |
|---|---|
| **Core Focus** | HTTP/2 concurrent arrival windows, database row locking (`SELECT ... FOR UPDATE`), and idempotency keys |
| **Difficulty** | Advanced |
| **Category** | Web |
| **Tags** | `#portswigger` · `#web` · `#race-condition` · `#http` · `#api-security` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```sql
-- Enforce single-use redemption atomically inside the database engine
CREATE UNIQUE INDEX idx_coupon_user_once ON coupon_redemptions(coupon_id, user_id);
BEGIN;
SELECT balance FROM wallets WHERE user_id = $1 FOR UPDATE;
UPDATE wallets SET balance = balance - $2 WHERE user_id = $1 AND balance >= $2;
COMMIT;
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Enforce business invariants with database `UNIQUE` constraints and atomic conditional `UPDATE` statements.
- **Action:** Use `SELECT ... FOR UPDATE` or `SERIALIZABLE` isolation on financial and quota transitions.
- **Action:** Require idempotency keys on state-mutating payment and voucher APIs.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
