---
title: "Cloud CTF — Kubernetes Goat: Stopping Pod-to-Metadata SSRF with NetworkPolicies"
description: "Default-deny egress NetworkPolicies blocking 169.254.169.254 and internal control planes — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-02-18"
slug: "cloudctf-k8s-goat-ssrf-and-network-policies"
category: "Web"
series: "cloudctf"
seriesOrder: 17
difficulty: "Intermediate"
tags: ["cloudctf", "kubernetes", "ssrf", "networking"]
officialUrl: "https://flaws.cloud/"
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **Cloud CTF — Kubernetes Goat: Stopping Pod-to-Metadata SSRF with NetworkPolicies**, focusing on **Default-deny egress NetworkPolicies blocking 169.254.169.254 and internal control planes** with reproducible verification steps and durable defensive takeaways.

![Suisei Intro](/assets/images/natas/suipad.gif)

---

## 1. Overview & Security Context

Default-deny egress NetworkPolicies blocking 169.254.169.254 and internal control planes — practical walkthrough, root-cause analysis, and defensive engineering checklist.

### Root Cause & Core Principle
Security regressions in **Web** challenges almost always trace back to implicit trust across a boundary — trusting client-supplied parameters, skipping canonicalization, reusing cryptographic nonces, or granting broader runtime privileges than required.

| Field | Detail |
|---|---|
| **Core Focus** | Default-deny egress NetworkPolicies blocking 169.254.169.254 and internal control planes |
| **Difficulty** | Intermediate |
| **Category** | Web |
| **Tags** | `#cloudctf` · `#kubernetes` · `#ssrf` · `#networking` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```yaml
# Hardened Kubernetes Pod security baseline (Restricted PSA profile)
securityContext:
  runAsNonRoot: true
  runAsUser: 10001
  seccompProfile:
    type: RuntimeDefault
containers:
  - name: app
    securityContext:
      allowPrivilegeEscalation: false
      readOnlyRootFilesystem: true
      capabilities:
        drop: ["ALL"]
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, binaries, or cloud events cross into privileged logic.
2. **Verify reproducibly:** Script deterministic verification checks so fixes remain testable in CI and post-patch audits.
3. **Harden structurally:** Replace brittle blocklists with architecture-level guarantees (strict schemas, AEAD, least privilege, and modern compiler mitigations).

---

## 3. Defensive Checklist

- **Action:** Enforce server-side authentication and object-level ownership checks on every route.
- **Action:** Use parameterized queries, strict DTO schema validation, and context-aware output encoding.
- **Action:** Deploy strict `Content-Security-Policy`, `SameSite` cookies, and pinned origin allowlists.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
