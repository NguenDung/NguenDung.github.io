---
title: "pwnable.kr — horcruxes: Control-Flow Guardrails & Function Entry Checks"
description: "How PIE and CFI prevent jumping directly into arbitrary internal functions — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2023-07-21"
slug: "pwnable-horcruxes-ret-sled-and-cfi-lessons"
category: "Pwn"
series: "pwnable"
seriesOrder: 7
difficulty: "Intermediate"
tags: ["pwnable", "pwn", "rop", "mitigations"]
officialUrl: "https://pwnable.kr/"
featured: false
comments: true
readingTime: 4
---

Konmachi! **SuiiKawaii** here — today we are examining **pwnable.kr — horcruxes**, a binary challenge that beautifully demonstrates why modern ELF executables rely on **PIE** (Position Independent Executables), stack canaries, and **Control-Flow Integrity (CFI)**. Instead of popping a shell, `horcruxes` isolates pure control-flow redirection: chaining calls across seven internal functions (`A()` through `G()`) and returning back to `ropme()`.

![Suisei Intro](/assets/images/picoctf/suisei-5.gif)

---

## Challenge Architecture: Why `horcruxes` Was Vulnerable

In `horcruxes`, the program generates seven random integers (`a..g`), sums them into `sum`, and prompts the user inside `ropme()` using an unbounded `gets(s)` read. Seven helper functions (`A()`..`G()`) each print one of the random values, and `ropme()` only reveals the secret if you enter the exact `sum`.

Under modern defaults, overflowing a stack buffer inside `ropme()` would fail immediately. Why did `horcruxes` allow control-flow redirection across `A()`..`G()` and back to `ropme()`? Because **three structural guardrails were absent**:

| Missing Guardrail | What It Enables in `horcruxes` | Modern Compiler Defense |
|---|---|---|
| **No Stack Canary (`-fno-stack-protector`)** | Overwriting the saved return address on the stack goes undetected before `ret` executes | `-fstack-protector-strong` places a randomized secret word before the saved frame/return pointer |
| **No PIE (`ET_EXEC` fixed base)** | Code addresses for `A()`..`G()` and `ropme()` remain static across runs even when kernel ASLR randomizes the stack and `libc` | `-fPIE -pie` compiles the main binary as `ET_DYN` so ASLR randomizes every internal function address |
| **No Backward-Edge CFI / Shadow Stack** | The CPU executes `ret` to any arbitrary aligned instruction address on the stack | Hardware Shadow Stack (Intel CET) & Clang CFI verify return targets against legitimate call sites |

---

## Inspecting Binary Mitigations with `readelf` & `checksec`

Whenever you audit a compiled C/C++ service, verify its ELF type and security headers first. A non-PIE binary shows `Type: EXEC (Executable file)`, whereas a hardened PIE binary shows `Type: DYN (Position-Independent Executable file)`:

```bash
# Check ELF header type, GNU_STACK permissions, and dynamic security flags
readelf -h ./horcruxes_lab | grep -E 'Type:|Entry point'
readelf -l ./horcruxes_lab | grep -A1 GNU_STACK

# Check full mitigation posture (Canary, NX, PIE, RELRO, SHSTK/IBT)
checksec --file=./horcruxes_lab
```

On an unhardened legacy build, `checksec` clearly flags the missing protections:

```text
RELRO           STACK CANARY      NX            PIE             FORTIFY
Partial RELRO   No canary found   NX enabled    No PIE          No
```

Notice that **NX (Non-Executable Stack) is enabled**, which blocks injecting shellcode onto the stack—yet without a stack canary, PIE, or return-address protection, an attacker does not need executable stack memory at all; they simply redirect `ret` across existing code paths (`A()`..`G()`).

---

## How CFI, Shadow Stacks, and State Checks Stop Arbitrary Jumps

Even if a memory bug were present somewhere else in a program, defense-in-depth stops callers from jumping sideways into internal helper functions (`A()`..`G()`) out of order:

1. **Hardware Shadow Stack (Intel CET / ARM PAC):** The CPU maintains a protected, read-only shadow copy of return addresses on every `call`. When `ret` executes, the hardware compares the stack return address against the shadow stack and raises a control-protection fault (`#CP`) if they differ—defeating return-oriented chaining completely.
2. **Forward-Edge CFI (`-fsanitize=cfi` / Intel IBT):** Indirect calls and jumps can only land on `endbr64`/`endbr32` instructions or compiler-verified function-signature equivalence sets.
3. **Application-Layer State Validation:** Sensitive internal functions should never assume they were reached legitimately just because they are unexported (`static`). Validate an expected state machine or caller-supplied capability token before leaking sensitive values.

Here is how to compile a C binary with full modern ELF mitigations enabled, alongside a safe state-verification pattern:

```c
/* Defensive state-machine guard for internal sensitive operations */
#include <stdbool.h>
#include <stdint.h>

typedef enum { STATE_INIT = 0, STATE_AUTHENTICATED = 1 } auth_state_t;

static auth_state_t g_session_state = STATE_INIT;

void reveal_secret_fragment(uint32_t fragment_id) {
    /* Fail closed if control flow entered without completing auth transition */
    if (g_session_state != STATE_AUTHENTICATED) {
        return;
    }
    /* Proceed only when state invariants hold */
}
```

Compile with modern GCC/Clang hardening flags so the ELF carries full RELRO, stack canaries, PIE, `FORTIFY_SOURCE`, and Intel CET (`-fcf-protection=full`):

```bash
gcc -O2 -Wall -Wextra -Werror=format-security \
    -fstack-protector-strong -D_FORTIFY_SOURCE=3 \
    -fPIE -pie -Wl,-z,relro,-z,now \
    -fcf-protection=full -o hardened_service main.c
```

---

## Hardening Takeaways

- **Ban `gets()` and unbounded `scanf("%s")`:** Replace them with `fgets()` or explicit length-bounded `read()` loops; `gets()` was removed from the C11 standard because it cannot be used safely.
- **Never ship non-PIE (`ET_EXEC`) binaries:** ASLR only protects your application's own functions when the binary is compiled with `-fPIE -pie`.
- **Combine compiler mitigations with state invariants:** Stack canaries, Full RELRO, PIE, and CET (`-fcf-protection=full`) protect control flow at the ABI/hardware layer, while explicit state checks guard business logic.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/suihi.gif)
