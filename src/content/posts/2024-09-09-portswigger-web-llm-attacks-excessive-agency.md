---
title: "PortSwigger — Web LLM Attacks: Excessive Agency & Insecure Output Handling"
description: "Auditing web chatbots that call backend SQL/account APIs or reflect markdown/HTML into the browser without output encoding."
pubDate: "2024-09-09"
slug: "portswigger-web-llm-attacks-excessive-agency"
category: "Web"
series: "portswigger"
seriesOrder: 28
difficulty: "Intermediate"
tags: ["portswigger","web","ai-security","owasp-llm","ai-agents"]
officialUrl: "https://portswigger.net/web-security"
featured: false
comments: true
readingTime: 7
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **PortSwigger — Web LLM Attacks: Excessive Agency & Insecure Output Handling**, focusing on **Least-privilege LLM API bindings and sanitizing LLM outputs before DOM rendering** with practical verification snippets and durable defensive takeaways.

![Suisei Intro](/assets/images/picoctf/suisei-7.gif)

---

## 1. Overview & Security Context

Auditing web chatbots that call backend SQL/account APIs or reflect markdown/HTML into the browser without output encoding.

### Root Cause & Core Principle
Wiring web chatbots directly to privileged backend APIs without per-user authorization lets prompt injection delete accounts or dump private records.

| Field | Detail |
|---|---|
| **Core Focus** | Least-privilege LLM API bindings and sanitizing LLM outputs before DOM rendering |
| **Difficulty** | Intermediate |
| **Category** | Web |
| **Tags** | `#portswigger` · `#web` · `#ai-security` · `#owasp-llm` · `#ai-agents` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```python
# Bind every LLM tool call to the authenticated user's own session & permission context
def tool_get_orders(current_user_id: str, order_id: str):
    return order_repo.find_by_id_and_owner(order_id, owner_id=current_user_id)
```

### Key Walkthrough Steps
1. **Map the trust boundary:** Identify exactly where untrusted inputs, headers, tokens, or files cross into privileged logic.
2. **Verify reproducibly:** Script checks in Python, Bash, or SQL so findings can be re-tested cleanly after patching.
3. **Fix at the architecture layer:** Replace brittle blocklists with strong primitives (prepared statements, allowlists, AEAD, least privilege).

---

## 3. Defensive Checklist

- **Action:** Scope every LLM-callable API to the active user’s identity and least-privilege permissions.
- **Action:** Treat LLM output identically to untrusted user input—HTML-encode or DOMPurify before rendering.
- **Action:** Require explicit out-of-band confirmation before destructive actions (account delete, email change).

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
