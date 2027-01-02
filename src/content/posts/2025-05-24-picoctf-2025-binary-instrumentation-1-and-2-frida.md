---
title: "picoCTF 2025 — Binary Instrumentation 1 & 2: Dynamic API Observation"
description: "Tracing runtime API calls cleanly during authorized binary reverse engineering — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-06-21"
slug: "picoctf-2025-binary-instrumentation-1-and-2-frida"
category: "Reverse Engineering"
series: "picoctf"
seriesOrder: 51
difficulty: "Intermediate"
tags: ["picoctf", "reverse-engineering", "frida", "anti-debugging"]
officialUrl: "https://play.picoctf.org/"
featured: false
comments: true
readingTime: 7
---

You launch an unfamiliar binary in a sandbox, wait ten seconds, and nothing happens—CPU sits near zero, `strings` earlier turned up mostly boilerplate runtime noise, and the import table looks suspiciously sparse. Before burning an hour tracing obfuscated initialization loops in a disassembler, it is usually faster to intercept the process at its OS API boundaries and watch what it actually asks the kernel to do.

That is the core workflow behind **picoCTF 2025 — Binary Instrumentation 1 & 2** (**SuiiKawaii** here with my lab notes). Both challenges push back against naive static analysis—first with deliberate sleep stalls and dynamic symbol resolution, then with runtime buffer decoding written through file or console APIs—making them ideal targets for **Frida** dynamic binary instrumentation (DBI).

![Suisei Intro](/assets/images/picoctf/suisei-7.gif)

---

## Why Static Triage Hits a Wall

When a binary avoids storing plaintext strings in `.rdata` or `.rodata` and omits sensitive imports from its Import Address Table (IAT) or `.dynsym`, static tools only see the loader scaffolding. Instead of calling `WriteFile` or `CreateFileA` directly through a named import slot, the binary calls `GetProcAddress` (or `dlsym` on Linux) at runtime, resolves function pointers into registers, sleeps past automated sandbox timers, and decrypts data onto the heap moments before emitting it.

Patching those checks on disk works, but it alters binary hashes, breaks signatures, and forces you to re-patch every new build. Frida solves this cleanly in memory using **Gum**, its instrumentation engine:

```text
  frida -f ./bininst2.exe (spawned suspended before entrypoint)
         |
         v
  [Inject frida-agent] ---> Overwrites prologue of target API (e.g., Sleep / WriteFile)
         |                  with jump trampoline -> GumJS Interceptor
         v
  Target calls API -------> onEnter(args) logs / mutates args (or skips via NativeCallback)
         ^                        |
         |                        v
  Caller resumes <--------- Trampoline executes saved original prologue bytes + onLeave(retval)
```

Because `frida -f` spawns the process in a suspended state (`CREATE_SUSPENDED` on Windows, `ptrace` stop before `main` on Linux), your JavaScript hooks are active before the binary's first user instruction executes. Under the hood, Gum copies the target function's first few prologue instructions into a dynamically allocated trampoline page, patches the entry with an unconditional jump to your callback, and relocates any `RIP`-relative instructions (such as `lea` or `call` offsets on x86-64) so the saved prologue still executes cleanly when control returns to the original function.

One subtlety worth knowing: if a compiler emits a tiny leaf function under five bytes without Windows hot-patch padding (`mov edi, edi` preceded by five `nop`s), inline prologue patching can spill into the neighboring function. Standard Win32 and libc exports (`Sleep`, `GetProcAddress`, `CreateFileA`, `WriteFile`) carry ample prologue space, which is why hooking at the OS library boundary is far more reliable than hooking random internal helper functions mid-binary.

---

## ABI Reconnaissance & `LD_PRELOAD` vs. Frida

Before writing a single line of Frida JavaScript, classify the target's architecture, OS subsystem, and calling convention inside an isolated, snapshot-backed VM. Hook stability depends entirely on matching the binary's ABI:

```bash
# 1. Identify binary format, bitness, and subsystem
file ./bininst1.exe ./bininst2.exe
rabin2 -I ./bininst1.exe

# 2. Inspect static imports and suspicious API families
rabin2 -i ./bininst1.exe | grep -iE "sleep|delay|proc|file|write|alloc|crypt"

# 3. Quick wildcard trace to see which libraries actually fire at runtime
frida-trace -i "*Sleep*" -i "*GetProcAddress*" -i "*CreateFile*" -i "*WriteFile*" -f ./bininst1.exe
```

If you are inspecting a Linux ELF variant instead of a Windows PE, check `readelf -Ws ./bininst` and trace `usleep`, `nanosleep`, `dlsym`, `openat`, and `write`. Analysts sometimes ask why we reach for Frida instead of a simple `LD_PRELOAD` shared library on Linux. `LD_PRELOAD` only intercepts symbols resolved dynamically by the ELF loader (`ld-linux.so`) through the Global Offset Table—it misses statically linked functions, stripped binaries issuing raw `syscall` wrappers, and internal offsets inside libraries loaded late via `dlopen`. Frida's `Interceptor` attaches directly to resolved memory addresses at any point in the process lifecycle, covering both dynamic imports and unexported offsets once you compute their module base offset.

Why does the ABI matter so much? On 32-bit Windows (`stdcall`), the **callee** (`Sleep(dwMilliseconds)`) cleans the stack (`ret 4`), whereas on 64-bit Windows (`win64` fastcall) and Linux System V AMD64, arguments arrive in registers (`RCX/RDX/R8/R9` vs. `RDI/RSI/RDX/RCX`) and the **caller** manages stack space. If you use `Interceptor.replace` with the wrong argument count or calling convention on a 32-bit PE, `ESP` drifts by 4 bytes per call and the process crashes two instructions later.

---

## Bypassing Timer Stalls & Watching Dynamic Resolvers (Part 1)

Once `frida-trace` confirms the binary is stalling inside `Sleep()` (or looping on `GetTickCount` / `QueryPerformanceCounter`), replacing `Sleep` with a `NativeCallback` lets execution fast-forward immediately while keeping stack cleanup intact. Pair that with an `Interceptor.attach` hook on `GetProcAddress` so every dynamically resolved symbol prints as soon as the binary looks it up:

```javascript
// hook_part1.js — Skip Sleep() stalls and trace dynamic Win32 symbol lookups
const sleepPtr = Module.findExportByName("kernel32.dll", "Sleep");
if (sleepPtr) {
  Interceptor.replace(
    sleepPtr,
    new NativeCallback(function (dwMilliseconds) {
      console.log(`[Sleep] bypassed ${dwMilliseconds} ms delay`);
    }, "void", ["uint32"])
  );
}

const getProcPtr = Module.findExportByName("kernel32.dll", "GetProcAddress");
if (getProcPtr) {
  Interceptor.attach(getProcPtr, {
    onEnter(args) {
      // Win32 MAKEINTRESOURCE packs 16-bit ordinals into low bits (<= 0xffff);
      // calling readCString() on an ordinal integer triggers an access violation.
      const argAddr = args[1];
      if (argAddr.compare(ptr("0xffff")) > 0) {
        this.procName = argAddr.readCString();
      } else {
        this.procName = `ordinal#${argAddr.toUInt32()}`;
      }
    },
    onLeave(retval) {
      console.log(`[GetProcAddress] ${this.procName} -> ${retval}`);
    }
  });
}
```

Two practical edge cases show up regularly here:

1. **Ordinal lookups:** Checking `argAddr.compare(ptr("0xffff")) > 0` works safely across both 32-bit and 64-bit pointers, preventing Frida from dereferencing an integer ordinal like `0x002a` as a string pointer.
2. **Lower-level delay APIs:** Some samples bypass `kernel32!Sleep` by calling `SleepEx`, `WaitForSingleObject`, or directly invoking `ntdll!NtDelayExecution`. If hooking `Sleep` doesn't eliminate the pause, widen your `frida-trace` filter to `-i "ntdll.dll!*Delay*"`.

---

## Correlating File Handles & Capturing Decoded Payloads (Part 2)

In **Binary Instrumentation 2**, skipping the timer is only half the story: the binary decodes its payload dynamically and writes it out through Windows file or console I/O (`CreateFileA`/`CreateFileW` paired with `WriteFile`). Hooking `WriteFile` by itself shows bytes leaving the process, but correlating `onLeave` from `CreateFile*` lets you tag every buffer with its destination path or device (`CONOUT$`, temporary files, or pipes):

```javascript
// hook_part2.js — Track file handles and dump written buffers before cleanup
const handles = new Map();
const INVALID_HANDLE = ptr("-1").toString();

function hookCreateFile(apiName, isWide) {
  const addr = Module.findExportByName("kernel32.dll", apiName);
  if (!addr) return;
  Interceptor.attach(addr, {
    onEnter(args) {
      this.filename = isWide ? args[0].readUtf16String() : args[0].readCString();
    },
    onLeave(retval) {
      const h = retval.toString();
      if (h !== INVALID_HANDLE) {
        handles.set(h, this.filename);
        console.log(`[${apiName}] "${this.filename}" -> handle=${h}`);
      }
    }
  });
}

hookCreateFile("CreateFileA", false);
hookCreateFile("CreateFileW", true);

const writeFile = Module.findExportByName("kernel32.dll", "WriteFile");
if (writeFile) {
  Interceptor.attach(writeFile, {
    onEnter(args) {
      const h = args[0].toString();
      const buf = args[1];
      const len = args[2].toUInt32();
      const target = handles.get(h) || `handle:${h}`;
      console.log(`[WriteFile] target=${target} bytes=${len}`);
      if (len > 0) {
        console.log(hexdump(buf, { length: Math.min(len, 256), header: true }));
      }
    }
  });
}
```

Watch out for two subtle failure modes when instrumenting I/O:

- **Wide-string APIs:** Modern Windows binaries frequently call `CreateFileW` with UTF-16LE strings; calling `readCString()` on `"C\x00:\x00..."` truncates the filename to a single character `"C"`.
- **Buffered runtime wrappers:** If a binary uses C `printf` or `fwrite`, small chunks may sit inside libc/CRT user-space buffers until flush or process exit, whereas `WriteFile` / `write` triggers immediately at the syscall wrapper boundary.

Run both scripts together inside your disposable sandbox VM and tee the trace to disk so transient temp files never slip away:

```bash
frida -f ./bininst2.exe -l hook_part1.js -l hook_part2.js --no-pause | tee frida_trace.log
```

---

## Defensive & Detection Engineering Takeaways

From a defender's and software engineer's standpoint, these challenges highlight both why fragile obfuscation fails and how blue teams spot instrumentation or evasion in production:

- **Obfuscation delays triage, not analysis:** Hiding strings behind XOR loops, `Sleep()` stalls, or `GetProcAddress` lookups never secures embedded API keys or proprietary logic once code runs on an endpoint controlled by a user.
- **Detecting DBI tampering in sensitive apps:** Anti-cheat and endpoint-hardening agents look for Frida artifacts by scanning for `gum-js-loop` / `gmain` threads, checking `VirtualQuery` for unbacked `RWX` trampoline pages, and comparing in-memory prologue bytes of `ntdll.dll` / `kernel32.dll` against clean disk sections.
- **Turning trace logs into telemetry:** In malware triage, convert observed `CreateFile*` paths, dynamic API sequences, and decoded byte patterns directly into deterministic **YARA** rules or **Sysmon / auditd** behavioral detections rather than relying on static file hashes.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/linux/suimaid.gif)
