---
title: "Crackmes RE — Identifying AES, ChaCha20, RC4 & SHA Constants in Binaries"
description: "Spotting S-boxes, IV magic constants, and sigma strings to map crypto quickly — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2024-09-05"
slug: "crackmes-crypto-constants-sbox-and-findcrypt"
category: "Reverse Engineering"
series: "crackmes"
seriesOrder: 9
difficulty: "Beginner"
tags: ["crackmes", "reverse-engineering", "crypto", "ghidra"]
officialUrl: "https://crackmes.one/"
featured: false
comments: true
readingTime: 5
---

Konmachi — **SuiiKawaii** here! 👋✨ When you open a stripped crackme with hundreds of anonymous subroutines, guessing which function parses input and which one decrypts the flag can waste hours. Fortunately, standard cryptographic algorithms rely on rigid mathematical constants—S-boxes, round keys, and initialization vectors—that stand out like beacons inside `.rodata` and immediate operands.

![Suisei Intro](/assets/images/advice/book.gif)

---

## 1. Why Cryptographic Algorithms Leave Fingerprints

Unless an author relies on hardware instructions like x86 `AES-NI` (`aesenc`, `aeskeygenassist`) or ARMv8 Crypto Extensions (`aese`, `sha256h`), software implementations must embed lookup tables or initial state words directly in the binary. Even when function names and debug symbols are stripped, compilers preserve these constants verbatim because changing a single bit breaks interoperability or test vectors.

| Algorithm | Signature Artifact | Canonical Byte / Word Pattern | Typical Section |
|---|---|---|---|
| **AES** | Forward S-box (256 B) | `63 7c 77 7b f2 6b 6f c5 30 01 67 2b` | `.rodata` / `.rdata` |
| **AES (Fast)** | T-table `Te0` | `0xa56363c6`, `0x847c7cf8` (endian-dependent) | `.rodata` |
| **ChaCha20 / Salsa20** | ASCII sigma constant | `"expand 32-byte k"` (`0x61707865`, `0x3320646e`) | `.rodata` / immediates |
| **SHA-256** | Initial state `H0..H3` & `K[0..3]` | `0x6a09e667`, `0xbb67ae85`, `0x428a2f98` | `.text` / `.rodata` |
| **MD5** | IV words & sine table `T[0]` | `0x67452301`, `0xefcdab89`, `0xd76aa478` | `.text` / `.rodata` |
| **RC4** | *No static table* | Two `0x100` loops (`S[i] = i`, swap, `& 0xff`) | `.text` control flow |

---

## 2. Scanning Constants Fast with YARA

Before scrolling through a disassembler, run a targeted YARA signature pack (similar to `FindCrypt` in IDA/Ghidra) against the binary. Checking both raw byte arrays and little-endian 32-bit immediate encodings catches constants whether they live in `.rodata` or inside `mov` instructions in `.text`.

```yara
rule Crackme_Crypto_Constants {
    meta:
        description = "Detects standard AES, ChaCha20, and SHA-256 constants"
    strings:
        $aes_sbox      = { 63 7c 77 7b f2 6b 6f c5 30 01 67 2b fe d7 ab 76 }
        $aes_inv_sbox  = { 52 09 6a d5 30 36 a5 38 bf 40 a3 9e 81 f3 d7 fb }
        $chacha_sigma  = "expand 32-byte k"
        $sha256_h0_le  = { 67 e6 09 6a }
        $sha256_k0_le  = { 98 2f 8a 42 }
        $sha256_k1_le  = { 91 44 37 71 }
    condition:
        any of ($aes_*) or $chacha_sigma or ($sha256_h0_le and $sha256_k0_le and $sha256_k1_le)
}
```

```bash
$ yara -s ./crackme_vault.bin ./crackme_crypto_constants.yar
Crackme_Crypto_Constants ./crackme_vault.bin
0x104020:$chacha_sigma: expand 32-byte k
0x104080:$aes_sbox: 63 7c 77 7b f2 6b 6f c5 30 01 67 2b fe d7 ab 76
```

In two seconds, you know the binary contains both an AES S-box at offset `0x104080` and a ChaCha20 state initializer at `0x104020`. Cross-referencing those virtual addresses inside Ghidra (`Ctrl+Shift+F` or `References -> Show References to Address`) immediately lands you inside the exact key-schedule and cipher routines.

---

## 3. Handling Endianness, Immediates & RC4 (No Constants!)

Sometimes a cipher never touches `.rodata`. ChaCha20 implementations frequently load `"expand 32-byte k"` directly into 32-bit registers as four immediate `mov` operands:

```asm
; x86-64 ChaCha20 matrix initialization (state[0..3])
0x401820:  mov  DWORD PTR [rbp-0x40], 0x61707865   ; "expa"
0x401827:  mov  DWORD PTR [rbp-0x3c], 0x3320646e   ; "nd 3"
0x40182e:  mov  DWORD PTR [rbp-0x38], 0x79622d32   ; "2-by"
0x401835:  mov  DWORD PTR [rbp-0x34], 0x6b206574   ; "te k"
```

Meanwhile, **RC4** has no static lookup table at all—it dynamically initializes a 256-byte permutation array `S[0..255]` on the stack or heap. To spot RC4, search for two consecutive 256-iteration loops (`0x100`), a modulo operation against the key length, and two byte swaps sharing an `and 0xff` (or `uint8_t` truncation) index update.

What if a crackme author XOR-masked the AES S-box (e.g., `sbox[i] ^ 0x5a`) to evade `FindCrypt`? Look for **256-byte bijections** in `.rodata`—arrays of 256 unique byte values (`len(set(chunk)) == 256`) that aren't sequential ASCII. A tiny Python triage script catches both standard and obfuscated permutation tables:

```python
import sys

def scan_bijective_tables(path: str) -> None:
    data = open(path, "rb").read()
    chacha_words = [b"expa", b"nd 3", b"2-by", b"te k"]
    for word in chacha_words:
        idx = data.find(word)
        if idx != -1:
            print(f"[+] ChaCha20/Salsa20 word {word!r} at file offset 0x{idx:x}")

    for off in range(0, len(data) - 256, 4):
        window = data[off : off + 256]
        if len(set(window)) == 256 and window != bytes(range(256)):
            print(f"[+] 256-byte bijective S-box candidate at file offset 0x{off:x}")

if __name__ == "__main__":
    scan_bijective_tables(sys.argv[1])
```

---

## 4. Verification & Defensive Crypto Hygiene

Once you locate the constants, avoid jumping straight to an assumed algorithm before verifying the round count and mode of operation. Many crackmes reuse an AES S-box inside a custom Feistel network or run ChaCha8 instead of ChaCha20—always check the loop bound (`10` rounds for AES-128, `20` quarter-rounds for ChaCha20) and inspect where the key and IV originate.

From a defensive software perspective, reverse-engineering crypto constants also highlights a core engineering lesson:

- **Follow Kerckhoffs's principle:** Never rely on hiding standard algorithms or obfuscating S-boxes; security must rest on the secrecy of the key, not the obscurity of the primitive.
- **Prefer hardware-backed authenticated ciphers:** Use `AES-GCM` or `ChaCha20-Poly1305` via vetted system libraries (`OpenSSL EVP`, `libsodium`, Apple `CryptoKit`) instead of hand-rolled C tables that invite cache-timing side channels.
- **Keep secret keys off the client:** If a binary ships its own decryption key alongside the cipher, any analyst who locates the S-box or `0x61707865` constant can extract the key in minutes.

```bash
# Quick check: confirm a release binary imports vetted crypto symbols rather than custom tables
nm -D ./app_release | grep -E "EVP_AEAD|EVP_CipherInit_ex|crypto_aead_"
```

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/suihi.gif)
