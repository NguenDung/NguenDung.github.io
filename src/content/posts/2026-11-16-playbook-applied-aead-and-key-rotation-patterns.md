---
title: "Applied Cryptography for Backend Engineers: AEAD, Envelope Encryption & KMS"
description: "Implementing versioned key rotation, AAD binding, and zero-downtime re-encryption — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2026-10-19"
slug: "playbook-applied-aead-and-key-rotation-patterns"
category: "Playbooks"
difficulty: "Intermediate"
tags: ["playbook", "crypto", "aes", "prng-hashing"]
featured: false
comments: true
readingTime: 6
---

Most production crypto incidents do not come from someone breaking 256-bit AES math. They happen when an engineer encrypts OAuth tokens with raw AES-CBC, drops a static `APP_ENC_KEY` into Kubernetes Secrets, and six months later discovers either that a database migration copied encrypted blobs across tenant rows without failing, or that nobody can rotate the key without taking the service offline.

Building durable application-layer encryption means combining **AEAD** (Authenticated Encryption with Associated Data), **envelope key hierarchies**, **unambiguous AAD context binding**, and **versioned zero-downtime key rotation**.

![Suisei Intro](/assets/images/picoctf/suisei-8.gif)

---

## Why Unauthenticated Modes and Static Keys Break in Production

Encrypting database columns (webhook secrets, API keys, PII) with AES-CBC or AES-CTR without a verified MAC leaves three sharp edges:

1. **Ciphertext malleability and padding oracles:** In CTR mode, flipping bit $i$ in ciphertext flips bit $i$ in plaintext with zero detection. In CBC mode, returning distinct error messages or response timings for invalid PKCS#7 padding vs. bad application data creates a textbook decryption oracle.
2. **Cross-row ciphertext swapping (confused deputy):** Even if you use AES-GCM, sharing a key across rows without binding row identity lets an attacker—or a broken SQL `UPDATE`—swap `tenant_a`'s encrypted token into `tenant_b`'s row and decrypt it cleanly under `tenant_b`'s session.
3. **Nonce-reuse collapse in AES-GCM:** AES-256-GCM pairs AES-CTR with GHASH universal hashing over $\text{GF}(2^{128})$. If two messages ever share the same `(key, 96-bit nonce)` pair, XORing the ciphertexts recovers the XOR of plaintexts *and* leaks the secret GHASH authentication subkey $H = E_K(0^{128})$ via polynomial root-finding—allowing an attacker to forge valid tags for arbitrary ciphertexts.

---

## Envelope Encryption: Separating KMS Trust from Row Throughput

Calling Cloud KMS (`Encrypt` / `Decrypt`) for every database row blows up tail latency and trips KMS QPS limits. Embedding one global symmetric key in app RAM minimizes RPCs but blows up blast radius and stalls rotation. **Envelope encryption** splits the workload across two key tiers:

```text
+-----------------------+       Wrap / Unwrap DEK        +------------------------+
|  Cloud KMS / Vault    | <----------------------------> |   Application Worker   |
|  (Holds KEK v1, v2)   |      (Small 32-byte RPC)       |                        |
+-----------------------+                                |  1. Gen 256-bit DEK    |
                                                         |  2. AEAD(DEK, data,AAD)|
+-----------------------+                                |  3. Zeroize DEK in RAM |
|  Postgres / Object DB | <----- Self-Describing ------- +------------------------+
|  (Stores wrapped_dek  |        JSON Envelope
|   + nonce + ct + tag) |
+-----------------------+
```

- **KEK (Key Encryption Key):** Lives inside AWS KMS, GCP Cloud KMS, or HashiCorp Vault Transit. Raw KEK bytes never leave the HSM boundary.
- **DEK (Data Encryption Key):** A fresh 256-bit symmetric key generated locally per record (or per short-lived data batch), used once to encrypt the payload with AES-256-GCM, wrapped under the active KEK, and stored beside the ciphertext.

Because every record gets its own unique 256-bit DEK, you completely sidestep the 96-bit random-nonce birthday limit (`2^32` messages per key for AES-GCM). If your design reuses a single DEK across many records instead, use **XChaCha20-Poly1305** (192-bit nonces) or deterministic counter nonces so two encryptions never collide.

---

## Canonical AAD and Versioned Envelope Implementation

A subtle AAD bug is **delimiter collision**: building AAD as `f"{tenant}|{table}|{record_id}"` lets `tenant="a|b", table="c"` match `tenant="a", table="b|c"`. Encode AAD using canonical JSON (`sort_keys=True`, compact separators) or explicit length prefixes, and store `kek_id` plus an allowlisted `alg` inside the serialized envelope:

```python
import base64
import json
import os
from dataclasses import dataclass
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

ALLOWED_ALGS = {"AES-256-GCM"}

@dataclass(frozen=True)
class KeyContext:
    tenant_id: str
    table: str
    record_id: str
    version: int = 2

    def to_aad(self) -> bytes:
        payload = {
            "v": self.version,
            "tenant": self.tenant_id,
            "table": self.table,
            "record_id": self.record_id,
        }
        return json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")

class EnvelopeCipher:
    def __init__(self, keks: dict[str, bytes], active_kek_id: str):
        self._keks = keks  # Replace with KMS Wrap/Unwrap RPCs in production
        self._active_kek_id = active_kek_id

    def encrypt_record(self, plaintext: bytes, ctx: KeyContext) -> str:
        dek = bytearray(AESGCM.generate_key(bit_length=256))
        try:
            data_nonce = os.urandom(12)
            ciphertext = AESGCM(bytes(dek)).encrypt(data_nonce, plaintext, ctx.to_aad())

            wrap_nonce = os.urandom(12)
            kek = self._keks[self._active_kek_id]
            wrapped_dek = wrap_nonce + AESGCM(kek).encrypt(
                wrap_nonce, bytes(dek), self._active_kek_id.encode("utf-8")
            )
        finally:
            for i in range(len(dek)):
                dek[i] = 0  # Best-effort wipe of raw DEK bytes from mutable buffer

        envelope = {
            "v": ctx.version,
            "alg": "AES-256-GCM",
            "kek_id": self._active_kek_id,
            "wrapped_dek": base64.b64encode(wrapped_dek).decode("ascii"),
            "nonce": base64.b64encode(data_nonce).decode("ascii"),
            "ct": base64.b64encode(ciphertext).decode("ascii"),
        }
        return json.dumps(envelope, separators=(",", ":"))

    def decrypt_record(self, raw_envelope: str, ctx: KeyContext) -> bytes:
        env = json.loads(raw_envelope)
        if env.get("alg") not in ALLOWED_ALGS:
            raise ValueError(f"Unsupported AEAD algorithm: {env.get('alg')}")

        kek_id = env["kek_id"]
        if kek_id not in self._keks:
            raise KeyError(f"Unknown or retired KEK: {kek_id}")

        wrapped = base64.b64decode(env["wrapped_dek"])
        wrap_nonce, wrapped_ct = wrapped[:12], wrapped[12:]
        dek = AESGCM(self._keks[kek_id]).decrypt(
            wrap_nonce, wrapped_ct, kek_id.encode("utf-8")
        )

        nonce = base64.b64decode(env["nonce"])
        ct = base64.b64decode(env["ct"])
        return AESGCM(dek).decrypt(nonce, ct, ctx.to_aad())
```

Notice two defensive details: `ALLOWED_ALGS` prevents envelope-level algorithm downgrade attacks if legacy code paths remain, and binding `kek_id` into the DEK-wrapping AAD guarantees an attacker cannot replay a wrapped DEK under a different KEK label. Verify cross-tenant isolation directly from the shell:

```bash
python3 -c "
import os
from envelope import EnvelopeCipher, KeyContext
keks = {'kek-v1': os.urandom(32), 'kek-v2': os.urandom(32)}
svc = EnvelopeCipher(keks, active_kek_id='kek-v2')
blob = svc.encrypt_record(b'sk_live_demo_secret', KeyContext('tenant-a', 'api_keys', '42'))
print('Same tenant:', svc.decrypt_record(blob, KeyContext('tenant-a', 'api_keys', '42')))
svc.decrypt_record(blob, KeyContext('tenant-b', 'api_keys', '42'))
"
```

When the tenant mismatches, `AESGCM.decrypt` raises `cryptography.exceptions.InvalidTag` before returning any plaintext bytes.

---

## Key Commitment, Length Leakage, and Searchable Encrypted Columns

Even clean AEAD envelopes carry three sharp design subtleties that surface once real product requirements arrive:

- **Ciphertext length is not hidden:** AEAD authenticates plaintext and AAD, yet outputs ciphertext matching the exact plaintext length. If storing variable-length API keys, passwords, or status enums where length leaks sensitive structure, pad plaintexts to fixed bucket sizes (for example, PKCS-style or JSON whitespace padding up to 64-byte multiples) before calling `encrypt`.
- **AES-GCM is not key-committing:** Standard AES-GCM guarantees integrity under a single known key, not across multiple keys ("invisible salamanders"). If an attacker can influence key selection or submit a ciphertext decrypted under multiple candidate keys, a forged `(ciphertext, tag)` pair can theoretically validate under two different keys. Where multi-key fallback or untrusted envelope metadata exists, derive a per-envelope subkey and **key commitment** via `HKDF-SHA256(ikm=dek, salt=nonce, info=b"aead-enc||commit")`, storing a truncated 128-bit or 256-bit commitment tag inside AAD or the envelope and checking it with constant-time `hmac.compare_digest` before decryption.
- **Exact-match SQL queries without deterministic encryption:** Never switch to deterministic AES-ECB or reuse static nonces just so SQL `WHERE email = ?` works. Keep the column encrypted with randomized AEAD envelope encryption, and store a separate indexed `email_blind_idx` column computed via `HMAC-SHA256(dedicated_index_key, email.strip().lower().encode())` (rotated independently from your DEK/KEK hierarchy).

---

## Zero-Downtime Key Rotation and Operational Edge Cases

Rotating keys safely follows an **expand-and-contract** rollout so old and new rows coexist without downtime:

1. **Provision `KEK v+1`:** Create the new key version in KMS. Grant application workloads `Encrypt` + `Decrypt` on `v+1`, keeping `Decrypt`-only on `v`.
2. **Flip writes first:** Deploy `active_kek_id = v+1`. Every worker reads `env["kek_id"]` on decryption, so rows encrypted under `v` and `v+1` decrypt cleanly across mixed pod rollouts.
3. **Run an idempotent backfill:** Query rows where `kek_version < target_version` in bounded batches. If rotation is routine (no DEK exposure), **rewrap only the `wrapped_dek`** via KMS without touching `ct` or `nonce`—or generate a fresh DEK and re-encrypt the payload if rotating due to key wear or suspected host compromise. Make sure the backfill updates inside an optimistic-locking transaction (`WHERE id = ? AND kek_version = ?`) so it never clobbers a concurrent user update.
4. **Watch KMS quota traps:** Under read-heavy bursts, calling KMS `Decrypt` per row can trigger `ThrottlingException`. Cache unwrapped DEKs only in process memory with strict short TTLs (e.g., 60 seconds) keyed by `(sha256(wrapped_dek), kek_id)`—never persist unwrapped DEKs to Redis or disk.
5. **Retire `KEK v` on telemetry:** Disable `kek-v1` only after metrics confirm zero `kek-v1` decryptions over a full cache/backup retention cycle, and enforce KMS IAM separation so app pods hold `kms:Decrypt` and `kms:GenerateDataKey`—never `kms:ScheduleKeyDeletion`.

Emit a metric whenever `InvalidTag` fires or a retired `kek_id` appears in traffic:

```yaml
groups:
  - name: crypto-envelope-health
    rules:
      - alert: AeadIntegrityVerificationSpike
        expr: rate(crypto_aead_invalid_tag_total[5m]) > 5
        for: 2m
        labels:
          severity: high
        annotations:
          summary: "Elevated AEAD InvalidTag failures (possible tampering or AAD drift)"
```

Return generic `400`/`500` errors externally when tag checks fail, while logging `kek_id`, `table`, and `record_id` internally for fast triage.

---

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/narnia/sui.gif)
