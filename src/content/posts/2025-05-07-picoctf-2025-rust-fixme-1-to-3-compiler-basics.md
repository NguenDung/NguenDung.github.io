---
title: "picoCTF 2025 — Rust Fixme 1 → 3: Ownership, Borrowing & Safe FFI"
description: "Fixing Rust borrow-checker errors and minimizing unsafe blocks in security tooling — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-06-08"
slug: "picoctf-2025-rust-fixme-1-to-3-compiler-basics"
category: "Linux"
series: "picoctf"
seriesOrder: 49
difficulty: "Beginner"
tags: ["picoctf", "linux", "elf-internals", "ctf"]
officialUrl: "https://play.picoctf.org/"
featured: false
comments: true
readingTime: 6
---

In C or C++, use-after-free bugs, dangling pointers, and accidental buffer aliasing compile quietly and only detonate later under AddressSanitizer or in production. In Rust, the compiler refuses to emit a binary until you prove those invariants up front. The **picoCTF 2025 — Rust Fixme 1 → 3** trilogy packages that exact confrontation into three tiny Cargo workspaces, stepping from basic expression syntax (`Fixme 1`) through ownership and mutability (`Fixme 2`) right up to raw-pointer FFI boundaries (`Fixme 3`).

![Suisei Intro](/assets/images/bandit/suipad.gif)

---

## Reading `rustc` Like a Systems Debugger

Each challenge archive unpacks into a standard Cargo project containing `Cargo.toml`, `src/main.rs`, and a small XOR decryption dependency (`xor_cryptor`) acting on a byte array. Rather than guessing edits blindly, treat `cargo check` and `rustc --explain` as static-analysis tools:

```bash
tar -xzf rust_fixme1.tar.gz && cd fixme1
cargo check --message-format=short

# Inspect detailed compiler rationale offline for any error code
rustc --explain E0382 | head -n 25
```

Every diagnostic maps to a concrete memory or type invariant:

| Stage | Compiler Error | Underlying Systems Rule | Typical Root Cause |
|---|---|---|---|
| **Fixme 1** | Syntax / `E0308` | Statements vs. tail expressions, `Display` vs. `Debug` | Missing `;`, `ret` instead of `return`, `{}` on non-`Display` types |
| **Fixme 2** | `E0382` / `E0596` | Single owner per value; exclusive `&mut` borrow | Moving a `String` into a helper then reading it afterward |
| **Fixme 3** | `E0133` | Raw pointer dereference requires `unsafe` | Calling `slice::from_raw_parts` outside a verified `unsafe` block |

---

## Expressions, Ownership & Mutable Borrowing (Parts 1 & 2)

**Fixme 1** is mostly muscle memory if you switch between Python, C, and Rust. Rust separates statements (terminated with `;`, evaluating to unit `()`) from expressions: putting a semicolon on a function's final line silently changes its return type to `()`, triggering `E0308`. Meanwhile, `println!("{}")` requires `std::fmt::Display`, whereas byte slices (`&[u8]`) or `Vec<u8>` only implement `std::fmt::Debug` (`{:?}`).

**Fixme 2** hits the borrow checker's core invariant—**aliasing XOR mutability**:

```text
Move (Ownership Transfer)               Exclusive Borrow (&mut [u8])
-------------------------               ----------------------------
caller owns `raw`                       caller owns `raw`
   |                                       |
   +--> decode(raw)  [caller loses `raw`]  +--> xor_in_place(&mut raw)
   |                                       |       (mutates buffer in place)
   x  println!(raw) -> E0382!              v
                                        caller still owns `raw` -> valid!
```

When a helper function takes `buf: Vec<u8>` or `s: String` by value, ownership moves into the callee and the buffer is dropped when the callee returns. Instead of cloning heap allocations just to satisfy the compiler, accept a mutable slice `&mut [u8]` or `&mut String`:

```rust
use std::string::FromUtf8Error;

/// Decrypts an XOR-obfuscated byte buffer in place without transferring ownership.
fn xor_decrypt_in_place(buf: &mut [u8], key: &[u8]) -> Result<(), &'static str> {
    if key.is_empty() {
        return Err("decryption key must not be empty");
    }
    for (idx, byte) in buf.iter_mut().enumerate() {
        *byte ^= key[idx % key.len()];
    }
    Ok(())
}

fn decode_flag(mut raw: Vec<u8>, key: &[u8]) -> Result<String, FromUtf8Error> {
    xor_decrypt_in_place(&mut raw, key).expect("non-empty key verified by caller");
    String::from_utf8(raw)
}
```

Borrowing `&mut [u8]` has two practical advantages in security tooling: it avoids duplicating sensitive plaintext or key material across heap allocations, and it works identically whether the caller owns a `Vec<u8>` or a fixed stack array `[u8; 32]`. Returning `Result` rather than calling `.unwrap()` everywhere ensures malformed UTF-8 bytes fail cleanly instead of panicking.

---

## Containing `unsafe` at FFI Boundaries (Part 3)

**Fixme 3** introduces `std::slice::from_raw_parts`, which constructs a borrowed Rust slice from a raw pointer `*const u8` and a length `usize`, raising `E0133`. The worst way to fix `E0133` is wrapping an entire function body in `unsafe { ... }`—that suppresses compiler checks on unrelated safe code and makes future audits painful.

Think carefully about what `slice::from_raw_parts(ptr, len)` assumes even when `ptr` looks non-null:

1. `ptr` must be non-null and properly aligned for `T` (`u8` has alignment 1, whereas `*const u32` must be 4-byte aligned—even for `len == 0`!).
2. `len * size_of::<T>()` must not exceed `isize::MAX`, or pointer arithmetic causes undefined behavior.
3. The entire `[ptr, ptr + len)` range must point to initialized memory within a single allocation that remains immutable for the returned lifetime `'a`.

Validate every machine-checkable precondition in safe Rust first, isolate the `unsafe` expression to a single line, and record the remaining human-verified contract in a `// SAFETY:` comment:

```rust
use std::slice;

/// Converts a C-style pointer + length pair into a borrowed Rust byte slice.
/// Returns `None` if the pointer is null or `len` exceeds `isize::MAX`.
///
/// # Safety
/// If `ptr` is non-null, the caller must guarantee `len` contiguous initialized
/// bytes starting at `ptr` remain valid and immutable for `'a`.
unsafe fn slice_from_ffi<'a>(ptr: *const u8, len: usize) -> Option<&'a [u8]> {
    if ptr.is_null() || len > isize::MAX as usize {
        return None;
    }
    // SAFETY: `ptr` was checked non-null, `u8` has alignment 1, `len <= isize::MAX`,
    // and the caller guarantees `len` initialized immutable bytes for `'a`.
    Some(unsafe { slice::from_raw_parts(ptr, len) })
}
```

Notice why marking `slice_from_ffi` itself `unsafe fn` matters in production FFI wrappers: checking `ptr.is_null()` cannot prove that `ptr` isn't dangling or pointing past the end of a C `malloc` buffer. Exposing a safe wrapper over an arbitrary raw pointer would be unsound, so the safe/unsafe boundary stays honest.

---

## Automated Verification & CI Guardrails

Once your crate compiles cleanly, wire automated checks into CI so `unsafe` sprawl, panicking `.unwrap()` calls, and vulnerable crates cannot slip into production Linux binaries:

```bash
# Require // SAFETY: comments on every unsafe block and deny warnings
cargo clippy --all-targets -- \
    -D warnings \
    -W clippy::undocumented_unsafe_blocks \
    -W clippy::unwrap_used

# Audit dependencies against RustSec advisories and check for undefined behavior under Miri
cargo audit
cargo +nightly miri test
```

For pure-Rust crates that need zero FFI, add `#![forbid(unsafe_code)]` at the top of `src/lib.rs` or `src/main.rs` so no dependency refactor or pull request can quietly reintroduce raw-pointer blocks.

---

## Key Takeaways

- **Treat borrow-checker errors as design feedback:** `E0382` and `E0596` almost always signal that a function should borrow `&T` or `&mut [u8]` instead of taking ownership.
- **Keep `unsafe` blocks tiny and honest:** Check null/alignment/`isize::MAX` bounds before entering `unsafe`, and mark wrappers `unsafe fn` whenever raw pointer validity cannot be verified at runtime.
- **Verify unsafe code dynamically:** Pair `clippy::undocumented_unsafe_blocks` with `cargo miri test` whenever you wrap C pointers or manual memory layouts.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/behemoth/sui.gif)
