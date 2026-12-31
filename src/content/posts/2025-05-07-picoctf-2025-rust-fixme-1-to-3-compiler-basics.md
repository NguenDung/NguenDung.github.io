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
readingTime: 5
---

Halloo, **SuiiKawaii** here! 👋✨ Today we are working through the **picoCTF 2025 Rust Fixme 1 → 3** trilogy—three short Cargo projects that refuse to build until you untangle syntax, ownership, mutability, and raw-pointer safety. Even though these are labeled beginner challenges, the exact same compiler diagnostics show up constantly when auditing Rust CLI tools and FFI wrappers on Linux.

![Suisei Intro](/assets/images/picoctf/suisei-1.gif)

---

## Challenge Context & Compiler Diagnostics

Each stage hands you a compressed Cargo workspace containing `Cargo.toml`, `src/main.rs`, and a small dependency such as `xor_cryptor` (used to decrypt an embedded byte array). Rather than reversing obfuscated assembly, your adversary here is `rustc` itself—and learning to read its error codes systematically is one of the fastest ways to build confidence in systems programming.

| Stage | Primary Blocker | Key Rust Concept | Diagnostic Focus |
|---|---|---|---|
| **Fixme 1** | Syntax & return expressions | Statements vs. expressions, `println!` traits | `E0308`, syntax hints |
| **Fixme 2** | Moved values & immutable borrows | Ownership transfer vs. `&mut String` | `E0382`, `E0596` |
| **Fixme 3** | Raw pointer dereference | Guarded `unsafe` blocks & slice bounds | `E0133` |

---

## Initial Recon with Cargo

Before touching a single line of `src/main.rs`, run `cargo check` and ask `rustc` to explain unfamiliar error codes locally. The compiler diagnostics tell you not only *what* failed, but *which line* took ownership or dropped a borrow.

```bash
# Inspect workspace layout and compile diagnostics without linking
tar -xzf rust_fixme1.tar.gz && cd fixme1
cargo check --message-format=short

# Example compiler output across stages 1 -> 3:
# error: expected `;`, found `}`                (Fixme 1: trailing statement vs ret)
# error[E0596]: cannot borrow `key` as mutable    (Fixme 2: missing `mut` binding)
# error[E0133]: dereference of raw pointer is unsafe (Fixme 3: raw ptr in safe fn)

rustc --explain E0382 | head -n 20
```

Notice how `rustc --explain` works completely offline—in an air-gapped CTF environment or hardened build container, you still have full language reference notes at your fingertips.

---

## Fixing Syntax, Ownership & Mutability (Parts 1 & 2)

In **Fixme 1**, the starter code typically trips over three fundamentals: a missing semicolon on a variable binding, returning with `ret` instead of Rust's `return` (or an implicit tail expression without a semicolon), and trying to print a string or byte slice with `{}` when the type only implements `Debug` (`{:?}`), or vice versa.

In **Fixme 2**, the decryption helper wants to mutate or consume a buffer (`borrowed_string` / `encrypted_buffer`) while the caller still attempts to print or pass it afterward. In Rust, passing `T` moves ownership unless `T` implements `Copy`. When a helper only needs to update a buffer in place, pass `&mut String` or `&mut [u8]` instead of moving the value and cloning unnecessarily:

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

Passing `&mut [u8]` avoids unnecessary heap allocations, works identically for `Vec<u8>` and stack arrays, and makes mutability explicit at the call site (`&mut raw`). Also prefer returning `Result` over bare `.unwrap()` in real tooling so malformed UTF-8 bytes surface as structured errors rather than panicking mid-pipeline.

---

## Isolating Raw Pointers & Unsafe FFI (Part 3)

**Fixme 3** introduces `unsafe`: the decryption routine reconstructs a slice from a raw pointer (`*const u8` or `*mut u8`) using `std::slice::from_raw_parts`, triggering `E0133`. Beginners often wrap the entire `main()` function in `unsafe { ... }` just to silence the compiler—which defeats Rust's safety model entirely.

Instead, keep the `unsafe` block as tiny as possible, validate every precondition in safe Rust *before* entering `unsafe`, and document the exact invariants the compiler cannot check for you:

```rust
use std::slice;

/// Converts a C-style pointer + length pair into a borrowed Rust byte slice.
/// Returns `None` if the pointer is null or the length exceeds `isize::MAX`.
fn try_slice_from_ffi<'a>(ptr: *const u8, len: usize) -> Option<&'a [u8]> {
    if ptr.is_null() || len > isize::MAX as usize {
        return None;
    }
    // SAFETY: `ptr` was verified non-null, `u8` has alignment 1, and the caller
    // guarantees `len` contiguous initialized bytes remain valid for `'a`.
    Some(unsafe { slice::from_raw_parts(ptr, len) })
}
```

In a real Linux FFI audit (for example, wrapping `libc` or an eBPF/OpenSSL C library), those three checks—non-null, `len <= isize::MAX`, and explicit lifetime/alignment reasoning—prevent out-of-bounds reads and undefined behavior when C callers pass zero-length or null buffers.

---

## Hardening Rust Security Tooling in CI

Once your binary compiles cleanly and prints the flag, lock those invariants into your build pipeline so regressions cannot sneak back in:

```bash
# Enforce strict lints, require safety comments on every unsafe block, and check CVEs
cargo clippy --all-targets -- \
    -D warnings \
    -W clippy::undocumented_unsafe_blocks \
    -W clippy::unwrap_used

# Verify zero-unsafe crates stay safe and check dependencies against RustSec
rg -n "unsafe" src/
cargo audit
```

---

## Key Takeaways

- **Read the error code first:** `E0382` (use after move) and `E0596` (immutable borrow) almost always mean your function signature should borrow `&T` or `&mut T` rather than taking ownership.
- **Keep `unsafe` surgical:** Validate pointers, lengths, and alignment in safe code before entering a minimal `unsafe` block with a `// SAFETY:` comment.
- **Let Clippy guard production crates:** Add `#![forbid(unsafe_code)]` wherever FFI isn't strictly required.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
