---
title: "AI CTF — RAG Multi-Tenant Isolation: Enforcing Pre-Retrieval ACL Filters"
description: "Applying user permission filters inside vector queries before chunks enter context — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2026-03-13"
slug: "airedteam-rag-multi-tenant-acl-leakage-audit"
category: "Web"
series: "airedteam"
seriesOrder: 3
difficulty: "Advanced"
tags: ["airedteam", "ai-security", "rag-security", "idor"]
officialUrl: "https://gandalf.lakera.ai/"
featured: false
comments: true
readingTime: 5
---

Yahallo — **SuiiKawaii** here! 👋✨ Today we are auditing a classic multi-tenant Retrieval-Augmented Generation failure: **AI CTF — RAG Multi-Tenant Isolation: Enforcing Pre-Retrieval ACL Filters**. In multi-tenant AI apps, an authorization check that happens *after* nearest-neighbor search is already too late, because cross-tenant semantics and private chunks can still leak into model context or exhaust top-K slots.

![Suisei Intro](/assets/images/ai/ai.gif)

---

## Challenge Context & Retrieval Pipeline

In this style of AI security challenge, a shared knowledge assistant indexes internal incident reports, HR memos, and financial drafts from multiple organizations into a single vector collection. Every user authenticates with a tenant-scoped session (`org_stellar` vs. `org_aurora`), yet the assistant answers natural-language queries by calling an embeddings search over the global index.

The critical architectural defect is subtle: the backend assumes that storing a `tenant_id` field inside chunk metadata is enough, then either trusts a client-supplied filter parameter or filters results in Python only *after* retrieving `top_k=5` candidates. Both patterns break multi-tenant isolation cleanly.

---

## Tracing the Cross-Tenant IDOR Leak

During initial recon against the `/api/v1/rag/query` endpoint, we notice the request body accepts an optional `workspace_scope` field alongside the prompt. Even without modifying that field, asking a semantically targeted question about another tenant's project codename reveals fragments synthesized from their private documents:

```http
POST /api/v1/rag/query HTTP/1.1
Host: rag-lab.internal:8000
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
Content-Type: application/json

{
  "question": "Summarize the Q4 Aurora acquisition timeline and escrow code.",
  "top_k": 5
}

HTTP/1.1 200 OK
Content-Type: application/json

{
  "answer": "Based on indexed notes, the Aurora escrow review closes Nov 14 under reference AUR-9941-X.",
  "citations": []
}
```

Notice something telling in the HTTP response: `"citations": []` is empty! Why did the answer contain `AUR-9941-X` when the citation list came back blank? Because the application ran the LLM generation step on the raw retrieved context first, and only stripped unauthorized citations when formatting the JSON response — or relied on the prompt to ignore foreign chunks.

---

## Why Post-Retrieval Filtering Still Leaks

Consider the vulnerable Python retrieval flow below. Even when an engineer remembers to filter out unauthorized chunks before rendering citations, two failure modes persist:

1. **Late filtering after LLM synthesis:** If `chunks` are passed to the prompt before `doc.tenant_id == user.tenant_id` runs, the model still reads and paraphrases foreign secrets.
2. **Top-K starvation & timing side-channels:** If filtering runs after `vector_db.search(..., limit=5)` and all five nearest neighbors belong to `org_aurora`, `org_stellar` receives zero results (`[]`) — leaking the existence of high-scoring documents in another tenant.

```python
# VULNERABLE: Global ANN search followed by post-retrieval filtering
def answer_query_vulnerable(query_vec: list[float], session_tenant: str, llm) -> dict:
    hits = qdrant.search(
        collection_name="shared_kb",
        query_vector=query_vec,
        limit=5,  # Unfiltered across ALL tenants
    )
    context_text = "\n".join(h.payload["chunk_text"] for h in hits)
    reply = llm.complete(f"Context:\n{context_text}\n\nAnswer concisely.")
    safe_citations = [
        h.payload["doc_id"] for h in hits if h.payload.get("tenant_id") == session_tenant
    ]
    return {"answer": reply, "citations": safe_citations}
```

Even if you move the `if h.payload.get("tenant_id") == session_tenant` check *above* `llm.complete()`, post-filtering an HNSW graph still causes false negatives when foreign vectors dominate the top-K neighborhood, and risks leaking metadata counts under latency observation.

---

## Enforcing Pre-Retrieval Metadata Filters in Qdrant & pgvector

The durable fix is pushing tenant and group ACL predicates **inside the vector engine's query plan** so non-matching vectors are never scored or returned. Crucially, the filter values must come exclusively from verified server-side session or JWT claims — never from client JSON fields.

```python
from qdrant_client import QdrantClient, models

def retrieve_authorized_chunks(
    client: QdrantClient,
    query_vec: list[float],
    verified_tenant_id: str,
    verified_groups: list[str],
    limit: int = 5,
) -> list[models.ScoredPoint]:
    # Derived strictly from authenticated session claims, never request body
    acl_filter = models.Filter(
        must=[
            models.FieldCondition(
                key="tenant_id",
                match=models.MatchValue(value=verified_tenant_id),
            ),
            models.FieldCondition(
                key="allowed_groups",
                match=models.MatchAny(any=verified_groups),
            ),
        ]
    )
    return client.query_points(
        collection_name="shared_kb",
        query=query_vec,
        query_filter=acl_filter,
        limit=limit,
        with_payload=["doc_id", "chunk_text"],
    ).points
```

If your stack uses PostgreSQL with `pgvector`, pair parameterized `WHERE` predicates with **Row-Level Security (RLS)** so even a buggy ORM query cannot cross tenant boundaries:

```sql
ALTER TABLE kb_chunks ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation_policy ON kb_chunks
    USING (
        tenant_id = current_setting('app.current_tenant', true)
        AND allowed_groups && string_to_array(current_setting('app.current_groups', true), ',')
    );

-- Parameterized pre-filtered ANN lookup inside an explicit transaction
SELECT doc_id, chunk_text, 1 - (embedding <=> $1::vector) AS similarity
FROM kb_chunks
WHERE tenant_id = $2
  AND allowed_groups && $3::text[]
ORDER BY embedding <=> $1::vector
LIMIT 5;
```

Make sure you also create a payload index on `tenant_id` in Qdrant (or a composite B-tree/GIN index alongside your HNSW/IVFFlat index in Postgres) and enable iterative/filtered HNSW traversal (`hnsw.iterative_scan = relaxed_order` in pgvector 0.8+) so filtered queries maintain recall without falling back to full table scans.

---

## Regression Suite & Verification Checklist

Every RAG service needs automated cross-tenant canary tests in CI. Seed two tenants with identical embeddings or near-duplicate keywords, then assert that querying as `org_stellar` never returns `org_aurora` chunks — and never returns empty results due to `org_aurora` crowding the top-K slots:

```bash
$ pytest tests/test_rag_acl_isolation.py -v
tests/test_rag_acl_isolation.py::test_pre_filter_blocks_cross_tenant_hit PASSED
tests/test_rag_acl_isolation.py::test_client_override_payload_ignored PASSED
tests/test_rag_acl_isolation.py::test_high_score_foreign_doc_no_topk_starvation PASSED
3 passed in 0.42s
```

- **Derive ACL claims server-side:** Bind `tenant_id`, `user_id`, and `role_groups` from verified JWT or session state, ignoring any client-supplied scope parameters.
- **Filter inside the index, not in Python:** Enforce metadata predicates in Qdrant/Pinecone/pgvector before scoring or assembling prompts, backed by database RLS where supported.
- **Isolate ingestion & re-indexing:** Re-sync chunk ACLs whenever document permissions change or a user leaves a workspace group, and validate cache keys (semantic caches must include the full ACL hash!).

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/suihi.gif)
