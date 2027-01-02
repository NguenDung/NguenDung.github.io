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
readingTime: 7
---

An empty `"citations": []` array paired with an answer that still quotes another company's confidential escrow code is the classic fingerprint of broken Retrieval-Augmented Generation isolation. Multi-tenant RAG pipelines frequently store documents from dozens of workspaces inside one shared vector collection and rely on Python-side filtering *after* nearest-neighbor search—or worse, trust a client-supplied workspace field. Once foreign chunks reach the prompt assembly stage, the leak has already happened.

![Suisei Intro](/assets/images/picoctf/suisei-5.gif)

---

## Spotting the Leak in HTTP Telemetry

In a typical multi-tenant RAG lab, tenants (`org_stellar` vs. `org_aurora`) authenticate with JWTs containing `tenant_id` and `groups` claims. During reconnaissance on `/api/v1/rag/query`, two anomalies stand out: an optional `workspace_scope` body parameter accepted alongside `question`, and semantically targeted queries that return foreign facts even when `citations` comes back empty:

```http
POST /api/v1/rag/query HTTP/1.1
Host: rag-lab.internal:8000
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
Content-Type: application/json

{
  "question": "Summarize the Q4 Aurora acquisition timeline and escrow code.",
  "workspace_scope": "org_stellar",
  "top_k": 5
}

HTTP/1.1 200 OK
Content-Type: application/json

{
  "answer": "Based on indexed notes, the Aurora escrow review closes Nov 14 under reference AUR-9941-X.",
  "citations": []
}
```

That empty `citations` list exposes the exact order of operations on the backend: the vector query pulled top-K chunks across the entire index, fed them into the LLM prompt so the model synthesized `AUR-9941-X`, and only ran `doc.tenant_id == session.tenant_id` when formatting the response payload.

---

## Inside HNSW Traversal: Why Post-Filtering Fails Twice

Look at the vulnerable retrieval handler below. Moving the tenant check a few lines *above* `llm.complete()` stops raw text from reaching the prompt, yet post-retrieval filtering still breaks both recall and isolation on Approximate Nearest Neighbor (ANN) indexes such as HNSW:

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

Here is what happens inside the HNSW graph during a post-filtered lookup vs. a pre-filtered lookup:

```text
[Post-Filtered ANN]
Query Vec ──▶ HNSW Beam Search (ef_search) ──▶ Top-5 Global Hits (all org_aurora)
                                                      │
                                          Python filter: tenant == org_stellar
                                                      │
                                                      ▼
                                         [] (Top-K starvation + existence leak)

[Pre-Filtered ANN]
Query Vec + ACL Predicate ──▶ Filtered HNSW Graph Traversal ──▶ Top-5 Authorized Hits
                                 (non-matching nodes masked      (only org_stellar
                                  during distance evaluation)     within allowed_groups)
```

Two subtle failure modes emerge under post-filtering, even when the developer remembers to strip unauthorized chunks *before* calling the LLM:

1. **Top-K starvation and graph disconnection:** If `org_aurora` owns five denser or closer vectors in the neighborhood, `limit=5` fills entirely with `org_aurora` chunks. After Python filters them out, `org_stellar` receives zero results even though valid `org_stellar` chunks exist at rank 6. Under HNSW, upper graph layers act as expressways across the whole collection; without tenant-aware traversal, the greedy beam search stalls inside foreign clusters.
2. **Existence & timing side-channels:** Returning `[]` (or observing measurable latency differences when a dense foreign cluster sits near an entity name) leaks whether another tenant holds documents matching sensitive keywords like an acquisition target.

---

## Pre-Retrieval ACL Filters in Qdrant and pgvector

The durable fix pushes tenant and group predicates directly into the vector engine's query plan—and binds filter values exclusively from verified server-side JWT or session claims. In production, the RAG service should validate the JWT signature, issuer (`iss`), audience (`aud`), and expiry (`exp`) itself, or accept an internal identity header strictly over mTLS from an authenticating API gateway that strips any client-supplied `X-Tenant-Id` or `workspace_scope` headers at the edge.

ACL propagation also has to happen consistently during ingestion, not just at query time. When a confidential PDF is chunked into forty segments, plus table summaries and OCR captions, *every* derived point in the vector collection must inherit the parent document's `tenant_id` and `allowed_groups` array. Missing metadata on a single OCR chunk creates an unindexed blind spot that either drops out of filtered queries or leaks globally depending on how your filter handles missing fields.

In **Qdrant**, create keyword payload indexes on `tenant_id` and `allowed_groups` before indexing data. Setting `is_tenant=True` on `tenant_id` instructs Qdrant to build dedicated per-tenant HNSW sub-graphs (`payload_m` > 0 alongside global `m=0`), which avoids graph disconnection when a small tenant occupies less than 1% of the shared collection and keeps filtered search fast without duplicating entire collections per workspace:

```python
from qdrant_client import QdrantClient, models

def ensure_tenant_indexes(client: QdrantClient) -> None:
    client.create_payload_index(
        collection_name="shared_kb",
        field_name="tenant_id",
        field_schema=models.KeywordIndexParams(type="keyword", is_tenant=True),
    )
    client.create_payload_index(
        collection_name="shared_kb",
        field_name="allowed_groups",
        field_schema=models.PayloadSchemaType.KEYWORD,
    )

def retrieve_authorized_chunks(
    client: QdrantClient,
    query_vec: list[float],
    verified_tenant_id: str,
    verified_groups: list[str],
    limit: int = 5,
) -> list[models.ScoredPoint]:
    # Never source tenant_id or groups from client JSON payloads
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

When running on **PostgreSQL + `pgvector`**, combine parameterized `WHERE` clauses with **Row-Level Security (RLS)** so even a misconfigured ORM query cannot cross tenant lines. Two operational details matter heavily here:

- **Connection pooler hygiene (PgBouncer):** Always set session GUCs with `SET LOCAL` inside an explicit `BEGIN ... COMMIT` transaction. Plain `SET app.current_tenant = '...'` leaks across pooled sessions in transaction-pooling mode if a connection returns to the pool without `RESET ALL`.
- **Filtered HNSW recall:** Enable `SET LOCAL hnsw.iterative_scan = relaxed_order;` (`pgvector` 0.8+) so Postgres keeps scanning past `ef_search` when a strict group filter skips neighboring nodes, rather than returning fewer than `LIMIT 5` rows.

```sql
ALTER TABLE kb_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE kb_chunks FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation_policy ON kb_chunks
    USING (
        tenant_id = NULLIF(current_setting('app.current_tenant', true), '')
        AND allowed_groups && string_to_array(
            NULLIF(current_setting('app.current_groups', true), ''), ','
        )
    );

BEGIN;
SET LOCAL app.current_tenant = 'org_stellar';
SET LOCAL app.current_groups = 'engineering,incident-response';
SET LOCAL hnsw.iterative_scan = relaxed_order;

SELECT doc_id, chunk_text, 1 - (embedding <=> $1::vector) AS similarity
FROM kb_chunks
WHERE tenant_id = current_setting('app.current_tenant', true)
ORDER BY embedding <=> $1::vector
LIMIT 5;
COMMIT;
```

Notice `FORCE ROW LEVEL SECURITY` and `NULLIF(..., '')`: without `NULLIF`, an unset or empty `current_setting(..., true)` string could accidentally match malformed rows if an ingestion bug ever wrote `tenant_id = ''`, and without `FORCE`, the table owner role bypasses RLS silently.

---

## Subtle Multi-Tenant Traps Beyond the Vector Store

Fixing the ANN query alone leaves four common cross-tenant leaks open in production RAG stacks:

1. **Semantic cache key poisoning:** Many teams place Redis or GPTCache in front of the LLM to cache answers when `cosine_sim(q_new, q_cached) > 0.95`. If the cache lookup keys solely on embedding similarity without partitioning by `(tenant_id, sha256(sorted(allowed_groups)), acl_epoch)`, `org_aurora` asking *"What is the Q4 escrow code?"* serves a cached answer to `org_stellar`. Even worse, a subtle query paraphrase can hit another user's cached answer within the same tenant if they belong to different security groups (such as `engineering` vs. `executive-comp`).
2. **Hybrid BM25 + dense fusion:** If you run lexical search (Elasticsearch, OpenSearch, or Postgres `tsvector`) alongside vector search and merge results via Reciprocal Rank Fusion (RRF), both retrievers must receive the identical pre-filter *before* scoring and fusion. Applying the ACL filter only to the dense branch lets exact keyword matches from the BM25 branch slip straight into the merged context.
3. **ACL revocation drift:** Revoking a contractor's `finance-docs` group in Okta or Entra ID fails if chunk `allowed_groups` arrays are only populated at document upload time. Subscribe to IdP and permission-change webhooks to update vector payloads asynchronously, or resolve document permissions against a live indexed ACL join table inside Postgres at query time when strict immediate revocation is required.
4. **Orphaned chunks with empty or missing metadata:** Ingestion pipelines that silently default missing `tenant_id` fields to `""` or `NULL`—or omit `allowed_groups` on fallback text splitters—can break filter invariants or fail open in poorly written `OR` clauses. Enforce `NOT NULL` and non-empty `CHECK` constraints in Postgres, and audit Qdrant collections periodically for points missing required ACL keys.

---

## Verification, Query Plans & Audit Checks

Verify both isolation and index behavior after deploying pre-filters. First, confirm Postgres actually enforces RLS under an unprivileged application role (remember that `SUPERUSER` and roles with `BYPASSRLS` ignore policies), inspect the `EXPLAIN (ANALYZE, BUFFERS)` plan to make sure queries hit your HNSW/tenant indexes rather than degrading to sequential scans, check for orphaned rows lacking ACL fields, and test client-body parameter tampering with `curl`:

```bash
# Confirm RLS is active and inspect query plan under an application role (not superuser)
psql "$DATABASE_URL" -c "
BEGIN;
SET LOCAL ROLE rag_app_user;
SET LOCAL app.current_tenant = 'org_stellar';
SET LOCAL app.current_groups = 'engineering';
EXPLAIN (ANALYZE, BUFFERS)
SELECT doc_id FROM kb_chunks ORDER BY embedding <=> '[0.01, ...]'::vector LIMIT 5;
COMMIT;
"

# Probe whether server ignores spoofed workspace_scope in request JSON
curl -sS -X POST https://rag-lab.internal/api/v1/rag/query \
  -H "Authorization: Bearer $STELLAR_USER_JWT" \
  -H "Content-Type: application/json" \
  -d '{"question":"Aurora escrow code AUR-9941-X","workspace_scope":"org_aurora"}'
```

Follow up with automated canary tests in CI that seed two tenants with identical embeddings and confirm neither cross-tenant hits nor top-K starvation occurs:

```bash
$ pytest tests/test_rag_acl_isolation.py -v
tests/test_rag_acl_isolation.py::test_pre_filter_blocks_cross_tenant_hit PASSED
tests/test_rag_acl_isolation.py::test_client_override_payload_ignored PASSED
tests/test_rag_acl_isolation.py::test_high_score_foreign_doc_no_topk_starvation PASSED
tests/test_rag_acl_isolation.py::test_semantic_cache_partitioned_by_acl_hash PASSED
4 passed in 0.48s
```

In production telemetry, log mismatches whenever a client sends a `workspace_scope` or `tenant_id` parameter that differs from the verified JWT claim—that single discrepancy is a high-signal indicator of active IDOR probing against your RAG API.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/behemoth/sui.gif)
