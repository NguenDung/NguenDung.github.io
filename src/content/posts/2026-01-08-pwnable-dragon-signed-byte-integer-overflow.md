---
title: "pwnable.kr — dragon: Signed char Wraparound & Checked Arithmetic"
description: "Preventing signed 8-bit/32-bit wraparound using __builtin_add_overflow — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2026-01-08"
slug: "pwnable-dragon-signed-byte-integer-overflow"
category: "Pwn"
series: "pwnable"
seriesOrder: 28
difficulty: "Intermediate"
tags: ["pwnable", "pwn", "memory-corruption", "elf-internals"]
officialUrl: "https://pwnable.kr/"
featured: false
comments: true
readingTime: 6
---

Hello again — **SuiiKawaii** here! 👋✨ In this note we break down **pwnable.kr — dragon: Signed char Wraparound & Checked Arithmetic**, focusing on **Preventing signed 8-bit/32-bit wraparound using __builtin_add_overflow** with reproducible verification steps and durable defensive takeaways.

![Suisei Intro](/assets/images/binary/sui.gif)

---

## 1. Overview & Security Context

Preventing signed 8-bit/32-bit wraparound using __builtin_add_overflow — practical walkthrough, root-cause analysis, and defensive engineering checklist.

### Root Cause & Core Principle
Security regressions in **Pwn** challenges almost always trace back to implicit trust across a boundary — trusting client-supplied parameters, skipping canonicalization, reusing cryptographic nonces, or granting broader runtime privileges than required.

| Field | Detail |
|---|---|
| **Core Focus** | Preventing signed 8-bit/32-bit wraparound using __builtin_add_overflow |
| **Difficulty** | Intermediate |
| **Category** | Pwn |
| **Tags** | `#pwnable` · `#pwn` · `#memory-corruption` · `#elf-internals` |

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

- **Action:** Enable `-fstack-protector-strong`, `-D_FORTIFY_SOURCE=3`, Full RELRO (`-z,relro,-z,now`), and PIE.
- **Action:** Validate unsigned lengths before every buffer copy and zero pointers immediately after `free()`.
- **Action:** Run AddressSanitizer (ASan) + UBSan + LibFuzzer continuously in CI before shipping C/C++ builds.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
