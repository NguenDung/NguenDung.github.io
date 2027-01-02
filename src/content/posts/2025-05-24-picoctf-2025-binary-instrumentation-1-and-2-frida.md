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
readingTime: 4
---

Halloo, **SuiiKawaii** here! 👋✨ Sometimes a binary won't give up its secrets to `strings` or a static disassembler—it sleeps for minutes, decodes strings lazily in heap memory, or resolves functions dynamically at runtime. In **picoCTF 2025 — Binary Instrumentation 1 & 2**, we turn to **Frida** to observe API calls, bypass timer stalls, and capture decoded buffers directly from a live process inside an isolated lab.

![Suisei Intro](/assets/images/picoctf/suisei-7.gif)

---

## Static Walls vs. Runtime Observation

In both challenges, static analysis hits deliberate friction:

- **Delayed execution / sleep stalls:** Long `Sleep()` / `usleep()` loops waste analyst time or outlast naive sandbox timeouts before any interesting payload runs.
- **Dynamic API & string resolution:** Instead of listing sensitive targets in the import table, the binary resolves symbols at runtime or writes decoded data to temporary files/buffers only after initialization checks pass.

Dynamic Binary Instrumentation (DBI) lets us attach before entry, intercept specific library boundaries (`kernel32.dll` on Windows, `libc.so.6` on Linux), and inspect arguments without patching bytes on disk.

---

## Initial Triage & Import Surface

Always classify architecture, subsystem, and imported symbols first inside an offline VM or disposable container so you know which runtime ABI (`stdcall` vs. `System V AMD64`) your hooks will target:

```bash
# 1. Identify binary format, architecture, and imported symbols
file ./bininst1.exe ./bininst2.exe
rabin2 -I ./bininst1.exe
rabin2 -i ./bininst1.exe | grep -iE "sleep|file|write|proc|alloc"

# 2. Trace high-level API calls quickly with frida-trace before writing custom JS
frida-trace -i "*Sleep*" -i "*CreateFile*" -i "*WriteFile*" -f ./bininst1.exe
```

If `bininst` dynamically resolves functions with `GetProcAddress` (Windows) or `dlsym` (Linux), `frida-trace` immediately reveals which library functions get requested in sequence.

---

## Neutralizing Sleep Stalls & Tracing Resolvers (Part 1)

Once you confirm the binary stalls inside a delay function, use Frida's `Interceptor.replace` (or modify `args[0]` in `onEnter`) to fast-forward timer waits while logging dynamic symbol lookups. Notice how clean `NativeCallback` keeps the calling convention intact so the target doesn't crash on stack cleanup:

```javascript
// hook_part1.js — Fast-forward Sleep() and log dynamic API resolution
const sleepPtr = Module.findExportByName("kernel32.dll", "Sleep");
if (sleepPtr) {
  Interceptor.replace(
    sleepPtr,
    new NativeCallback(function (dwMilliseconds) {
      console.log(`[Sleep] skipped ${dwMilliseconds} ms delay`);
    }, "void", ["uint32"])
  );
}

const getProcPtr = Module.findExportByName("kernel32.dll", "GetProcAddress");
if (getProcPtr) {
  Interceptor.attach(getProcPtr, {
    onEnter(args) {
      // On Windows, ordinal lookups have high bits == 0; guard before reading string
      if (args[1].toUInt32() > 0xffff) {
        this.procName = args[1].readCString();
      } else {
        this.procName = `ordinal#${args[1].toUInt32()}`;
      }
    },
    onLeave(retval) {
      console.log(`[GetProcAddress] ${this.procName} -> ${retval}`);
    }
  });
}
```

Checking `args[1].toUInt32() > 0xffff` (or checking pointer range) avoids crashing the instrumentation script if a binary resolves an export by ordinal rather than ASCII name.

---

## Capturing Decoded Buffers & File Writes (Part 2)

In **Binary Instrumentation 2**, the target moves past simple sleep delays and writes or decodes its output via file/console APIs (such as `CreateFileA`/`WriteFile` on Windows, or `open`/`write` on Linux). Attaching to both `onEnter` and `onLeave` lets you correlate the handle created with the exact byte buffer written later:

```javascript
// hook_part2.js — Observe file creation and dump written buffers cleanly
const handles = new Map();

const createFile = Module.findExportByName("kernel32.dll", "CreateFileA");
if (createFile) {
  Interceptor.attach(createFile, {
    onEnter(args) {
      this.filename = args[0].readCString();
    },
    onLeave(retval) {
      handles.set(retval.toString(), this.filename);
      console.log(`[CreateFileA] "${this.filename}" -> handle=${retval}`);
    }
  });
}

const writeFile = Module.findExportByName("kernel32.dll", "WriteFile");
if (writeFile) {
  Interceptor.attach(writeFile, {
    onEnter(args) {
      const h = args[0].toString();
      const buf = args[1];
      const len = args[2].toInt32();
      const target = handles.get(h) || `handle:${h}`;
      console.log(`[WriteFile] target=${target} bytes=${len}`);
      console.log(hexdump(buf, { length: Math.min(len, 128), header: true }));
    }
  });
}
```

Because Frida attaches at process spawn (`-f`), it catches early initialization writes before a temporary file is deleted or overwritten.

---

## Reproducible Lab Execution & Sandbox Hygiene

Always execute unknown CTF or reverse-engineering samples inside a snapshot-backed, network-isolated VM with non-privileged user accounts:

```bash
# Spawn suspended, inject hooks before entrypoint runs, and log output to a file
frida -f ./bininst2.exe -l hook_part1.js -l hook_part2.js --no-pause | tee trace.log

# Cleanly terminate lingering sandbox processes after analysis
pkill -f bininst || true
```

---

## Defensive & Reverse-Engineering Takeaways

- **Observe boundaries, not just instructions:** Hooking libc/Win32 I/O and resolver APIs frequently surfaces decoded payloads faster than manually reversing custom encryption loops.
- **Avoid security-by-obscurity delays:** `Sleep()` loops and runtime `GetProcAddress` calls slow down casual triage, not an analyst with DBI.
- **Turn runtime behavior into detections:** Log observed file paths, mutexes, and API call sequences into deterministic YARA or ETW/auditd rules for blue-team visibility.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/linux/suimaid.gif)
