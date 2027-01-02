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
readingTime: 8
---

For years, multi-threaded race-condition PoCs against web APIs were notoriously flaky. Over HTTP/1.1, separate TCP handshakes, TLS negotiations, and OS scheduler jitter easily scatter 20 concurrent requests across 10–40 milliseconds—missing a 2-millisecond database check-then-act window almost every time. PortSwigger's **HTTP/2 single-packet technique** changes the network physics completely: by staging 20 incomplete streams on one multiplexed socket and flushing their final 1-byte frames inside a single TCP segment, arrival jitter collapses from milliseconds down to microseconds.

![Suisei AI](/assets/images/markdown/suii.gif)

---

## Inside the HTTP/2 Single-Packet Attack

In a naive coupon redemption or wallet debit endpoint, the time-of-check to time-of-use (TOCTOU) gap sits between two separate queries: `SELECT balance_cents FROM wallets` and `UPDATE wallets SET balance_cents = ...`. Over HTTP/1.1, even when a client spawns 20 threads on a barrier, kernel sockets deliver packets out of sync due to TCP slow-start, congestion control, and TLS record framing.

HTTP/2 multiplexing eliminates per-request connection variance by running all 20 logical streams inside **one TLS/TCP stream**:

```text
  HTTP/1.1 (20 sockets):  [req1]---jitter---[req2]------[req3]  (10–40 ms spread)

  HTTP/2 Single-Packet (1 socket):
    Step 1: Send HEADERS + partial DATA (END_STREAM=0) for Streams 1, 3, 5 ... 39
            ──> Server parses all 20 requests and holds them waiting for final byte
    Step 2: Wait for server TCP ACK / ping RTT stabilization
    Step 3: Flush 20 x 1-byte DATA frames (END_STREAM=1) in ONE TCP segment
            ──> Kernel recv() delivers all 20 completions together (<100 µs spread!)
```

Because the reverse proxy or ASGI/HTTP2 server waits for `END_STREAM=1` before dispatching a request handler to the worker pool, pre-staging the headers and JSON body removes both network latency and HTTP parsing time from the race window. When that single final TCP segment arrives, all 20 worker coroutines or threads wake up and hit PostgreSQL practically simultaneously.

Several lower-level transport knobs govern how tight that burst actually is in practice:

- **TCP Nagle's algorithm (`TCP_NODELAY`) and `PING` warmup:** Without `TCP_NODELAY` enabled on the client socket, the OS kernel may buffer small writes for up to 40–200 ms waiting for ACKs. Flushing all 20 final 1-byte `DATA` frames in a single `sendall()` buffer—immediately after an HTTP/2 `PING` frame warms the congestion window (`cwnd`)—forces the kernel to pack them into one Ethernet MTU (~1,460 bytes) segment.
- **Reverse-proxy request buffering:** When Nginx sits in front of an upstream (`proxy_request_buffering on`), it already buffers the full request body before opening an upstream connection; single-packet staging still synchronizes when Nginx finishes receiving all 20 streams simultaneously and fires upstream requests in the same `epoll` tick.
- **HTTP/2 `SETTINGS_MAX_CONCURRENT_STREAMS`:** Most edge proxies default to 100 or 128 concurrent streams per connection, which easily accommodates a 20- to 50-stream race probe on one socket. If an API gateway lowers that limit below 10, split probes or tune staging thresholds accordingly.

---

## Why `READ COMMITTED` and In-Memory Locks Fail

Two misconceptions routinely leave "protected" endpoints vulnerable during single-packet audits:

1. **Process-local mutexes (`threading.Lock` / `asyncio.Lock`):** These only serialize requests inside a single Python or Node process. Behind Gunicorn with 4 workers or a Kubernetes `Deployment` with 6 replicas, concurrent streams in one TCP connection still get fanned out by the ingress proxy across multiple backend pods.
2. **PostgreSQL's default `READ COMMITTED` isolation:** Under `READ COMMITTED`, two transactions running `SELECT balance_cents FROM wallets WHERE user_id = $1` at the same microsecond **both** read `$100` before either commits. If the code then checks `if balance >= 100:` in Python and runs `UPDATE wallets SET balance_cents = 0`, both transactions succeed! Even `REPEATABLE READ` only aborts the second writer with a `40001` serialization error *if* both touch the same row via `UPDATE`; a read-only `SELECT` followed by an `INSERT` into an audit table (without locking the parent row) can still suffer write skew unless you use `SERIALIZABLE` with bounded retry loops or explicit row locking (`SELECT ... FOR UPDATE`).

When choosing between `SELECT ... FOR UPDATE` and a single-statement compare-and-swap `UPDATE ... WHERE balance_cents >= $1`, prefer the atomic `UPDATE` whenever the entire check fits in SQL predicates: it avoids holding a row lock across extra application-tier round trips and cuts lock-wait contention under legitimate traffic spikes. Reserve `SELECT ... FOR UPDATE` (or `SKIP LOCKED` for job queues) for multi-table invariants where you genuinely must inspect child rows before deciding which records to mutate, and always inspect `pg_stat_activity` / `pg_locks` in load tests so hot rows don't create cascading connection-pool exhaustion.

---

## Sub-Millisecond Staging Audits with Python

Before shipping wallet, promo-code, or invite endpoints, run an automated HTTP/2 burst test in staging. Using `httpx` with `http2=True` and `max_connections=1` forces all coroutines onto one multiplexed socket—and for sub-millisecond SQL windows, swapping the transport for raw `h2` frame gating reproduces the exact last-byte single-packet flush. You can also capture the loopback or staging interface with `tshark -Y "http2.flags.end_stream == 1"` to verify that all `END_STREAM` frames actually land within the same millisecond window rather than getting split across multiple round trips by TLS record buffering.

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
                headers={
                    "Authorization": f"Bearer {token}",
                    "Idempotency-Key": f"audit-{code}-{i}",
                },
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

Note why the audit above uses distinct `Idempotency-Key` values (`audit-{code}-{i}`): you want to verify that the underlying **business invariant** (a one-time coupon can only be redeemed once) holds even when an attacker varies or omits idempotency headers, and then separately test duplicate-key replay handling.

---

## Atomic Compare-and-Swap SQL + Transactional Idempotency Keys

Push atomicity down to the database using **compare-and-swap (CAS) `UPDATE` predicates** paired with **unique-constrained idempotency keys** stored inside the exact same ACID transaction. Avoid relying on external Redis `SET NX PX` locks for financial or quota mutations: if a backend worker pauses on garbage collection longer than the Redis TTL, two workers can hold the lock simultaneously and corrupt state.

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

In the handler, insert `(user_id, idempotency_key)` first inside `db.transaction()`. PostgreSQL acquires a row-level index lock on the primary key tuple until the transaction commits or rolls back, serializing concurrent identical requests cleanly without explicit table locks:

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
            "UPDATE wallets SET balance_cents = balance_cents - %s, version = version + 1 "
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

One important edge case: if `UPDATE wallets` returns `None` and raises `HTTPException(409)`, the outer `db.transaction()` rolls back—including the `idempotency_keys` placeholder row—allowing the user to retry cleanly after topping up their balance. Notice that if you instead commit deterministic `409` failure payloads to `idempotency_keys`, clients retrying a failed key get the cached error without re-executing debit logic. Also schedule a periodic cleanup job (`DELETE FROM idempotency_keys WHERE created_at < now() - interval '24 hours'`) so the table stays compact.

---

## Observability & Production Hardening

- **Eliminate check-then-act queries:** Replace `SELECT` + `if` + `UPDATE` sequences with single atomic SQL statements (`WHERE balance_cents >= $1`, `WHERE redeemed = false`) or unique partial indexes (`CREATE UNIQUE INDEX ... ON redemptions (user_id, coupon_id)`).
- **Bind idempotency keys to actor and payload hash:** Always scope keys to `(user_id, idempotency_key)` and compare `sha256(canonical_request_body)` so reusing a key with mutated parameters returns `422 Unprocessable Entity`.
- **Keep mutations in one ACID transaction:** Never split lock acquisition (Redis) from state persistence (SQL) when a single PostgreSQL transaction gives deterministic locking.
- **Monitor burst `409` / `422` ratios:** In API gateway and PostgreSQL telemetry, alert on sudden clusters of `409 Conflict` or `422` responses per `user_id` within a 1-second window—single-packet probes leave unmistakable sub-second spike signatures even when every exploit attempt fails closed. Correlating those spikes with `pg_stat_statements` lock-wait latency helps distinguish legitimate retry storms after a mobile network drop from deliberate multi-stream concurrency probes.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/ringo.gif)
