---
title: "Enterprise RAG Security: Document ACLs, PII Scrubbing & Citation Integrity"
description: "Enforcing strict tenant permissions before vector chunks reach LLM prompts — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2026-05-28"
slug: "playbook-rag-enterprise-access-control-guide"
category: "Playbooks"
difficulty: "Intermediate"
tags: ["playbook", "ai-security", "rag-security", "local-ai"]
featured: false
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ Retrieval-Augmented Generation (RAG) turns static corporate document stores into conversational assistants—and accidentally turns every permission flaw into an instant cross-tenant data leak. This playbook covers the three pillars of enterprise RAG defense: **pre-filtered document ACLs**, **deterministic PII scrubbing**, and **server-verified citation integrity**.

![Suisei Intro](/assets/images/advice/book.gif)

---

## Architecture & Retrieval Threat Model

In a typical RAG pipeline, ingestion workers chunk files from Confluence, SharePoint, or S3, compute embeddings, and upsert them into a vector database. At query time, the orchestrator embeds a user prompt, pulls top-$k$ similar chunks, stuffs them into a privileged system prompt, and streams the LLM response.

Because the LLM receives retrieved chunks under a single service identity, **the orchestrator acts as a confused deputy** unless authorization is enforced before prompt assembly. Threats along this pipeline include:
- **Cross-tenant retrieval leaks:** An intern queries `"Q4 executive severance"` and receives chunks from HR folders they cannot open in SharePoint.
- **Post-filter truncation:** Pulling top-10 vectors globally and filtering ACLs afterward returns zero results or leaks existence via timing/count side channels.
- **PII memorization and egress:** Raw SSNs, payroll IDs, or API keys inside indexed PDFs get echoed into third-party LLM APIs or chat transcripts.
- **Fabricated or hijacked citations:** Prompt-injected documents or model hallucinations invent `[1]` links pointing to unauthorized URLs or phishing domains.

---

## Three Failure Modes in Production RAG

1. **Stale ACL synchronization:** Document permissions change in the Identity Provider (IdP) or Google Drive, while the vector store still holds last week's `allowed_groups` array.
2. **Client-supplied tenant context:** Trusting `tenant_id` or `department` fields from frontend JSON payloads instead of deriving principals strictly from a verified JWT/session token.
3. **Unverified citation rendering:** Letting the model emit raw Markdown links `[source](https://...)` directly to the UI without validating that every cited document belongs to the user's authorized retrieval set.

Every chunk stored in the vector index needs an explicit, immutable authorization envelope:

```json
{
  "chunk_id": "doc_8841_c04",
  "doc_id": "doc_8841",
  "tenant_id": "org_acme_prod",
  "acl_principals": ["group:eng-platform", "user:alice@acme.internal"],
  "classification": "confidential",
  "source_uri": "https://wiki.acme.internal/pages/8841",
  "acl_synced_at": "2026-05-28T09:15:00Z",
  "content_sha256": "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08"
}
```

---

## Pre-Filtered ACLs, PII Scrubbing & Grounded Citations

Enforce authorization **inside the vector query** (pre-filtering), never after top-$k$ scoring, and pair it with a defense-in-depth assertion in application code:

```python
from dataclasses import dataclass

@dataclass(frozen=True)
class VerifiedCaller:
    subject: str
    tenant_id: str
    principals: frozenset[str]  # Derived solely from verified IdP/ReBAC lookup

def retrieve_authorized_chunks(vector_db, caller: VerifiedCaller, query_vec: list[float], k: int = 8):
    # Pre-filter inside the vector engine so unauthorized chunks never enter similarity ranking
    metadata_filter = {
        "$and": [
            {"tenant_id": {"$eq": caller.tenant_id}},
            {"acl_principals": {"$in": sorted(caller.principals)}},
        ]
    }
    candidates = vector_db.query(vector=query_vec, top_k=k, filter=metadata_filter)

    # Defense-in-depth check in case of index filter misconfiguration
    verified = []
    for chunk in candidates:
        meta = chunk.metadata
        if meta["tenant_id"] != caller.tenant_id:
            raise PermissionError(f"Tenant mismatch on chunk {chunk.id}")
        if not caller.principals.intersection(meta.get("acl_principals", [])):
            raise PermissionError(f"ACL violation on chunk {chunk.id}")
        verified.append(chunk)
    return verified
```

Next, scrub sensitive patterns **before embedding** (so embeddings themselves do not encode raw secrets) and **verify citations post-generation** using opaque chunk handles instead of raw URLs:

```python
import re

PII_RULES = [
    ("SSN", re.compile(r"\b\d{3}-\d{2}-\d{4}\b")),
    ("EMAIL", re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")),
    ("BEARER", re.compile(r"\b(?:sk-[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{30,})\b")),
]

def scrub_pii(text: str) -> tuple[str, int]:
    redactions = 0
    for label, pattern in PII_RULES:
        text, n = pattern.subn(f"[REDACTED_{label}]", text)
        redactions += n
    return text, redactions

def resolve_citations(model_output: str, authorized_chunks: dict[str, str]) -> tuple[str, list[str]]:
    # Model may only reference [cite:chunk_id]; server swaps in canonical source_uri
    stripped = []
    def _replace(match: re.Match) -> str:
        cid = match.group(1)
        if cid not in authorized_chunks:
            stripped.append(cid)
            return "[unverified-citation-removed]"
        return f"[source]({authorized_chunks[cid]})"

    safe_text = re.sub(r"\[cite:([a-zA-Z0-9_-]{4,64})\]", _replace, model_output)
    return safe_text, stripped
```

Notice how `resolve_citations` eliminates hallucinated links and indirect prompt-injection phishing URLs in one stroke: the LLM never generates clickable `https://` targets—only chunk IDs that the server resolves against the user's already-authorized retrieval map.

---

## Telemetry & Continuous Authorization Testing

Log every retrieval decision as structured telemetry so SOC teams can audit anomalies such as sudden spikes in `denied_count` or stripped citations:

```json
{
  "event": "rag.retrieval.completed",
  "request_id": "req_01J0X8K2M9",
  "subject": "user:bob@acme.internal",
  "tenant_id": "org_acme_prod",
  "principal_count": 6,
  "retrieved_chunk_ids": ["doc_8841_c04", "doc_8841_c07"],
  "pii_redactions_at_ingest": 2,
  "ungrounded_citations_stripped": 0
}
```

In CI/CD, maintain a **canary document** tagged with an executive-only ACL (`group:exec-board`) containing a synthetic marker phrase, and run automated regression tests asserting that standard user sessions receive zero hits when querying that exact phrase.

---

## Production Hardening Checklist

- Derive `tenant_id` and `acl_principals` strictly from verified IdP tokens or a centralized ReBAC service (OpenFGA/SpiceDB), never request parameters.
- Enforce metadata pre-filtering inside the vector index, backed by an explicit application-layer ACL re-check.
- Sync permission changes via event-driven webhooks (with a short TTL full-reconcile fallback) rather than waiting for weekly re-indexing.
- Scrub PII and credentials prior to embedding generation and again on model egress.
- Bind citations to server-resolved `chunk_id` handles and strip any unverified external URLs before rendering to users.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
