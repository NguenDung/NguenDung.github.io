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
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ Memory corruption in C and C++ rarely happens because someone skipped a single magic switch; it turns exploitable when missing compiler mitigations leave GOT entries writable, stack frames unguarded, or undefined behavior silent until production. Standardizing **two distinct flag profiles**—one for **hardened production binaries** (Full RELRO, PIE, CET, Fortify) and one for **CI fuzzing/testing** (ASan + UBSan)—catches bugs early and sharply raises exploitation cost.

![Suisei Binary Hardening](/assets/images/picoctf/suisei-9.gif)

---

## Memory-Safety Threat Model & Defense-in-Depth Layers

Compiler and linker protections work as layered barriers rather than silver bullets:

- **Compile-time & Runtime Checks (CI/Fuzzing):** `AddressSanitizer` (ASan) detects heap/stack out-of-bounds access and use-after-free bugs using shadow memory, while `UndefinedBehaviorSanitizer` (UBSan) catches signed integer overflows, misaligned pointers, and shift errors before they become silent truncation bugs.
- **Production Binary Mitigations:** Position-Independent Executables (`-fPIE -pie`) randomize code addresses under ASLR; **Full RELRO** (`-Wl,-z,relro,-z,now`) resolves dynamic symbols at startup and maps the Global Offset Table (`.got.plt`) read-only; `-fstack-protector-strong` places canary cookies before saved return addresses; and **Intel CET** (`-fcf-protection=full`) emits hardware Indirect Branch Tracking (`IBT`) and Shadow Stack (`SHSTK`) metadata to block ROP/JOP gadgets.

---

## Where Default Builds Quietly Fall Short

1. **Shipping Partial RELRO (`-Wl,-z,relro` without `now`):** Lazy dynamic binding keeps `.got.plt` writable at runtime, allowing a single write-what-where primitive to hijack library function pointers (`printf`, `free`, `puts`).
2. **Compiling with `-O0` and expecting `_FORTIFY_SOURCE`:** `_FORTIFY_SOURCE=2` or `3` requires optimization (`-O2` or higher) so the compiler can evaluate `__builtin_object_size` / `__builtin_dynamic_object_size` and replace unsafe `memcpy`/`strcpy` calls with bounds-checked variants.
3. **Omitting `-fstack-clash-protection`:** Large variable-length arrays or multi-page `alloca()` allocations can jump right over the single 4 KB guard page onto adjacent heap or thread stacks without touching it.
4. **Running Sanitizers in Production:** ASan carries ~2x memory/CPU overhead and alters allocator behavior; keep sanitizers strictly inside CI test suites and libFuzzer targets while shipping hardened release flags to production.

---

## Production & Fuzzing CMake Profiles

Separate your release hardening target from your sanitizer verification preset cleanly inside `CMakeLists.txt`:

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

Notice what happens when a classic signed-integer size check wraps around in C:

```c
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

// Vulnerable: signed int arithmetic can overflow (UB) before comparison
int copy_record_bad(int len, const char *src) {
    if (len + 1 > 64) return -1;          // Signed overflow if len == INT_MAX!
    char *buf = malloc((size_t)len + 1);
    if (!buf) return -1;
    memcpy(buf, src, (size_t)len);        // Huge copy when len < 0
    buf[len] = '\0';
    free(buf);
    return 0;
}

// Hardened: unsigned size_t + explicit upper bound before arithmetic
int copy_record_safe(size_t len, const char *src) {
    if (!src || len >= 64) return -1;     // Safe against wraparound
    char *buf = malloc(len + 1);
    if (!buf) return -1;
    memcpy(buf, src, len);
    buf[len] = '\0';
    free(buf);
    return 0;
}
```

Compiling `copy_record_bad` under the `Sanitize` preset immediately halts execution with an explicit UBSan diagnostic on the overflowing addition:

```text
src/main.c:6:13: runtime error: signed integer overflow: 2147483647 + 1 cannot be represented in type 'int'
SUMMARY: UndefinedBehaviorSanitizer: undefined-behavior src/main.c:6:13
```

---

## Binary Hardening Verification (`checksec` & `readelf`)

Never assume build scripts applied your flags—especially when linking third-party static libraries. Verify the final Release ELF binary directly in CI:

```bash
$ checksec --file=./build-release/parser_svc
RELRO           STACK CANARY      NX            PIE             RPATH      RUNPATH      FORTIFY   FILE
Full RELRO      Canary found      NX enabled    PIE enabled     No RPATH   No RUNPATH   Yes       ./build-release/parser_svc

$ readelf -n ./build-release/parser_svc | grep -A2 "GNU_PROPERTY_X86_FEATURE_1"
      Properties: x86 feature: IBT, SHSTK
```

Seeing `Full RELRO`, `Canary found`, `NX enabled`, `PIE enabled`, `FORTIFY: Yes`, and `IBT, SHSTK` in the compiled output proves every mitigation survived the entire toolchain and linker pipeline.

---

## CI/CD Build Gate Checklist

- **Enforce `Full RELRO`, `PIE`, `NX`, `Canary`, and `CET` in Release CI:** Fail builds automatically if `checksec --format=json` or `readelf` reports `Partial RELRO` or missing `SHSTK`/`IBT`.
- **Pair `-O2` with `-D_FORTIFY_SOURCE=3`:** Confirm libc fortified bounds checks (`__memcpy_chk`, `__snprintf_chk`) appear in `nm -u`.
- **Run ASan + UBSan on every unit test and libFuzzer harness:** Set `ASAN_OPTIONS=detect_leaks=1:abort_on_error=1` and `-fno-sanitize-recover=all` so UB never passes silently.
- **Treat format-string warnings as hard errors:** Always compile with `-Werror=format-security` across C and C++ targets.

---

## Thanks for reading!

Until next time — **Otsumachi!! 💙☄️✨**

![Cinema](/assets/images/behemoth/sui.gif)
