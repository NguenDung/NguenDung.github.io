---
title: "Modern C/C++ Hardening: ASan, UBSan, Full RELRO, PIE & CET Flags"
description: "Standardizing secure compiler/linker flags and continuous fuzzing pipelines — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2026-10-16"
slug: "playbook-c-cpp-compiler-hardening-and-sanitizers"
category: "Playbooks"
difficulty: "Intermediate"
tags: ["playbook", "pwn", "mitigations", "cicd-security"]
featured: false
comments: true
readingTime: 6
---

Run `checksec` against a random C service pulled from an internal CI artifact bucket and you will often see the exact same pattern: `PIE` is missing because a CMake target dropped `-pie` at link time, `Partial RELRO` left `.got.plt` writable, and `-D_FORTIFY_SOURCE=2` did nothing at all because someone compiled a "debuggable release" with `-O0`.

Hardening C and C++ services effectively requires splitting the build into **two non-negotiable profiles**: an instrumented **CI sanitizer build** (ASan + UBSan) that turns silent undefined behavior into immediate test failures, and a **Release ELF profile** that locks down dynamic linking, stack probing, and control-flow metadata in hardware.

![Suisei Binary Hardening](/assets/images/picoctf/suisei-9.gif)

---

## Under the Hood: How ELF Mitigations Actually Block Exploitation

Compiler flags do not magically patch memory bugs; they eliminate the predictable memory layouts and writable dispatch tables that turn a stray write into arbitrary code execution.

```text
  Virtual Address Space (Hardened x86-64 ELF)
  +----------------------------------------------------------+
  | .text (PIE + ASLR)   | Randomized base; endbr64 pads     | <- IBT blocks rogue jumps
  | .got / .got.plt      | Resolved at load; mprotect(RO)    | <- Full RELRO (-z,now)
  | Heap / Allocator     | ASan shadow byte = (addr>>3)+off  | <- CI redzones catch OOB/UAF
  | Stack Frame          | [Locals][Canary][Saved RBP][RIP]  | <- Canary + CET Shadow Stack
  | Stack Guard Page     | 4 KB unmapped; probed per page    | <- -fstack-clash-protection
  +----------------------------------------------------------+
```

- **Full RELRO (`-Wl,-z,relro,-z,now`):** Under default lazy binding (Partial RELRO), the dynamic linker leaves `.got.plt` writable so `_dl_runtime_resolve` can patch function pointers on first call. Passing `-z,now` forces `ld.so` to resolve every imported symbol before `main()` runs, then `PT_GNU_RELRO` marks the entire GOT read-only. An attacker with an arbitrary write primitive can no longer overwrite `free@GOT` with `system`.
- **PIE + ASLR (`-fPIE -pie`):** Without Position-Independent Executable codegen, the main binary's `.text` and `.data` sections map at fixed addresses (e.g., `0x400000`) even when the kernel randomizes libc and the stack, giving attackers stable ROP gadgets for free.
- **Intel CET (`-fcf-protection=full`):** Emits two complementary hardware mechanisms on supported x86-64 CPUs: Indirect Branch Tracking (`IBT`), which inserts `endbr64` landing-pad instructions at valid indirect jump/call targets, and Shadow Stack (`SHSTK`), which maintains a hardware-protected copy of return addresses and faults if a stack overflow alters `RIP` on `ret`.
- **ASan & UBSan in CI:** `AddressSanitizer` maps every 8 bytes of application memory to 1 shadow byte (`(addr >> 3) + offset`), surrounding allocations with poisoned redzones and holding freed chunks in a quarantine queue to catch use-after-free. `UndefinedBehaviorSanitizer` instruments signed arithmetic, null dereferences, misaligned pointers, and out-of-bounds shifts at the IR level before the optimizer deletes safety checks as "unreachable."

---

## Subtle Toolchain Traps That Silently Disable Protections

1. **`_FORTIFY_SOURCE=3` vs. `=2` and the `-O0` Trap:** `_FORTIFY_SOURCE=2` checks buffer bounds only when the compiler knows the object size as a compile-time constant. `_FORTIFY_SOURCE=3` (supported in GCC 12+ and Clang 16+) uses `__builtin_dynamic_object_size` to track runtime expressions such as `malloc(n)` across optimization passes, catching overflows in dynamically sized buffers too. Under `-O0`, however, those optimization passes never run, size metadata collapses to `(size_t)-1`, and zero fortified checks are emitted—always pair `_FORTIFY_SOURCE=3` with `-O2` or `-O3`.
2. **Third-Party Static Libraries Breaking CET or PIE:** If your CMake release binary links even one prebuilt `.a` archive (for instance, a vendored crypto or compression static lib) compiled without `-fcf-protection=full`, the linker strips the `GNU_PROPERTY_X86_FEATURE_1_IBT` / `SHSTK` ELF note from the final executable. The OS kernel then disables CET for the entire process without printing a warning. The same applies to `dlopen()` plugins loaded at runtime if their shared objects omit CET notes.
3. **Large `alloca()` and VLAs Jumping the Guard Page:** Standard `-fstack-protector-strong` places a canary right above saved registers, not between individual stack arrays, and a function allocating a 32 KB VLA can step straight past the OS's 4 KB stack guard page into adjacent heap or thread memory. Adding `-fstack-clash-protection` forces the compiler to touch each 4 KB page sequentially during stack expansion so the guard page always faults.
4. **Insecure `RPATH` / `RUNPATH` Entries:** Even with Full RELRO and PIE enabled, an ELF binary carrying a relative `RPATH` (like `.` or `$ORIGIN/../writable`) lets an unprivileged local user hijack shared-library loading before `ld.so` reaches `/usr/lib`. Always inspect dynamic tags and link with `-Wl,--disable-new-dtags` or strip build-tree rpaths at install time.
5. **Shipping Sanitizers in Production:** ASan carries roughly 2x memory overhead and swaps out the system allocator, which can expose its own surface via environment variables like `ASAN_OPTIONS` or `UBSAN_OPTIONS`. Keep sanitizers strictly inside CI unit tests and fuzzers.

---

## Debugging Sanitizer Failures and Reading Hardened Disassembly

When a `Sanitize` build trips in CI, you rarely need to guess which allocation overflowed. Exporting `ASAN_OPTIONS=detect_leaks=1:abort_on_error=1:symbolize=1` with `llvm-symbolizer` on `PATH` prints exact allocation and free call stacks for use-after-free bugs, making heap-lifecycle bugs dramatically faster to triage than raw `SIGSEGV` core dumps. Keep in mind one nuance when interpreting sanitizer test passes: ASan's quarantine queue delays pointer reuse, which surfaces UAF deterministically, yet it also changes heap timing—meaning multi-threaded data races still require a dedicated ThreadSanitizer (`-fsanitize=thread`) run rather than relying on ASan alone.

On the Release side, you can confirm compiler codegen directly in disassembly with `objdump -d`. Functions compiled with `-fcf-protection=full` begin with `endbr64` (`f3 0f 1e fa`) as an indirect-branch landing pad, and fortified string/memory copies resolve to `call __memcpy_chk@plt` instead of raw `memcpy@plt` whenever the compiler can bound the destination buffer.

---

## Split CMake Profiles and Signed-Overflow Verification

Define separate `Release` and `Sanitize` build configurations in `CMakeLists.txt` so developers never mix production flags with instrumentation:

```cmake
cmake_minimum_required(VERSION 3.22)
project(parser_service LANGUAGES C CXX)

add_executable(parser_svc src/main.c)

if(CMAKE_BUILD_TYPE STREQUAL "Release")
  target_compile_options(parser_svc PRIVATE
    -O2
    -D_FORTIFY_SOURCE=3
    -fPIE
    -fstack-protector-strong
    -fstack-clash-protection
    -fcf-protection=full
    -Wall -Wextra -Werror=format-security
  )
  target_link_options(parser_svc PRIVATE
    -pie
    -Wl,-z,relro,-z,now
    -Wl,-z,noexecstack
  )
elseif(CMAKE_BUILD_TYPE STREQUAL "Sanitize")
  target_compile_options(parser_svc PRIVATE
    -O1 -g -fno-omit-frame-pointer
    -fsanitize=address,undefined
    -fno-sanitize-recover=all
  )
  target_link_options(parser_svc PRIVATE
    -fsanitize=address,undefined
  )
endif()
```

Why `-fno-sanitize-recover=all`? By default, UBSan logs a diagnostic and keeps running, which lets unit tests with `exit(0)` pass right through signed integer overflows. Consider a classic length-check wraparound in a record parser:

```c
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

// Vulnerable: signed int addition overflows (UB) before the bounds check
int copy_record_bad(int len, const char *src) {
    if (len + 1 > 64) return -1;          // Signed overflow if len == INT_MAX
    char *buf = malloc((size_t)len + 1);
    if (!buf) return -1;
    memcpy(buf, src, (size_t)len);        // Massive out-of-bounds copy when len < 0
    buf[len] = '\0';
    free(buf);
    return 0;
}

// Hardened: unsigned size_t + explicit upper bound before arithmetic
int copy_record_safe(size_t len, const char *src) {
    if (!src || len >= 64) return -1;     // Eliminates wraparound and NULL dereference
    char *buf = malloc(len + 1);
    if (!buf) return -1;
    memcpy(buf, src, len);
    buf[len] = '\0';
    free(buf);
    return 0;
}
```

Under `-fsanitize=address,undefined -fno-sanitize-recover=all`, calling `copy_record_bad(INT_MAX, payload)` aborts immediately with line-level diagnostics:

```text
src/main.c:6:13: runtime error: signed integer overflow: 2147483647 + 1 cannot be represented in type 'int'
SUMMARY: UndefinedBehaviorSanitizer: undefined-behavior src/main.c:6:13
```

---

## Auditing the Final ELF Artifact in CI

Never trust `CMakeLists.txt` by inspection alone—downstream build scripts, `CFLAGS` overrides, or prebuilt vendor archives routinely strip linker flags. Inspect the compiled Release binary directly in CI with `checksec`, `readelf`, and `nm`:

```bash
# 1. Verify PIE, Full RELRO, NX, Canary, and FORTIFY on the final binary
checksec --file=./build-release/parser_svc
# Expected: Full RELRO | Canary found | NX enabled | PIE enabled | No RPATH | Yes (FORTIFY)

# 2. Confirm Intel CET (IBT + SHSTK) survived static library linking
readelf -n ./build-release/parser_svc | grep -A2 "GNU_PROPERTY_X86_FEATURE_1"
# Expected: Properties: x86 feature: IBT, SHSTK

# 3. Verify DT_BIND_NOW is present in dynamic tags and fortified libc symbols were emitted
readelf -d ./build-release/parser_svc | grep -E "(BIND_NOW|FLAGS)"
nm -u ./build-release/parser_svc | grep -E "__.*_chk"
```

If `readelf -n` drops `IBT, SHSTK`, run `readelf -n` against each linked `.a` or `.o` input to pinpoint the unhardened dependency before release. Pair that ELF gate with ASan leak detection (`ASAN_OPTIONS=detect_leaks=1:abort_on_error=1`) across unit tests and libFuzzer targets, and treat `-Werror=format-security` warnings as build-breaking errors across every C and C++ target.

---

## Thanks for reading!

Until next time — **Otsumachi!! 💙☄️✨**

![Cinema](/assets/images/behemoth/sui.gif)
