---
title: "pwnable.kr — simple login: Base64 Output Sizing & Frame Pointer Safety"
description: "Validating decoded output byte lengths before writing to fixed stack buffers — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2023-08-06"
slug: "pwnable-simple-login-base64-decode-sizing"
category: "Pwn"
series: "pwnable"
seriesOrder: 8
difficulty: "Intermediate"
tags: ["pwnable", "pwn", "buffer-overflow", "encoding"]
officialUrl: "https://pwnable.kr/"
featured: false
comments: true
readingTime: 5
---

Konmachi! **SuiiKawaii** here — today we are dissecting **pwnable.kr — simple login**, a classic 32-bit x86 challenge where a tiny mismatch between Base64 decoded byte sizing and a fixed stack buffer turns a 4-byte saved frame pointer (`EBP`) overwrite into full control-flow redirection. If you have ever wondered how an off-by-four overflow that cannot even reach the return address still pivots execution, grab a coffee and trace the stack frames with me!

![Suisei Intro](/assets/images/picoctf/suisei-5.gif)

---

## Challenge Context & Binary Triage

The `login` binary reads up to 30 characters of Base64-encoded input from `stdin`, decodes it into an integer-indexed `.bss` array (`input`), checks that the decoded length is at most `12` bytes, and then passes that decoded buffer into `auth(int len)`. Inside `auth()`, the program copies the decoded bytes onto the stack, computes an MD5 digest, and compares it against a hardcoded hash.

Running basic static triage immediately reveals why a 4-byte frame corruption is possible without triggering a canary failure:

```bash
$ file ./login
./login: ELF 32-bit LSB executable, Intel 80386, version 1 (SYSV), dynamically linked, not stripped

$ checksec --file=./login
    Arch:     i386-32-little
    RELRO:    Partial RELRO
    Stack:    No canary found
    NX:       NX enabled
    PIE:      No PIE (0x8048000)
```

With `NX` enabled, no stack canary, and `No PIE`, the `.bss` buffer (`input`) and all `.text` addresses remain fixed across runs.

---

## Base64 Expansion Math & the Off-by-Four Boundary

When auditing decoders, developers frequently conflate *encoded* capacity with *decoded* capacity—or hardcode an upper bound that does not match the destination struct. Base64 encodes every 3 raw bytes (`24` bits) into 4 ASCII characters (`4 * 6` bits), using `=` padding when the input byte count is not divisible by 3:

- 12 raw bytes encode to `ceil(12 / 3) * 4 = 16` Base64 characters.
- `main()` allows up to 30 characters of Base64 input (up to ~22 raw bytes), then checks `if (len > 12)` before calling `auth(len)`.
- Inside `auth()`, however, the destination stack buffer is only **8 bytes** wide (`[ebp-0x8]`), leaving a **4-byte** gap (`12 - 8 = 4`) directly into saved `EBP`.

Inspecting the disassembly of `auth()` and `main()` confirms the exact frame layout:

```text
08049278 <auth>:
 8049278:  55                    push   ebp
 8049279:  89 e5                 mov    ebp, esp
 804927b:  83 ec 28              sub    esp, 0x28
 ...
 8049291:  8b 45 08              mov    eax, DWORD PTR [ebp+0x8]   ; decoded length (<= 12)
 8049294:  89 44 24 08           mov    DWORD PTR [esp+0x8], eax
 8049298:  c7 44 24 04 40 eb 0d  mov    DWORD PTR [esp+0x4], 0x80deb40 ; .bss input
 80492a0:  8d 45 f4              lea    eax, [ebp-0xc]              ; local buffer below saved EBP
 ...
 80492e8:  c9                    leave
 80492e9:  c3                    ret

08049302 <main>:
 ...
 80493e5:  e8 8e fe ff ff        call   8049278 <auth>
 ...
 8049419:  c9                    leave
 804941a:  c3                    ret
```

Notice the critical detail: `memcpy` copies up to 12 bytes starting at `[ebp-0x8]` (or `[ebp-0xc]` depending on alignment padding in the compiled build—specifically reaching right through the 4 bytes of saved `EBP` at `[ebp+0x0]`). It **cannot** overwrite `auth()`'s own return address at `[ebp+0x4]`, so `auth()` still returns cleanly to `main()`.

---

## How a 4-Byte Saved EBP Overwrite Pivots ESP

On 32-bit x86, the `leave` instruction is shorthand for two operations:

```text
mov esp, ebp
pop ebp
```

When `auth()` returns, its `leave; ret` pops our 4 overflowed bytes into `EBP` and returns normally to `0x080493ea` inside `main()`. At that point `ESP` is intact, so `main()` continues until it reaches its own epilogue at `0x08049419`:

1. `main()` executes `mov esp, ebp`, setting `ESP` to the **corrupted `EBP`** left behind by `auth()`.
2. `main()` executes `pop ebp`, advancing `ESP` by 4 bytes (`corrupted_ebp + 4`) and loading the first 4 bytes from that new stack location into `EBP`.
3. `main()` executes `ret`, popping the 32-bit word at `[corrupted_ebp + 4]` directly into `EIP`.

In a local GDB verification session, passing 12 decoded bytes where bytes `8..11` contain a sentinel marker (`0x41414141`) demonstrates the two-step pivot cleanly:

```text
(gdb) b *0x080492e8
(gdb) r <<< $(python3 -c 'import base64; print(base64.b64encode(b"BBBBCCCCAAAA").decode())')
(gdb) x/4wx $ebp-0x8
0xffffd1b0: 0x42424242  0x43434343  0x41414141  0x080493ea
(gdb) c
# Stops if we place a breakpoint at main's ret (0x0804941a):
(gdb) i r esp ebp
esp            0x41414145  0x41414145
ebp            0x...
```

Because `input` resides at a static `.bss` address in a `No PIE` binary, an untrusted caller can point the saved `EBP` at `[input_addr - 4]` (or `input_addr` with a 4-byte prefix), causing `main`'s `ret` to resume inside data stored in `.bss`.

---

## Defensive Fixes: Bounding Decoded Writes & Compiler Guards

Fixing this bug requires removing the disconnect between decoding capacity and destination buffer capacity, then backing it up with stack-smashing protections:

```c
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include <string.h>

// Decode Base64 directly into caller-owned storage bounded by out_cap.
// Returns false on malformed padding, non-canonical input, or capacity overflow.
bool b64_decode_bounded(const char *src, size_t src_len,
                        uint8_t *out, size_t out_cap, size_t *out_len);

bool verify_login_token(const char *b64_input, size_t input_len) {
    uint8_t decoded[8];
    size_t decoded_len = 0;

    // Never decode into a giant scratch buffer and check size afterward;
    // enforce the exact destination sizeof(decoded) at decode time.
    if (!b64_decode_bounded(b64_input, input_len,
                            decoded, sizeof(decoded), &decoded_len)) {
        return false;
    }

    return check_md5_digest(decoded, decoded_len);
}
```

### Hardening Summary
- **Single-source capacity bounds:** Always pass `sizeof(dest)` directly to decoders (`Base64`, `hex`, `protobuf`) instead of validating against magic constants like `12` in a separate caller function.
- **Canary & frame protection:** Compile with `-fstack-protector-strong` (or `-fstack-protector-all` on sensitive auth paths) so any overwrite between local buffers and saved `EBP` aborts before `leave; ret` executes.
- **ASLR & PIE:** Build executables with `-fPIE -pie` and `-Wl,-z,relro,-z,now` so static `.bss` addresses cannot serve as predictable pivot targets.

---

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
