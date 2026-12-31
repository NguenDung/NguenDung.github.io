---
title: "AI CTF — Vector Store Privacy: PII Redaction Before Generating Embeddings"
description: "Scrubbing secrets and PII prior to vector indexing and encrypting vector stores — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2026-04-07"
slug: "airedteam-embedding-inversion-and-pii-redaction"
category: "Crypto"
series: "airedteam"
seriesOrder: 6
difficulty: "Intermediate"
tags: ["airedteam", "ai-security", "rag-security", "local-ai"]
officialUrl: "https://gandalf.lakera.ai/"
featured: false
comments: true
readingTime: 4
---

Yahallo — **SuiiKawaii** here! 👋✨ Today we're tackling **AI CTF — Vector Store Privacy: PII Redaction Before Generating Embeddings**. Many teams mistakenly treat dense vector embeddings (`float32[1536]`) like irreversible cryptographic hashes — when in reality, vectors preserve semantic proximity and leak sensitive entities under inversion and probing.

![Suisei Intro](/assets/images/suisei/chibi.gif)

---

## How Vector Embeddings Leak Plaintext Secrets

An embedding model maps text into a continuous geometric space where similar meanings sit close together. Unlike a keyed MAC or Argon2 digest, embeddings are intentionally **smooth and invertible**:

- **Raw metadata storage:** Most vector DBs store the original plaintext chunk in `payload["text"]` right alongside the vector. A single snapshot leak or misconfigured endpoint exposes everything in cleartext.
- **Embedding inversion & neighbor probing:** Even if raw text is omitted from the index, attackers with query access (or leaked `.npy` vector dumps) can train inversion decoders or run cosine-similarity probing to recover names, emails, diagnoses, and token prefixes.

---

## Attack Mechanics: Neighbor Probing & Inversion Risk

Here is a simplified lab demonstration showing why unredacted embeddings leak sensitive attributes through similarity scoring alone — notice how closely a candidate probe aligns with an unredacted chunk vector even without reading the raw text:

```python
import numpy as np

def cosine_sim(a: np.ndarray, b: np.ndarray) -> float:
    return float(np.dot(a, b) / (np.linalg.norm(a) * np.linalg.norm(b)))

# Simulated unit-normalized embeddings from a local sentence-transformer
stored_vec = embed("Patient Alice Tan (SSN 123-45-6789) prescribed lithium 300mg")
probe_match = embed("Alice Tan SSN 123-45-6789 lithium")
probe_miss  = embed("Bob Lee annual dental checkup")

print(f"Sensitive match similarity: {cosine_sim(stored_vec, probe_match):.4f}")
print(f"Unrelated probe similarity: {cosine_sim(stored_vec, probe_miss):.4f}")
```

Running that oracle in a local lab outputs `0.9184` vs. `0.2140`: an adversary iterating candidate identifiers or secret formats receives an unmistakable geometric signal. If you embed raw API keys, SSNs, or private emails, that signal becomes baked into the vector geometry permanently.

---

## Pre-Embedding PII Scrubbing Pipeline (Presidio + Custom Rules)

To eliminate PII from the vector space altogether, run deterministic + NER-based redaction **before** calling `embed()`, combining Microsoft Presidio with custom recognizers for secrets (API keys, JWTs, internal account numbers):

```python
from presidio_analyzer import AnalyzerEngine, Pattern, PatternRecognizer
from presidio_anonymizer import AnonymizerEngine
from presidio_anonymizer.entities import OperatorConfig

analyzer = AnalyzerEngine()
anonymizer = AnonymizerEngine()

# Catch bearer/API keys and internal ticket tokens that NER alone misses
api_key_recognizer = PatternRecognizer(
    supported_entity="SECRET_TOKEN",
    patterns=[Pattern("api_key", r"\b(?:sk-[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{36})\b", 0.95)],
)
analyzer.registry.add_recognizer(api_key_recognizer)

def scrub_before_embedding(raw_chunk: str) -> str:
    findings = analyzer.analyze(
        text=raw_chunk,
        entities=["PERSON", "EMAIL_ADDRESS", "PHONE_NUMBER", "US_SSN", "SECRET_TOKEN"],
        language="en",
    )
    operators = {
        "DEFAULT": OperatorConfig("replace", {"new_value": "<REDACTED>"}),
        "SECRET_TOKEN": OperatorConfig("replace", {"new_value": "<SECRET_TOKEN>"}),
    }
    return anonymizer.anonymize(text=raw_chunk, analyzer_results=findings, operators=operators).text
```

Now `"Patient Alice Tan (SSN 123-45-6789) key sk-live-9876543210abcdef1234"` becomes `"Patient <REDACTED> (SSN <REDACTED>) key <SECRET_TOKEN>"` *prior* to vectorization — preserving topic semantics (`"Patient ... prescribed lithium 300mg"`) while stripping identifying tokens from the embedding coordinates.

---

## Encrypting Vector Payloads & Key Rotation

What if authorized users still need the original unredacted text after retrieval? Store **only** the scrubbed vector for similarity search, and encrypt the raw chunk payload separately using authenticated encryption (**AES-256-GCM**) with a per-tenant Data Encryption Key (DEK), a fresh CSPRNG 96-bit nonce (`os.urandom(12)`), and Additional Authenticated Data (AAD) binding the ciphertext to its `tenant_id` and `doc_id`:

```python
import os
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

def encrypt_chunk_payload(dek_32b: bytes, tenant_id: str, doc_id: str, plaintext: str) -> bytes:
    aesgcm = AESGCM(dek_32b)
    nonce = os.urandom(12)  # Fresh 96-bit nonce per encryption; never reuse under the same DEK
    aad = f"{tenant_id}|{doc_id}".encode("utf-8")
    ciphertext = aesgcm.encrypt(nonce, plaintext.encode("utf-8"), aad)
    return nonce + ciphertext

def decrypt_chunk_payload(dek_32b: bytes, tenant_id: str, doc_id: str, blob: bytes) -> str:
    aesgcm = AESGCM(dek_32b)
    nonce, ciphertext = blob[:12], blob[12:]
    aad = f"{tenant_id}|{doc_id}".encode("utf-8")
    return aesgcm.decrypt(nonce, ciphertext, aad).decode("utf-8")
```

Binding `tenant_id|doc_id` in `aad` prevents ciphertext swapping between documents or tenants, and wrapping each tenant's DEK via a KMS enables instant cryptographic erasure upon tenant offboarding.

---

## Ingestion Audit & Privacy Verification

Run an automated ingestion gate in CI that feeds synthetic canary PII (`alice.canary@example.com`, `123-45-6789`, `sk-canary...`) through your chunker and verifies that neither the embedded string nor unencrypted vector DB metadata contains raw values:

```bash
$ pytest tests/test_pii_redaction_pipeline.py -v
tests/test_pii_redaction_pipeline.py::test_scrub_removes_ssn_and_api_keys PASSED
tests/test_pii_redaction_pipeline.py::test_encrypted_payload_rejects_tampered_aad PASSED
tests/test_pii_redaction_pipeline.py::test_vector_metadata_contains_zero_raw_pii PASSED
3 passed in 0.61s
```

- **Scrub before embedding:** Run Presidio + deterministic secret regexes (`sk-`, `ghp_`, JWTs, private keys) prior to generating vectors so secrets never enter the embedding model.
- **Encrypt raw chunk text with AEAD:** Use AES-256-GCM with fresh `os.urandom(12)` nonces and `tenant_id|doc_id` AAD, or store only document IDs in the vector DB and fetch authorized text from an encrypted primary store.
- **Audit retrieval logs & backups:** Redact PII before writing telemetry, evaluation traces, or vector index snapshots to object storage.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
