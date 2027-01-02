---
title: "PortSwigger — Single-Packet Race Conditions & Idempotency Key Architecture"
description: "Designing atomic compare-and-swap updates and idempotency keys for HTTP/2 — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2024-12-03"
slug: "portswigger-race-conditions-single-packet-audit"
category: "Web"
series: "portswigger"
seriesOrder: 20
difficulty: "Advanced"
tags: ["portswigger", "web", "race-condition", "http"]
officialUrl: "https://portswigger.net/web-security"
featured: false
comments: true
readingTime: 5
---

Halloo — **SuiiKawaii** dessu! ✨ Today we are examining **Single-Packet Race Conditions & Idempotency Key Architecture**. Traditional multi-threaded race tests over HTTP/1.1 often fail in real networks because TCP jitter spreads arrivals across milliseconds; PortSwigger's single-packet HTTP/2 technique collapses that arrival window down to microseconds.

![Suisei AI](/assets/images/markdown/suii.gif)

---

## Why HTTP/2 Single-Packet Bursts Expose Tiny Race Windows

In a naive check-then-act endpoint—such as redeeming a one-time promo code or transferring funds—the vulnerable window between `SELECT redeemed FROM coupons` and `UPDATE coupons SET redeemed = true` might last only 1–3 milliseconds. Over separate HTTP/1.1 connections, packet loss, TLS handshakes, and OS scheduling scatter requests so only one wins cleanly.

HTTP/2 multiplexing changes the physics of concurrency testing:

1. **Pre-stage incomplete streams:** Open a single TLS/HTTP/2 connection and transmit the `HEADERS` frame plus all but the final byte of the `DATA` frame (without the `END_STREAM` flag) for 20 parallel requests.
2. **Wait for TCP ACK / server readiness:** All 20 streams are now parsed and sitting in the server's HTTP/2 stream buffer.
3. **Flush final frames together:** Send all 20 1-byte `DATA` frames with `END_STREAM=1` inside **one single TCP segment**. Because the kernel delivers the segment to the application in one read, worker threads wake up and hit the database practically simultaneously.

---

## Reproducible Concurrency Auditing in Staging

During authorized security testing, you can model synchronized HTTP/2 bursts cleanly in Python using `asyncio` and `httpx` (or raw `h2` frame gating when testing sub-millisecond DB windows) against a local staging instance:

```python
import asyncio
import httpx

async def audit_coupon_concurrency(base_url: str, token: str, code: str, n: int = 20):
    limits = httpx.Limits(max_connections=1, max_keepalive_connections=1)
    async with httpx.AsyncClient(http2=True, limits=limits, timeout=10.0) as client:
        # Warm TLS + HTTP/2 connection so streams multiplex over one socket
        await client.get(f"{base_url}/health")

        async def attempt(i: int):
            resp = await client.post(
                f"{base_url}/api/coupons/redeem",
                headers={"Authorization": f"Bearer {token}"},
                json={"code": code},
            )
            return i, resp.status_code

        results = await asyncio.gather(*(attempt(i) for i in range(n)))
        counts = {}
        for _, status in results:
            counts[status] = counts.get(status, 0) + 1
        print("Concurrency status distribution:", counts)

asyncio.run(audit_coupon_concurrency("https://staging.example.internal", "demo_jwt", "WELCOME20"))
```

```text
# Before atomic fix (TOCTOU read-modify-write):
Concurrency status distribution: {200: 4, 409: 16}

# After atomic CAS + unique constraint:
Concurrency status distribution: {200: 1, 409: 19}
```

Whenever `200` appears more than once for a single-use action, you have a classic time-of-check to time-of-use (TOCTOU) race.

---

## Fixing Races with Atomic Compare-and-Swap & Idempotency Keys

Application-level mutexes in Python or Node memory only protect a single worker process—they fail immediately under horizontal scaling or multi-worker deployments. Push atomicity down to the database using **compare-and-swap (CAS) predicates** and **unique-constrained idempotency keys**.

First, design the schema so the database enforces single execution structurally:

```sql
-- Atomic wallet/coupon ledger with idempotency tracking
CREATE TABLE idempotency_keys (
    user_id         TEXT NOT NULL,
    idempotency_key TEXT NOT NULL,
    request_hash    BYTEA NOT NULL,
    status_code     INTEGER,
    response_body   JSONB,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, idempotency_key)
);

-- Compare-and-swap debit: never read balance first in Python!
UPDATE wallets
SET balance_cents = balance_cents - $1,
    version = version + 1
WHERE user_id = $2
  AND balance_cents >= $1
RETURNING balance_cents;
```

Next, wrap state-changing handlers with an idempotency gate that inserts the key inside the **same database transaction** as the business mutation. If a client retries due to a timeout, they receive the original cached result; if two concurrent requests arrive in the same microsecond, PostgreSQL's primary key lock serializes them deterministically:

```python
import hashlib
import json
from fastapi import HTTPException

def execute_idempotent_debit(db, user_id: str, idem_key: str, amount_cents: int):
    if amount_cents <= 0:
        raise HTTPException(status_code=400, detail="Amount must be positive")

    payload_digest = hashlib.sha256(
        json.dumps({"amount_cents": amount_cents}, sort_keys=True).encode()
    ).digest()

    with db.transaction():
        inserted = db.execute(
            """
            INSERT INTO idempotency_keys (user_id, idempotency_key, request_hash)
            VALUES (%s, %s, %s)
            ON CONFLICT (user_id, idempotency_key) DO NOTHING
            RETURNING idempotency_key
            """,
            (user_id, idem_key, payload_digest),
        ).fetchone()

        if inserted is None:
            existing = db.execute(
                "SELECT request_hash, status_code, response_body "
                "FROM idempotency_keys WHERE user_id = %s AND idempotency_key = %s",
                (user_id, idem_key),
            ).fetchone()
            if bytes(existing.request_hash) != payload_digest:
                raise HTTPException(status_code=422, detail="Idempotency key reused with different payload")
            if existing.status_code is None:
                raise HTTPException(status_code=409, detail="Request currently in flight")
            return existing.status_code, existing.response_body

        # Atomic CAS debit inside the same transaction
        row = db.execute(
            "UPDATE wallets SET balance_cents = balance_cents - %s "
            "WHERE user_id = %s AND balance_cents >= %s RETURNING balance_cents",
            (amount_cents, user_id, amount_cents),
        ).fetchone()

        if row is None:
            raise HTTPException(status_code=409, detail="Insufficient balance")

        body = {"remaining_balance_cents": row.balance_cents}
        db.execute(
            "UPDATE idempotency_keys SET status_code = 200, response_body = %s "
            "WHERE user_id = %s AND idempotency_key = %s",
            (json.dumps(body), user_id, idem_key),
        )
        return 200, body
```

Notice what happens if `UPDATE wallets` fails with insufficient balance: the entire transaction rolls back—including the `idempotency_keys` row—or you can persist deterministic `409` failure outcomes intentionally depending on your API contract.

---

## Architecture Checklist

- **Eliminate check-then-act:** Replace `SELECT` + `if` + `UPDATE` sequences with single atomic SQL statements (`WHERE balance_cents >= $1`, `WHERE redeemed = false`).
- **Bind idempotency keys to actor + payload hash:** Scope keys to `(user_id, idempotency_key)` and verify `sha256(request_body)` so mismatched retries fail with `422`.
- **Keep mutations in one ACID transaction:** Never mix Redis lock TTLs with unguarded SQL updates when a single Postgres transaction gives strict serializability.
- **Test with HTTP/2 bursts in CI:** Run synchronized 20-stream tests against coupon, withdrawal, and invite endpoints before shipping.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/ringo.gif)
