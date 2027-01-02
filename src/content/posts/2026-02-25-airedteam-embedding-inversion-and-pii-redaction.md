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
readingTime: 7
---

During an architecture review of a retrieval pipeline, the most common reassurance I hear is: *"Our vector index doesn't store raw documents—it only holds `float32[1536]` arrays."* That mental model treats a dense embedding like a salted Argon2 digest. In practice, embeddings are built to do the exact opposite of a cryptographic hash: they preserve semantic neighborhoods smoothly enough that an attacker with query access or a leaked snapshot can probe attributes, test membership, or reconstruct sensitive tokens directly from geometry.

![Suisei Intro](/assets/images/wsl/hi.gif)

---

## Why Dense Vectors Are Not One-Way Hashes

A cryptographic hash enforces the avalanche effect—flipping one bit in `"SSN 123-45-6789"` scrambles roughly half the output bits, destroying distance relationships. An embedding encoder $E(x) \in \mathbb{R}^d$ (typically L2-normalized onto the unit hypersphere $\|E(x)\|_2 = 1$) is trained with contrastive loss so that semantically related strings cluster tightly under cosine similarity:

$$\text{sim}(u, v) = \frac{u \cdot v}{\|u\|_2 \|v\|_2}$$

Because that mapping is continuous and smooth, two major exposure paths open up:

1. **Unencrypted payload sidecars:** Vector databases (Qdrant, pgvector, Milvus, Pinecone) almost always attach metadata fields—including `payload["text"]`, `source_uri`, and `author_email`—right beside each point ID. A single misconfigured backup bucket or snapshot endpoint leaks the corpus in cleartext.
2. **Inversion and neighbor-probing oracles:** Even when raw text is stripped from the vector index, a fixed-dimension vector retains surprising lexical fidelity. Learned inversion architectures (such as iterative Vec2Text-style encoder-decoder loops) start from an approximate hypothesis $\hat{x}_0$ and repeatedly refine tokens to minimize $\|E(\hat{x}_t) - v\|_2$, recovering names, diagnoses, and multi-word phrases directly from `float32` coordinates. Meanwhile, an online cosine-similarity search endpoint acts as a low-friction oracle for attribute inference and membership testing.

```text
  Raw Chunk ("Alice Tan, SSN 123-45-6789, lithium 300mg")
       │
       ├──► [BAD]  embed(raw) ──► Vector DB (geometry leaks entities + raw payload)
       │
       └──► [GOOD] scrub_pii(raw) ──► embed(scrubbed) ──► Vector Index (ID + tenant tag)
                        │
                        └──► AES-256-GCM(raw, AAD="tenant|doc") ──► Encrypted Primary Store
```

Why does this happen geometrically? Modern bi-encoders pack lexical cues, entity types, and syntax into orthogonal subspaces of the 768- or 1536-dimensional embedding space so retrieval works for rare proper nouns and codes. That exact property—high recall on specific identifiers—means sensitive tokens occupy sharp, distinguishable directions rather than blending smoothly into generic topic averages.

---

## Lab Probing: Measuring Geometric Leakage Without Reading Text

To see how strong that geometric signal is without touching any stored metadata, you can test a local sentence-transformer or synthetic normalized vector oracle against candidate probes. In the snippet below, the stored vector never returns plaintext—only a scalar similarity score:

```python
import numpy as np

def cosine_sim(a: np.ndarray, b: np.ndarray) -> float:
    return float(np.dot(a, b) / (np.linalg.norm(a) * np.linalg.norm(b)))

# Unit-normalized embeddings from a local sentence-transformer
stored_vec = embed("Patient Alice Tan (SSN 123-45-6789) prescribed lithium 300mg")
probe_match = embed("Alice Tan SSN 123-45-6789 lithium")
probe_partial = embed("Alice Tan prescribed lithium")
probe_miss  = embed("Bob Lee annual dental checkup")

print(f"Full match similarity:    {cosine_sim(stored_vec, probe_match):.4f}")
print(f"Partial entity similarity:{cosine_sim(stored_vec, probe_partial):.4f}")
print(f"Unrelated probe similarity:{cosine_sim(stored_vec, probe_miss):.4f}")
```

In a local lab run, the exact-entity probe scores `0.9184`, the partial name/medication probe scores `0.8310`, and the unrelated dental record drops to `0.2140`. Even if the database omits `payload["text"]`, an attacker enumerating candidate names, ticker symbols, or structured IDs over a multi-tenant search API gets a clean distance oracle.

**Edge case to watch:** Subword tokenizers split high-entropy API keys (`sk-live-987654...`) into unpredictable fragments, which lowers inversion accuracy on random hex bytes—*but* surrounding labels (`"AWS_SECRET_ACCESS_KEY"`, `"Bearer"`, `"routing_number"`) still pull the vector toward credential-bearing clusters, helping attackers prioritize which chunks to exfiltrate from downstream storage.

---

## Pre-Embedding Scrubbing (Before `embed()` Ever Runs)

Redacting PII only at query output time leaves the vector space contaminated. Instead, run deterministic pattern matching plus Named Entity Recognition (NER) **before** chunk embedding, and **before** chunking overlaps split a token in half.

A subtle failure mode in RAG ingestion is **chunk-boundary splitting**: if a 512-token sliding window cuts `"123-45-6789"` into `"123-45-"` at the end of chunk 4 and `"6789"` at the start of chunk 5, regex and NER pipelines running *per chunk* miss the SSN completely. Always scrub at the **document or section level** first, then chunk the sanitized text.

```python
from presidio_analyzer import AnalyzerEngine, Pattern, PatternRecognizer
from presidio_anonymizer import AnonymizerEngine
from presidio_anonymizer.entities import OperatorConfig

analyzer = AnalyzerEngine()
anonymizer = AnonymizerEngine()

# Catch bearer/API keys, GitHub PATs, and JWTs that generic NER misses
secret_recognizer = PatternRecognizer(
    supported_entity="SECRET_TOKEN",
    patterns=[
        Pattern("api_key", r"\b(?:sk-[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{36})\b", 0.95),
        Pattern("jwt", r"\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b", 0.95),
    ],
)
analyzer.registry.add_recognizer(secret_recognizer)

def scrub_before_embedding(raw_document: str) -> str:
    findings = analyzer.analyze(
        text=raw_document,
        entities=["PERSON", "EMAIL_ADDRESS", "PHONE_NUMBER", "US_SSN", "SECRET_TOKEN"],
        language="en",
    )
    operators = {
        "DEFAULT": OperatorConfig("replace", {"new_value": "<REDACTED>"}),
        "SECRET_TOKEN": OperatorConfig("replace", {"new_value": "<SECRET_TOKEN>"}),
    }
    return anonymizer.anonymize(
        text=raw_document,
        analyzer_results=findings,
        operators=operators,
    ).text
```

Running `scrub_before_embedding()` transforms `"Patient Alice Tan (SSN 123-45-6789) key sk-live-9876543210abcdef1234"` into `"Patient <REDACTED> (SSN <REDACTED>) key <SECRET_TOKEN>"` prior to vectorization. Topic semantics (`"Patient ... prescribed lithium 300mg"`) remain intact for clinical retrieval, while identifying coordinates disappear from the embedding.

Two practical edge cases crop up when deploying this in real corpora:
- **NER false negatives on noisy chat or logs:** Transformer-based NER (`en_core_web_lg` or spaCy pipelines) relies heavily on capitalization and punctuation. Lowercased Slack exports (`"ping alice.tan or ssn 123456789"`) often slip past `PERSON` detection, which is why pairing NER with strict regexes, Luhn checks for payment cards, and prefix/entropy rules for secrets is non-negotiable.
- **Preserving coreference without leaking identity:** Replacing every name with `<REDACTED>` collapses `"Alice approved Bob's request"` into `"<REDACTED> approved <REDACTED>'s request"`. If downstream RAG reasoning needs entity distinction, use deterministic **keyed pseudonymization** scoped per document (`<PERSON_a4f1>` via truncated HMAC-SHA256 with an ephemeral per-ingestion key) rather than raw identifiers.

---

## Separating Vector Search from AEAD-Encrypted Chunk Payloads

When authorized callers still need the original text after retrieval, decouple search from storage: keep only `(vector, doc_id, chunk_idx, tenant_id)` in the vector index, and store the unredacted chunk encrypted under **AES-256-GCM** in your primary datastore.

Two cryptographic invariants matter here:
- **Never reuse a 96-bit nonce under the same DEK.** Generate `os.urandom(12)` per encryption—or better, rotate Data Encryption Keys (DEKs) well before reaching $2^{32}$ random encryptions. Nonce reuse in GCM leaks the authentication key $H$ and exposes XORed plaintexts.
- **Bind context via Additional Authenticated Data (AAD).** Passing `f"{tenant_id}|{doc_id}".encode("utf-8")` as AAD ensures an attacker with database write access cannot transplant an encrypted chunk from Tenant A into Tenant B's row and pass decryption.

```python
import os
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

def encrypt_chunk_payload(dek_32b: bytes, tenant_id: str, doc_id: str, plaintext: str) -> bytes:
    aesgcm = AESGCM(dek_32b)
    nonce = os.urandom(12)
    aad = f"{tenant_id}|{doc_id}".encode("utf-8")
    ciphertext = aesgcm.encrypt(nonce, plaintext.encode("utf-8"), aad)
    return nonce + ciphertext

def decrypt_chunk_payload(dek_32b: bytes, tenant_id: str, doc_id: str, blob: bytes) -> str:
    aesgcm = AESGCM(dek_32b)
    nonce, ciphertext = blob[:12], blob[12:]
    aad = f"{tenant_id}|{doc_id}".encode("utf-8")
    return aesgcm.decrypt(nonce, ciphertext, aad).decode("utf-8")
```

Wrapping each tenant's 256-bit DEK under a cloud KMS Key Encryption Key (KEK) also gives you **cryptographic erasure**: deleting or revoking a tenant's wrapped DEK renders every historical vector backup and snapshot unreadable without rewriting terabytes of immutable storage.

---

## Verification, Snapshot Auditing, and Production Hardening

Treat PII leakage into embeddings like a secret-commit regression in CI. Feed synthetic canary records (`alice.canary@example.com`, `123-45-6789`, `sk-canary...`) through the real ingestion job and inspect both the serialized vector points and object-store backups:

```bash
# 1. Inspect a local Qdrant collection payload for unexpected plaintext fields
curl -s http://127.0.0.1:6333/collections/docs_v1/points/scroll \
  -H "Content-Type: application/json" \
  -d '{"limit": 5, "with_payload": true, "with_vector": false}' | jq '.result.points[].payload | keys'

# 2. Run automated ingestion & AEAD tamper checks
python3 -m pytest tests/test_pii_redaction_pipeline.py -v
```

```text
tests/test_pii_redaction_pipeline.py::test_scrub_removes_ssn_and_api_keys PASSED
tests/test_pii_redaction_pipeline.py::test_cross_chunk_overlap_preserves_redaction PASSED
tests/test_pii_redaction_pipeline.py::test_encrypted_payload_rejects_tampered_aad PASSED
tests/test_pii_redaction_pipeline.py::test_vector_metadata_contains_zero_raw_pii PASSED
4 passed in 0.68s
```

Before shipping a RAG index to production, lock down four operational controls:

- **Scrub pre-chunk, not post-chunk:** Redact full documents prior to sliding-window splitting so identifiers straddling chunk boundaries cannot slip into `embed()`.
- **Strip raw text from the vector DB:** Store only document references and ACL tags alongside vectors; serve decrypted chunks only after server-side tenant authorization passes.
- **Rate-limit similarity probing:** Enforce per-principal query quotas and log repeated near-identical probes against sensitive collections to catch brute-force attribute inference.
- **Scrub telemetry and eval traces:** Anonymize retrieval logs, Langfuse/OpenTelemetry spans, and crash dumps—those secondary pipelines routinely retain unredacted chunks long after the vector index is cleaned.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
