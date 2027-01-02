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

Run `cargo check` on a broken C-style port to Rust and the compiler feels stubborn at first—rejecting missing semicolons, moving strings out from under `println!`, and refusing to turn a raw pointer into a slice. Yet every error `rustc` emits corresponds to a memory invariant that C would happily compile into undefined behavior and only reveal later under AddressSanitizer or an exploit chain. The **picoCTF 2025 — Rust Fixme 1 → 3** trilogy walks through three compact Cargo crates that climb straight up that ladder: expression semantics (`Fixme 1`), ownership and exclusive borrows (`Fixme 2`), and raw-pointer FFI soundness (`Fixme 3`).

![Suisei Intro](/assets/images/bandit/suipad.gif)

---

## Using `rustc` Diagnostics as a Static Analyzer

Each challenge unpacks into a standard Cargo crate (`Cargo.toml`, `src/main.rs`, and a small `xor_cryptor` dependency decrypting an embedded byte slice). Rather than poking lines at random, use `cargo check` and `rustc --explain` to inspect the exact compiler invariant being violated:

```bash
tar -xzf rust_fixme1.tar.gz && cd fixme1
cargo check --message-format=short

# Read full compiler rationale and minimal reproducers offline
rustc --explain E0382 | head -n 25
rustc --explain E0133 | head -n 25
```

Every stage isolates a distinct layer of the Rust memory and type model:

| Stage | Compiler Error | Underlying Systems Rule | Typical Root Cause |
|---|---|---|---|
| **Fixme 1** | Syntax / `E0308` | Statements vs. tail expressions, `Display` vs. `Debug` | Stray `;`, `ret` instead of `return`, `{}` on non-`Display` types |
| **Fixme 2** | `E0382` / `E0596` | Single owner per buffer; exclusive `&mut` borrow | Moving a `String` into a helper then reading it afterward |
| **Fixme 3** | `E0133` | Raw pointer dereference requires `unsafe` | Calling `slice::from_raw_parts` outside a verified `unsafe` block |

---

## Expressions, Moves & Exclusive Borrows (Parts 1 & 2)

**Fixme 1** highlights two habits that trip up engineers switching from C or Python. First, Rust is expression-oriented: a trailing expression without a semicolon returns its value from the block, whereas adding `;` turns it into a statement evaluating to `()` (unit), triggering `E0308` (`expected String, found ()`). Second, `println!("{}")` requires `std::fmt::Display`, which byte slices (`&[u8]`) and `Vec<u8>` intentionally do *not* implement because raw bytes aren't guaranteed to be valid UTF-8. Use `Debug` (`{:?}` or `{:02x?}`) for raw bytes, or explicitly validate UTF-8 first.

**Fixme 2** moves into heap ownership. On the stack, a `Vec<u8>` or `String` is a three-word header `(ptr, len, capacity)` pointing to a heap buffer. Passing `raw` by value copies those three words into the callee and invalidates the caller's binding so `Drop` frees the heap allocation **exactly once** (eliminating double-free at compile time). Trying to read `raw` afterward triggers `E0382` (*borrow of moved value*).

```text
Move (Ownership Transfer)               Exclusive Borrow (&mut [u8])
-------------------------               ----------------------------
caller owns `raw` (ptr, len, cap)       caller owns `raw` (ptr, len, cap)
   |                                       |
   +--> decode(raw)  [ownership moved]     +--> xor_in_place(&mut raw)
   |     (heap freed when callee exits)    |       (mutates buffer in place)
   x  println!(raw) -> E0382!              v
                                        caller still owns `raw` -> valid!
```

Instead of `.clone()`-ing sensitive buffers just to placate the compiler, pass an exclusive mutable slice (`&mut [u8]`):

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

Borrowing `&mut [u8]` works identically for heap `Vec<u8>` buffers and stack arrays `[u8; 32]`, avoids duplicating key material or plaintext in RAM, and returns `Result` so malformed bytes fail cleanly instead of panicking inside `.unwrap()`.

Understanding *why* Rust allows either many shared `&T` readers or one exclusive `&mut T` writer—never both at the same time—also explains `E0502` (*cannot borrow as mutable because it is also borrowed as immutable*). If a function holds an immutable slice `&raw[..]` pointing into a `Vec<u8>` while another reference calls `raw.push(b)`, the vector may reallocate its heap buffer and free the old memory, turning that slice into a dangling pointer. Under Non-Lexical Lifetimes (NLL), the compiler tracks the *last actual use* of each borrow rather than its lexical scope block, rejecting overlapping lifetimes statically so iterator invalidation never compiles.

---

## Containing `unsafe` at FFI Boundaries (Part 3)

**Fixme 3** introduces `std::slice::from_raw_parts`, which constructs a borrowed Rust slice from a raw `*const u8` and `usize` length, raising `E0133`. Wrapping the entire `main()` function in `unsafe { ... }` makes the error disappear—and completely defeats the point of Rust by disabling borrow- and pointer-safety audits across unrelated code.

Notice an essential Rust rule: *creating* raw pointers (`as *const u8`) is safe, because an unused address cannot corrupt memory. *Dereferencing* a raw pointer or turning it into a reference (`&[u8]`) is `unsafe` because `slice::from_raw_parts(ptr, len)` carries strict preconditions:

1. `ptr` must be non-null and properly aligned for `T` (`u8` has alignment 1, whereas `*const u32` requires 4-byte alignment—even when `len == 0`!).
2. `len * size_of::<T>()` cannot exceed `isize::MAX`, or LLVM pointer-offset assumptions break.
3. The entire `[ptr, ptr + len)` span must point to initialized bytes inside a single live allocation that stays immutable for lifetime `'a`.

Validate every machine-checkable precondition in safe Rust first, isolate `unsafe` to the single call, and mark the wrapper itself `unsafe fn` whenever caller-side allocation validity cannot be verified at runtime:

```rust
#![deny(unsafe_op_in_unsafe_fn)]
use std::slice;

/// Converts a C-style pointer + length pair into a borrowed Rust byte slice.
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

Enabling `#![deny(unsafe_op_in_unsafe_fn)]` (the default in Rust 2024 edition) ensures even an `unsafe fn` still requires explicit inner `unsafe { ... }` blocks with tight `// SAFETY:` comments.

---

## Automated Verification & CI Guardrails

Once your crate compiles cleanly, enforce static and dynamic checks in CI so `unsafe` sprawl, panicking `.unwrap()` calls, and vulnerable dependencies stay out of production Linux tooling:

```bash
# Require // SAFETY: comments on every unsafe block and deny panicky unwrap paths
cargo clippy --all-targets -- \
    -D warnings \
    -W clippy::undocumented_unsafe_blocks \
    -W clippy::unwrap_used

# Check dependencies against RustSec advisories and test unsafe code under Miri
cargo audit
cargo +nightly miri test
```

Running `cargo +nightly miri test` executes your unit tests inside Rust's mid-level IR interpreter, catching Stacked/Tree Borrows aliasing violations, uninitialized reads, and out-of-bounds pointer arithmetic that normal `cargo test` silently misses. And for pure-Rust crates that never touch C FFI, place `#![forbid(unsafe_code)]` at the top of `src/lib.rs` so no pull request can quietly reintroduce raw pointers.

---

## Key Takeaways

- **Read compiler codes as memory invariants:** `E0382` and `E0596` almost always point to missing `&T` or `&mut [u8]` borrows rather than a need to `.clone()`.
- **Minimize and document `unsafe`:** Check null, alignment, and `isize::MAX` bounds before entering `unsafe`, and never hide an unverified raw pointer behind a safe `fn`.
- **Audit unsafe paths dynamically:** Pair `clippy::undocumented_unsafe_blocks` with `cargo miri test` whenever you wrap raw pointers or custom allocators.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/behemoth/sui.gif)
