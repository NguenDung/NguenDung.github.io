---
title: "PortSwigger Academy — GraphQL Introspection, Authorization & Query Cost Limits"
description: "Securing GraphQL APIs by controlling introspection in production, enforcing per-resolver field authorization, and capping query depth and alias batching."
pubDate: "2023-12-05"
slug: "portswigger-graphql-schema-and-depth-hardening"
category: "Web"
series: "portswigger"
seriesOrder: 16
difficulty: "Intermediate"
tags: ["portswigger", "web", "graphql", "api-security", "burp-suite", "sql-injection"]
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ Today we're diving into **PortSwigger Academy — GraphQL Introspection, Authorization & Query Cost Limits**, focusing on **GraphQL schema exposure, nested query complexity, and resolver-level RBAC** from a practical engineering and defensive perspective.

![Suisei Intro](/assets/images/picoctf/suisei-5.gif)

---

## 1. Core Concept & Architecture

Securing GraphQL APIs by controlling introspection in production, enforcing per-resolver field authorization, and capping query depth and alias batching.

### Why This Matters in Practice
Relying only on gateway auth without per-field resolver checks or query cost limits exposes sensitive edges and enables alias-based rate-limit bypasses.

| Focus Area | Practical Engineering Takeaway |
|---|---|
| **Primary Topic** | GraphQL schema exposure, nested query complexity, and resolver-level RBAC |
| **Difficulty** | Intermediate |
| **Key Tags** | `#portswigger` · `#web` · `#graphql` · `#api-security` · `#burp-suite` |

---

## 2. Technical Breakdown & Reference Implementation

Below is the clean reference pattern and verification snippet I keep in my personal field notes when auditing or hardening this exact surface:

```javascript
// Enforce depth limits, disable production introspection, and authorize inside resolvers
const server = new ApolloServer({
  typeDefs,
  resolvers,
  introspection: process.env.NODE_ENV !== 'production',
  validationRules: [depthLimit(6)],
});
```

### Key Observations During Review
1. **Identify the trust boundary first:** Trace exactly where untrusted input enters the parser, OS interface, or log pipeline.
2. **Eliminate ambiguity instead of filtering strings:** Strict allow-lists, parameterized APIs, typed schemas, and kernel-enforced boundaries consistently beat fragile denylists.
3. **Verify with reproducible tests:** Capture both positive functional checks and negative boundary cases so regressions never slip back into production.

---

## 3. Defensive Hardening & Audit Checklist

- **Check:** Authorize every object and sensitive field inside the resolver or domain service layer.
- **Check:** Cap maximum query depth, alias count, and batch array sizes.
- **Check:** Use persisted queries (allow-listed query hashes) for high-security production clients.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
