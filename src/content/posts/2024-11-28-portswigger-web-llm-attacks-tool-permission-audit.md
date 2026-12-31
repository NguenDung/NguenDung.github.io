---
title: "PortSwigger — Web LLM Security: Separating User Prompts from Backend APIs"
description: "Treating LLM tool outputs as untrusted client input requiring full server-side authz — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2024-11-28"
slug: "portswigger-web-llm-attacks-tool-permission-audit"
category: "Web"
series: "portswigger"
seriesOrder: 60
difficulty: "Intermediate"
tags: ["portswigger", "web", "ai-security", "prompt-injection"]
officialUrl: "https://portswigger.net/web-security"
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **PortSwigger — Web LLM Security: Separating User Prompts from Backend APIs**, focusing on **Treating LLM tool outputs as untrusted client input requiring full server-side authz** with reproducible verification steps and durable defensive takeaways.

![Suisei Intro](/assets/images/advice/suihi.gif)

---

## 1. Overview & Security Context

Treating LLM tool outputs as untrusted client input requiring full server-side authz — practical walkthrough, root-cause analysis, and defensive engineering checklist.

### Root Cause & Core Principle
Security regressions in **Web** challenges almost always trace back to implicit trust across a boundary — trusting client-supplied parameters, skipping canonicalization, reusing cryptographic nonces, or granting broader runtime privileges than required.

| Field | Detail |
|---|---|
| **Core Focus** | Treating LLM tool outputs as untrusted client input requiring full server-side authz |
| **Difficulty** | Intermediate |
| **Category** | Web |
| **Tags** | `#portswigger` · `#web` · `#ai-security` · `#prompt-injection` |

---

## 2. Practical Reference & Verification

Use the clean reference snippet below to verify, test, or harden this behavior inside an authorized lab or audit environment:

```python
# Defensive guardrail & schema verification pattern for AI tool boundaries
from pydantic import BaseModel, Field, ConfigDict

class SafeToolInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    resource_id: str = Field(pattern=r"^[a-zA-Z0-9_-]{1,64}$")
    tenant_id: str = Field(pattern=r"^org_[a-z0-9]{8,24}$")

def authorize_tool_call(raw_args: dict, session_tenant: str) -> SafeToolInput:
    parsed = SafeToolInput.model_validate(raw_args)
    if parsed.tenant_id != session_tenant:
        raise PermissionError("Cross-tenant tool access denied")
    return parsed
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
