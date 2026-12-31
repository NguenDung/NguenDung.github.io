---
title: "OverTheWire Maze — Level 4 → 5"
description: "Step by step writeup for OverTheWire Maze Level 4 → 5."
pubDate: "2025-03-21"
slug: "overTheWire-Maze-Level-4-to-5"
category: "Reverse Engineering"
series: "maze"
seriesOrder: 5
difficulty: "Advanced"
tags: ["overthewire", "reverse-engineering", "ghidra", "gdb", "crypto", "ssh"]
officialUrl: "https://overthewire.org/wargames/maze/maze5.html"
comments: true
readingTime: 5
---

## Login

```bash
ssh maze4@maze.labs.overthewire.org -p <PORT>
# password: ishipaeroo
```

Binary: `/maze/maze5`

---

## Task

This binary asks for a **username** and a **key**, both required to be exactly 8 characters long. Notice how `scanf("%8s", ...)` caps each read at 8 non-whitespace characters plus a trailing NUL byte (`\0`) inside the 9-byte stack buffers `user[9]` and `pass[9]`—preventing a classic stack buffer overflow while leaving any extra characters sitting in `stdin`.

Before reaching `foo()`, `main()` runs `ptrace(PTRACE_TRACEME, 0, 0, 0) == 0` as a runtime **anti-debugging** check. In the Linux kernel (`task_struct->ptrace`), each process can have at most one active tracer. During normal execution, `PTRACE_TRACEME` succeeds and returns `0`; when launched inside `gdb`, `ltrace`, or `strace`, the debugger is already attached, so the kernel fails the call with `-1` (`EPERM`) and `maze5` prints `"nahnah..."` and exits. If inputs clear both the length check and the `ptrace` gate, `foo(user, pass)` decides whether `system("/bin/sh")` spawns a shell.

---

## Code Analysis

Main logic:

```c
int main(void) {
  char user[9];
  char pass[9];

  printf(" Username: ");
  scanf("%8s", user);

  printf("      Key: ");
  scanf("%8s", pass);

  if (strlen(user)==8 && strlen(pass)==8) {
    if (ptrace(PTRACE_TRACEME,0,0,0) == 0) {
      if (foo(user, pass)) {
        puts("Yeh, here's your shell");
        system("/bin/sh");
      } else {
        puts("Nah, wrong.");
      }
    } else {
      puts("nahnah..."); // anti-debug
    }
  } else {
    puts("Wrong length you!");
  }
}
```

Static analysis bypasses the `ptrace` gate cleanly, showing the full logic inside `foo(user, pass)`.

---

## The `foo()` function

Reverse engineering gives us:

```c
int foo(char* user, char* pass){
  char p[9] = {0x70, 0x72, 0x69, 0x6e, 0x74, 0x6c, 0x6f, 0x6c}; 
  // ASCII: "printlol"

  for(int i = 0; i < 8; i++){
    p[i] -= user[i] + 2*i - 0x41;
  }

  do {
    i--;
    if(i == 0) return 1; // success if all matched
  } while(pass[i] == p[i]);

  return 0; // fail
}
```

Key idea (byte-wise transform & subtle loop quirk):
Instead of hashing or encrypting with a secret key, `foo()` subtracts a linear offset from each byte of `"printlol"` on the stack and checks the result backward against `pass`:

```text
  p[0..7] = "printlol"
     │
     ▼  for i = 0..7:  p[i] -= (user[i] + 2*i - 0x41)
  transformed p[0..7]
     │
     ▼  do { i--; if (i == 0) return 1; } while (pass[i] == p[i]);
```

Notice two neat properties right in the C code:
1. **Underdetermined system:** Any 8-byte non-whitespace `user` maps to a valid `pass` (as long as the resulting `p` bytes contain no NUL or whitespace that would break `scanf("%8s", pass)` and `strlen(pass) == 8`). Choosing `user[i]` so that the subtracted term equals `0` is simply the cleanest way to keep `p` unchanged as `"printlol"`.
2. **Off-by-one loop exit at `i == 0`:** Because `i` starts at `8` after the `for` loop, the `do-while` checks `pass[7]` down to `pass[1]`. When `i--` reaches `0`, `if (i == 0) return 1;` fires *before* the `while (pass[i] == p[i])` test—meaning `user[0]` and `pass[0]` aren't even compared as long as both strings have length 8!
We still choose `user[i]` cleanly across all 8 indices so `p[i]` stays unchanged after subtraction.

That means:

```
user[i] + 2*i - 0x41 == 0
→ user[i] == 0x41 - 2*i
```

---

## Constructing Inputs

Let’s calculate `user`:

```
i=0 → 0x41 = 'A'
i=1 → 0x3F = '?'
i=2 → 0x3D = '='
i=3 → 0x3B = ';'
i=4 → 0x39 = '9'
i=5 → 0x37 = '7'
i=6 → 0x35 = '5'
i=7 → 0x33 = '3'
```

So `user = "A?=;9753"` (all 8 bytes sit in printable ASCII `0x33`–`0x41`, with no spaces, tabs, newlines, or NUL bytes that would split `scanf("%8s")`)

And `pass = "printlol"`

---

## Solution

Run the binary:

```bash
/maze/maze5
 Username: A?=;9753
      Key: printlol
```

Result:

```
Yeh, here's your shell
$ id
$ cat /etc/maze_pass/maze5
```

Flag obtained:

```
epheghuoli
```

---

## Why this works

* The key idea is **keeping `p[i]` unchanged** inside `foo()`, avoiding whitespace/NUL issues in `scanf("%8s")` and `strlen() == 8`.
* Choosing `user[i] = 0x41 - 2*i` cancels out the subtraction across every index (and `do-while` doesn't even enforce index `0`).
* So the comparison loop passes when we supply `user = "A?=;9753"` and `pass = "printlol"`, triggering `system("/bin/sh")` under `maze5`'s SUID privileges.

---

## Companion tools & debugging notes

* **`strings /maze/maze5` and `nm -D /maze/maze5`**: Static inspection completely ignores the `ptrace(PTRACE_TRACEME)` check and immediately surfaces the diagnostic strings (`"nahnah..."`, `"Wrong length you!"`, `"Yeh, here's your shell"`, `"/bin/sh"`) alongside the imported `ptrace` and `system` symbols.
* **Bypassing `PTRACE_TRACEME` during `gdb` analysis**: When stepping through a non-SUID local copy in `gdb`, you can either break right after the `ptrace@plt` call and force the return register (`set $eax = 0`), or use an `LD_PRELOAD` wrapper returning `0` from `ptrace()`. (Note that the dynamic linker `ld.so` ignores `LD_PRELOAD` on SUID binaries as a security boundary, and tracing an SUID binary drops elevated privileges anyway.)
* **Verifying the math in Python**: You can confirm all 8 output characters stay printable and non-whitespace before running the binary:

  ```bash
  python -c 'print("".join(chr(0x41 - 2*i) for i in range(8)))'
  ```

---

## Why this bug class disappears on modern Linux

1. **Client-side / embedded secrets fail Kerckhoffs's principle:** Hardcoding `"printlol"` and reversible arithmetic inside a distributed binary gives zero confidentiality—`objdump -d -M intel` or a decompiler recovers the exact check in minutes. Real credential verification must live behind an isolated privilege boundary (such as a daemon or server using salted password hashing like Argon2id), never inside client-readable `.rodata`/stack literals.
2. **`PTRACE_TRACEME` is weak anti-tampering:** Self-tracing only trips naive dynamic debuggers; it does nothing against static disassembly, patching the conditional jump, or mocking `$eax`. On modern Linux, SUID binaries already run non-dumpable (`PR_SET_DUMPABLE = 0`), and `kernel.yama.ptrace_scope` restricts unprivileged process attachment globally.
3. **Hardening privileged execution and input parsing:** Calling `system("/bin/sh")` from an SUID binary relies on `/bin/sh -c` and ambient environment variables (`PATH`, `IFS`) unless scrubbed; modern privileged tools avoid `system()` and SUID entirely in favor of least-privilege services or scoped capabilities, use bounded `fgets()` instead of `scanf("%8s")` (which leaves unread trailing input in `stdin`), and compile with **stack canaries, NX, PIE + ASLR, and Full RELRO**.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
