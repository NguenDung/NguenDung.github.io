---
title: "Crackmes RE — WebAssembly (WASM) Reversing with wabt & wasm2c"
description: "Converting .wasm modules to WAT/C and inspecting linear memory exports — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2024-08-20"
slug: "crackmes-wasm-wat-decompilation-and-browser-re"
category: "Reverse Engineering"
series: "crackmes"
seriesOrder: 7
difficulty: "Intermediate"
tags: ["crackmes", "reverse-engineering", "wasm", "web"]
officialUrl: "https://crackmes.one/"
featured: false
comments: true
readingTime: 5
---

Konbanwa, web explorers! **SuiiKawaii** here! 💙☄️ More and more browser crackmes and client-side protection widgets are moving away from readable JavaScript into compiled **WebAssembly (`.wasm`)** blobs. At first glance a `.wasm` binary looks intimidating, but WASM is actually one of the cleanest targets to reverse: structured types, no arbitrary self-modifying code, and deterministic linear memory. Let's walk through dissecting `.wasm` modules with `wabt` (`wasm-objdump`, `wasm2wat`, `wasm2c`) and live JS instrumentation.

![Suisei Intro](/assets/images/advice/book.gif)

---

## 1. The WASM Stack Machine & JS Glue Boundary

Unlike x86-64, WebAssembly runs on a **virtual stack machine** with structured control flow (`block`, `loop`, `if`/`else`, `br_if`)—no arbitrary jumps into the middle of instructions. Every `.wasm` module communicates with JavaScript (or a WASI host) through two explicit tables:
- **Imports**: Host functions, memory, or globals injected at `WebAssembly.instantiate()` time.
- **Exports**: Functions (`check_flag`, `malloc`) and the module's **linear memory** (`WebAssembly.Memory`), which is just a resizable `ArrayBuffer` shared with JS.

That JS/WASM boundary is gold for triage: JavaScript has to encode user strings into linear memory (often via `TextEncoder` + an exported allocator) before calling into WASM, and read status codes or output buffers back out.

---

## 2. Inspecting Sections & Disassembling to WAT with `wabt`

Start every `.wasm` audit by dumping its section layout, exports, and initial data segments with `wasm-objdump`, then disassemble the binary into human-readable **WebAssembly Text Format (`.wat`)**:

```bash
$ wasm-objdump -x gate.wasm | grep -A 12 -E "Export\[|Data\["
Export[3]:
 - memory[0] -> "memory"
 - func[2] <check_token> -> "check_token"
 - func[3] <alloc> -> "alloc"
Data[1]:
 - segment[0] memory=0 offset=i32.const(1024) size=24
  - 0000400: 3f2a 197c 441b ...   ?*.|D...

$ wasm2wat --generate-names gate.wasm -o gate.wat
```

Notice `segment[0]` at linear memory offset `1024` (`0x400`): that 24-byte constant table is loaded automatically into WASM memory before execution starts. Opening `gate.wat` reveals the exact stack operations:

```wat
(func $check_token (param $ptr i32) (param $len i32) (result i32)
  (local $i i32)
  (if (i32.ne (local.get $len) (i32.const 16))
    (then (return (i32.const 0)))
  )
  (loop $cmp_loop
    ;; Load input byte at (ptr + i) and expected byte at (1024 + i)
    (if (i32.ne
          (i32.xor
            (i32.load8_u (i32.add (local.get $ptr) (local.get $i)))
            (i32.const 0x42))
          (i32.load8_u (i32.add (i32.const 1024) (local.get $i))))
      (then (return (i32.const 0)))
    )
    (local.set $i (i32.add (local.get $i) (i32.const 1)))
    (br_if $cmp_loop (i32.lt_u (local.get $i) (i32.const 16)))
  )
  (i32.const 1)
)
```

Even without a C decompiler, `gate.wat` reads cleanly top-to-bottom: input length must equal `16`, and each byte `ptr[i] ^ 0x42` is checked against `memory[1024 + i]`.

---

## 3. Lifting Stack Bytecode to C with `wasm2c`

Real-world WASM binaries compiled from Rust, Go, or Emscripten C++ contain thousands of helper functions (`dlmalloc`, UTF-8 decoders, formatting tables), making raw `.wat` tedious to read. That is where **`wasm2c`** shines: it translates the stack machine into structured C code with explicit variable names and control flow that you can read directly—or compile to an `.o` object file and open in **Ghidra** for clean decompilation:

```bash
$ wasm2c gate.wasm -o gate_lifted.c
$ grep -n -A 18 "w2c_gate_check_token" gate_lifted.c
```

Inside `gate_lifted.c`, stack pushes and pops vanish into flat SSA-like local variables (`var_i0`, `var_i1`), while memory reads become explicit bounds-checked calls (`i32_load8_u(&instance->w2c_memory, addr)`):

```c
u32 w2c_gate_check_token(w2c_gate* instance, u32 var_p0, u32 var_p1) {
  u32 var_l2 = 0;
  if (var_p1 != 16u) return 0u;
  L1:
    u32 ch = i32_load8_u(&instance->w2c_memory, var_p0 + var_l2);
    u32 target = i32_load8_u(&instance->w2c_memory, 1024u + var_l2);
    if ((ch ^ 0x42u) != target) return 0u;
    var_l2 += 1u;
    if (var_l2 < 16u) goto L1;
  return 1u;
}
```

If you compile `gate_lifted.c` alongside `wasm-rt-impl.c` (`gcc -c gate_lifted.c`), dropping the resulting object file into Ghidra or Binary Ninja gives you full cross-references across strings, memory offsets, and indirect `call_indirect` dispatch tables.

---

## 4. Inspecting Linear Memory Live in Browser DevTools / Node

When a WASM challenge relies heavily on JS-side crypto or dynamic table initialization, hooking `WebAssembly.instantiate` in a sandboxed Node script (or DevTools snippet before page load) lets you watch every exported call and inspect linear memory directly:

```javascript
// Instrument WASM exports and dump linear memory segment around offset 1024
import fs from "node:fs";

const wasmBytes = fs.readFileSync("gate.wasm");
const { instance } = await WebAssembly.instantiate(wasmBytes, {});
const mem = new Uint8Array(instance.exports.memory.buffer);

console.log("Segment @1024:", Buffer.from(mem.slice(1024, 1040)).toString("hex"));

const testInput = Buffer.from("suisei_test_1234");
const ptr = instance.exports.alloc(testInput.length);
mem.set(testInput, ptr);

const ok = instance.exports.check_token(ptr, testInput.length);
console.log(`check_token("${testInput}") ->`, ok);
```

In Chromium DevTools, you can also open the **Sources** panel, expand the `wasm://` source tree, set breakpoints directly on `.wat` lines, and inspect local variables and linear memory live without modifying a single file.

---

## 5. Defensive Takeaways for Client-Side WASM

- **WASM is a portability and speed layer, not a secrecy mechanism**: Treat compiled `.wasm` modules with the exact same threat model as minified JavaScript—anyone with a browser can dump linear memory, hook imports, and lift functions with `wasm2c`.
- **Keep authorization, licensing, and secret keys server-side**: Client-side WASM should verify formats or compute public cryptographic proofs, never guard exclusive access behind hardcoded client tables.
- **Strip debug names (`--strip-debug`) only for bundle size**, knowing that `wasm-objdump` and `wasm2c` recover full control flow and data segments regardless of missing symbol names.

---

## Thanks for reading!

May your stack heights stay balanced and your memory offsets crystal clear — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
