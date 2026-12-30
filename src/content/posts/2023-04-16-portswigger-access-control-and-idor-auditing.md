---
title: "PortSwigger Academy — Broken Access Control & IDOR Prevention"
description: "Preventing horizontal and vertical privilege issues by enforcing server-side ownership checks, opaque identifiers, and deny-by-default authorization middleware."
pubDate: "2023-04-16"
slug: "portswigger-access-control-and-idor-auditing"
category: "Web"
series: "portswigger"
seriesOrder: 6
difficulty: "Beginner"
tags: ["portswigger", "web", "idor", "auth-bypass", "api-security", "sql-injection"]
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ Today we're diving into **PortSwigger Academy — Broken Access Control & IDOR Prevention**, focusing on **Object-level authorization (BOLA/IDOR) and role enforcement** from a practical engineering and defensive perspective.

![Suisei Intro](/assets/images/picoctf/suisei-6.gif)

---

## 1. Core Concept & Architecture

Preventing horizontal and vertical privilege issues by enforcing server-side ownership checks, opaque identifiers, and deny-by-default authorization middleware.

### Why This Matters in Practice
Trusting client-supplied record IDs, role flags, or hidden admin routes without verifying session ownership on the server lets users read or modify records belonging to others.

| Focus Area | Practical Engineering Takeaway |
|---|---|
| **Primary Topic** | Object-level authorization (BOLA/IDOR) and role enforcement |
| **Difficulty** | Beginner |
| **Key Tags** | `#portswigger` · `#web` · `#idor` · `#auth-bypass` · `#api-security` |

---

## 2. Technical Breakdown & Reference Implementation

Below is the clean reference pattern and verification snippet I keep in my personal field notes when auditing or hardening this exact surface:

```typescript
// Enforce ownership directly in the data access query
export async function getInvoice(db: DB, invoiceId: string, sessionUserId: string) {
  const row = await db.queryOne(
    'SELECT id, total, status FROM invoices WHERE id = ? AND owner_id = ?',
    [invoiceId, sessionUserId]
  );
  if (!row) throw new HttpError(404, 'Not found');
  return row;
}
```

### Key Observations During Review
1. **Identify the trust boundary first:** Trace exactly where untrusted input enters the parser, OS interface, or log pipeline.
2. **Eliminate ambiguity instead of filtering strings:** Strict allow-lists, parameterized APIs, typed schemas, and kernel-enforced boundaries consistently beat fragile denylists.
3. **Verify with reproducible tests:** Capture both positive functional checks and negative boundary cases so regressions never slip back into production.

---

## 3. Defensive Hardening & Audit Checklist

- **Check:** Scope every database lookup by the authenticated session user or tenant ID.
- **Check:** Use UUIDv4/ULID identifiers as defense-in-depth alongside strict authorization checks.
- **Check:** Write automated integration tests asserting 403/404 for cross-user access attempts.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/homelab/Suiw.gif)
