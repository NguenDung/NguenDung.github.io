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
readingTime: 5
---

Hello again — **SuiiKawaii** here! 👋✨ In this engineering playbook we walk through **Applied Cryptography for Backend Engineers: AEAD, Envelope Encryption & KMS**, focusing on **authenticated encryption (AEAD), envelope key hierarchies, context binding via AAD, and zero-downtime key rotation**.

![Suisei Intro](/assets/images/picoctf/suisei-8.gif)

---

## Threat Model & Why Raw Block Ciphers Fail

Backend services routinely store sensitive fields—API tokens, PII columns, webhook secrets, or OAuth refresh tokens—in databases, caches, and object stores. Encrypting those fields with raw AES-CBC or AES-CTR without authentication creates two severe failure modes:

1. **Ciphertext malleability & oracle attacks:** Without an integrity tag verified *before* decryption output is used, an attacker who can modify stored bytes can flip plaintext bits (CTR) or probe padding behavior (CBC).
2. **Confused-deputy / ciphertext-swapping:** Even with authenticated encryption, if `tenant_a`'s ciphertext can be copied into `tenant_b`'s row and successfully decrypted because both share the same key, your system lacks **domain separation**.
3. **Blast radius & rotation lock-in:** Sharing one static key across millions of rows makes key rotation expensive and forces awkward downtime if a key version must be retired.

Using **AEAD** (AES-256-GCM or ChaCha20-Poly1305) combined with **Envelope Encryption** and **Additional Authenticated Data (AAD)** solves all three problems structurally.

---

## Envelope Encryption Architecture (KEK vs. DEK)

Instead of sending every database field across the network to a Cloud KMS (which hits API rate limits and latency budgets), or embedding a single master key in app memory, split keys into two tiers:

- **Key Encryption Key (KEK):** Managed inside an HSM or Cloud KMS (AWS KMS, GCP Cloud KMS, HashiCorp Vault Transit). The plaintext KEK never leaves the KMS boundary.
- **Data Encryption Key (DEK):** A fresh 256-bit symmetric key generated per record (or per tenant/shard) used locally by the application to encrypt payloads via AEAD. The DEK is encrypted ("wrapped") by the KMS KEK and stored alongside the ciphertext.

A self-describing ciphertext envelope ensures any future worker knows exactly how to decrypt old and new rows simultaneously:

```json
{
  "v": 2,
  "alg": "AES-256-GCM",
  "kek_id": "projects/prod/locations/global/keyRings/app/cryptoKeys/pii-kek/cryptoKeyVersions/4",
  "wrapped_dek": "base64-encoded-kms-ciphertext...",
  "nonce": "base64-12-byte-csprng-nonce...",
  "aad_schema": "tenant|table|record_id|v",
  "ciphertext": "base64-aead-ciphertext-plus-16-byte-tag..."
}
```

### Nonce Discipline Warning
AES-256-GCM uses a **96-bit (12-byte) nonce** and fails catastrophically (exposing the authentication key and XOR of plaintexts) if the same `(DEK, nonce)` pair is ever reused. Generating a fresh 256-bit DEK per record—or using a 96-bit CSPRNG nonce only with strict volume limits (`< 2^32` encryptions per key, or XChaCha20-Poly1305 with 192-bit nonces)—eliminates birthday-collision risk.

---

## Concrete Reference: Versioned AEAD with AAD Binding

Below is a minimal, self-contained Python reference demonstrating **per-record DEK generation**, **KMS wrapping**, **canonical AAD construction**, and **versioned decryption** using the `cryptography` library:

```python
import base64
import json
import os
from dataclasses import dataclass
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

@dataclass(frozen=True)
class KeyContext:
    tenant_id: str
    table: str
    record_id: str
    version: int = 2

    def to_aad(self) -> bytes:
        # Canonical, unambiguous encoding prevents delimiter-collision spoofing
        payload = {
            "v": self.version,
            "tenant": self.tenant_id,
            "table": self.table,
            "record_id": self.record_id,
        }
        return json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")

class EnvelopeCipher:
    def __init__(self, keks: dict[str, bytes], active_kek_id: str):
        self._keks = keks  # In production, replace with KMS Wrap/Unwrap RPC calls
        self._active_kek_id = active_kek_id

    def encrypt_record(self, plaintext: bytes, ctx: KeyContext) -> str:
        dek = AESGCM.generate_key(bit_length=256)
        data_nonce = os.urandom(12)
        ciphertext = AESGCM(dek).encrypt(data_nonce, plaintext, ctx.to_aad())

        # Wrap the DEK with the active KEK (bind kek_id in wrap AAD too)
        wrap_nonce = os.urandom(12)
        kek = self._keks[self._active_kek_id]
        wrapped_dek = wrap_nonce + AESGCM(kek).encrypt(
            wrap_nonce, dek, self._active_kek_id.encode("utf-8")
        )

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
        kek_id = env["kek_id"]
        kek = self._keks[kek_id]  # Lookup by stored kek_id enables seamless rotation

        wrapped = base64.b64decode(env["wrapped_dek"])
        wrap_nonce, wrapped_ct = wrapped[:12], wrapped[12:]
        dek = AESGCM(kek).decrypt(wrap_nonce, wrapped_ct, kek_id.encode("utf-8"))

        nonce = base64.b64decode(env["nonce"])
        ct = base64.b64decode(env["ct"])
        return AESGCM(dek).decrypt(nonce, ct, ctx.to_aad())
```

Notice why `ctx.to_aad()` includes `tenant_id`, `table`, and `record_id`: if an attacker or a buggy SQL migration copies an encrypted blob from `tenant_a` into `tenant_b`, GCM tag verification immediately throws `cryptography.exceptions.InvalidTag` before a single byte of plaintext is returned.

```bash
$ python3 -c "
from envelope import EnvelopeCipher, KeyContext
import os
keks = {'kek-v1': os.urandom(32), 'kek-v2': os.urandom(32)}
svc = EnvelopeCipher(keks, active_kek_id='kek-v2')
blob = svc.encrypt_record(b'sk_live_demo_secret', KeyContext('tenant-a', 'api_keys', '42'))
print('Same tenant:', svc.decrypt_record(blob, KeyContext('tenant-a', 'api_keys', '42')))
svc.decrypt_record(blob, KeyContext('tenant-b', 'api_keys', '42'))
"
Same tenant: b'sk_live_demo_secret'
Traceback (most recent call last):
  ...
cryptography.exceptions.InvalidTag
```

---

## Zero-Downtime Key Rotation & Re-Encryption Workflow

Rotating keys in production follows a strict **expand-and-contract** sequence so readers never lose access to historical rows:

1. **Provision (`KEK v+1`):** Create a new KEK version in KMS and grant your service's IAM identity `Decrypt` + `Encrypt` on `v+1`, while retaining `Decrypt` on `v`.
2. **Dual-read, single-write:** Update `active_kek_id` to `v+1`. Because every envelope stores its `kek_id`, all application nodes decrypt `v` and `v+1` seamlessly with zero coordination.
3. **Background re-wrapping:** Run an idempotent backfill job querying `WHERE kek_version < target_version` in batches. Note that with envelope encryption, if only the KEK rotated (not a compromised DEK), you only need to **rewrap the DEK**—or re-encrypt the payload with a fresh DEK if rotating for cryptographic wear-out.
4. **Retire old KEK:** Once telemetry confirms `0` decryptions using `kek-v1` over a full retention window, disable `kek-v1` in KMS before scheduling permanent destruction.

---

## Telemetry & Production Audit Checklist

```yaml
# Example Prometheus alert rule for unexpected legacy key usage or tamper spikes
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

- **Pin algorithm & key version:** Never trust an unvalidated `alg` field from the envelope to downgrade to unauthenticated modes; validate `env["alg"] == "AES-256-GCM"` against an explicit allowlist.
- **Avoid leaking timing or error detail:** Return generic `400/500` errors to external callers on `InvalidTag`; log `kek_id` and `record_id` only to internal security telemetry.
- **Enforce KMS IAM separation:** Grant application pods `kms:Decrypt` and `kms:GenerateDataKey`—never `kms:ScheduleKeyDeletion` or `kms:PutKeyPolicy`.

---

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/narnia/sui.gif)
