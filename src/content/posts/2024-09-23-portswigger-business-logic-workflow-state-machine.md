---
title: "PortSwigger — Multi-Step Workflows: Enforcing Server-Side State Machines"
description: "Tracking verified checkout/onboarding states server-side rather than trusting step URLs — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2024-11-22"
slug: "portswigger-business-logic-workflow-state-machine"
category: "Web"
series: "portswigger"
seriesOrder: 19
difficulty: "Intermediate"
tags: ["portswigger", "web", "auth-bypass", "api-security"]
officialUrl: "https://portswigger.net/web-security"
featured: false
comments: true
readingTime: 6
---

In a multi-step checkout bug, the WAF logs look completely clean: valid TLS, valid session cookie, valid CSRF token, and well-formed form parameters. Yet an order still marks itself paid without ever touching the payment processor. Business logic flaws bypass signature-based defenses because every individual HTTP request is syntactically valid—the vulnerability lives in the implicit assumption that a browser will visit `/step-1`, `/step-2`, `/step-3`, and `/confirm` in the exact order rendered by the frontend UI.

![Suisei Intro](/assets/images/picoctf/suisei-1.gif)

---

## Why Route-Level Authentication Misses Workflow Skipping

Multi-step flows show up across e-commerce checkout, MFA enrollment, password resets, and KYC onboarding. When teams build them as independent route handlers that only verify `req.session.userId`, URL routing becomes the only state machine:

```text
  Normal UI Path:
    [CART_OPEN] ──(checkout)──> [PAYMENT_PENDING] ──(webhook)──> [PAYMENT_AUTHORIZED] ──(confirm)──> [CONFIRMED]
         │                             │                                   │
         │   ❌ Attacker jumps         │                                   │ ❌ Cart mutated after auth!
         └─── directly to /confirm ────┼───────────────────────────────────┴──> Must reset to CART_OPEN
```

From a threat-modeling perspective, route paths, hidden `<input type="hidden" name="step" value="3">` fields, query parameters (`?paymentVerified=true`), and client-side cookies are **untrusted user inputs**. Even storing a coarse boolean like `session.mfa_passed = True` breaks down as soon as a user opens two tabs—one running a low-assurance flow and another confirming a sensitive operation—because the flag is scoped to the session rather than a specific transaction ID.

---

## Three Classic Multi-Step Bypass Mechanics

In PortSwigger's business-logic labs and real-world payment audits, sequence bugs almost always reduce to one of three flaws:

1. **Missing predecessor state check:** `POST /cart/order-confirmation` checks that the cart contains at least one item, assumes `POST /cart/checkout` already charged the customer, and flips the order to confirmed.
2. **Stale total / TOCTOU mutation between steps:** Payment authorization happens at step 2 for \$10 (`payment_intent = pi_123`). Before step 3 completes, the user opens a second tab, adds a \$500 item to the cart, and submits confirmation. Because step 3 never verifies `authorized_amount_cents == current_cart_total_cents`, the backend ships \$510 of goods for a \$10 charge.
3. **Unconsumed confirmation or step tokens:** A one-time approval token or `verified_reset` session flag is never invalidated on transition, allowing a client to replay the final confirmation endpoint repeatedly or reuse an earlier approval for a new action.

In a lab HTTP trace, skipping the payment step looks almost anticlimactic—the server returns `302 Found` straight from an open cart:

```http
POST /cart/order-confirmation HTTP/1.1
Host: lab-shop.internal
Cookie: session=lab_session_4410
Content-Type: application/x-www-form-urlencoded

csrf=lab_csrf_91b2&orderId=ord_7741

HTTP/1.1 302 Found
Location: /cart/order-confirmation?order-confirmed=true
```

---

## Modeling Workflows as Locked Database State Machines

The durable fix is to track every workflow instance as a **server-owned finite state machine (FSM)** inside PostgreSQL (or your primary transactional store), keyed by `order_id` or `workflow_id`. Every state transition must execute inside a row-locked transaction (`SELECT ... FOR UPDATE`) paired with an explicit transition table and an optimistic `version` column.

```python
from enum import Enum
from dataclasses import dataclass

class OrderState(str, Enum):
    CART_OPEN = "CART_OPEN"
    PAYMENT_PENDING = "PAYMENT_PENDING"
    PAYMENT_AUTHORIZED = "PAYMENT_AUTHORIZED"
    CONFIRMED = "CONFIRMED"
    CANCELLED = "CANCELLED"

ALLOWED_TRANSITIONS: dict[OrderState, set[OrderState]] = {
    OrderState.CART_OPEN: {OrderState.PAYMENT_PENDING, OrderState.CANCELLED},
    OrderState.PAYMENT_PENDING: {OrderState.PAYMENT_AUTHORIZED, OrderState.CART_OPEN, OrderState.CANCELLED},
    OrderState.PAYMENT_AUTHORIZED: {OrderState.CONFIRMED, OrderState.CART_OPEN, OrderState.CANCELLED},
    OrderState.CONFIRMED: set(),
    OrderState.CANCELLED: set(),
}

class InvalidTransitionError(Exception):
    pass

@dataclass
class OrderRecord:
    order_id: str
    user_id: str
    state: OrderState
    cart_total_cents: int
    authorized_cents: int | None
    payment_intent_id: str | None
    version: int
```

Two rules close the cross-tab TOCTOU gap completely:

1. **Reset state on upstream mutation:** Whenever `POST /cart/items` adds, removes, or changes item quantities or coupon codes, reset `state = CART_OPEN` and clear `authorized_cents = None` inside the same transaction.
2. **Re-verify amount and transition atomically on commit:** Confirming the order checks `ALLOWED_TRANSITIONS`, verifies `authorized_cents == cart_total_cents`, and bumps `version` in the `WHERE` predicate so concurrent requests cannot double-confirm.

```python
def confirm_order(db, user_id: str, order_id: str) -> OrderRecord:
    with db.transaction():
        order = db.get_order_for_update(order_id)
        if order is None or order.user_id != user_id:
            raise PermissionError("Order not found")

        if OrderState.CONFIRMED not in ALLOWED_TRANSITIONS[order.state]:
            raise InvalidTransitionError(
                f"Cannot confirm order in state {order.state.value}"
            )

        # Invariant: payment authorization must still cover the live cart total
        if (
            order.payment_intent_id is None
            or order.authorized_cents is None
            or order.authorized_cents != order.cart_total_cents
        ):
            raise InvalidTransitionError("Authorized amount does not match cart total")

        updated = db.update_order_state(
            order_id=order.order_id,
            expected_state=order.state,
            expected_version=order.version,
            new_state=OrderState.CONFIRMED,
        )
        if not updated:
            raise InvalidTransitionError("Concurrent workflow modification detected")
        return updated
```

You can also backstop application logic at the schema layer with a PostgreSQL `CHECK` constraint (e.g., `CHECK (state <> 'CONFIRMED' OR authorized_cents = cart_total_cents)`) so even a future buggy route cannot commit an unpaid confirmed order.

## Handling Asynchronous Webhooks and Payment Races

Real checkout systems rarely transition synchronously in one browser tab. Typically, `/cart/checkout` moves an order from `CART_OPEN` to `PAYMENT_PENDING` and creates a payment intent, after which two independent actors race to advance the order:

1. **The payment provider webhook (`POST /webhooks/psp`):** Delivers the authoritative signed `payment_intent.succeeded` event over a back-channel HTTP request.
2. **The customer's browser redirect (`GET /cart/return`):** Lands back on the storefront milliseconds before—or after—the webhook arrives.

If the browser return handler unconditionally promotes `PAYMENT_PENDING -> CONFIRMED` without waiting for the signed webhook (or querying the payment provider's server-to-server API), an attacker can visit `/cart/return?orderId=ord_7741` immediately after starting checkout and confirm an unpaid order. Conversely, if the webhook arrives *first* and transitions the order to `PAYMENT_AUTHORIZED`, the customer's return handler must treat `PAYMENT_AUTHORIZED -> CONFIRMED` as idempotent rather than throwing a spurious error when the page refreshes. Making every transition guard check `(expected_state, expected_version)` and verifying HMAC-SHA256 webhook signatures before entering `PAYMENT_AUTHORIZED` keeps both paths deterministic regardless of arrival order.

What about abandoned checkouts? Orders stuck in `PAYMENT_PENDING` for longer than the payment intent TTL (for example, 15 minutes) should expire cleanly via a background sweeper (`PAYMENT_PENDING -> CANCELLED` or back to `CART_OPEN`) so stale inventory locks and half-authorized totals do not linger across sessions.

---

## Probing Out-of-Order Steps and Emitting High-Signal Telemetry

During staging verification, test both automated negative transitions in `pytest` and live HTTP step-skipping via `curl` against a fresh order ID:

```bash
# Probe whether /cart/order-confirmation accepts an order still in CART_OPEN
curl -i -s -X POST "https://lab-shop.internal/cart/order-confirmation" \
  -H "Cookie: session=lab_session_4410" \
  -H "Content-Type: application/json" \
  -d '{"order_id":"ord_7741"}' \
  | grep -iE "^(HTTP/|location:|content-type:)"
```

In your test suite, assert HTTP `409 Conflict` and verify the database row remained untouched:

```python
def test_cannot_skip_payment_step(client, db, user_session):
    order = db.create_order(
        user_id=user_session.user_id,
        state=OrderState.CART_OPEN,
        cart_total_cents=5000,
    )

    resp = client.post(
        "/cart/order-confirmation",
        json={"order_id": order.order_id},
        cookies={"session": user_session.cookie},
    )

    assert resp.status_code == 409
    assert db.get_order(order.order_id).state == OrderState.CART_OPEN
```

From a detection standpoint, business-logic probing produces extraordinarily clean signals compared to noisy scanner traffic. Emit a structured security event whenever `InvalidTransitionError` fires—capturing `user_id`, `order_id`, `current_state`, `attempted_state`, `cart_total_cents`, and `authorized_cents`. Normal UI users rarely transition directly from `CART_OPEN` to `CONFIRMED`, so even two or three illegal jumps from one account or IP within a short window warrant an alert or step-up challenge.

You can also validate SQL-level invariants directly in staging with `psql` by attempting a manual update that bypasses `PAYMENT_AUTHORIZED`, confirming the schema `CHECK` constraint rejects any out-of-band bug before an application deploy ever reaches production. Equally important, keep workflow transition logs immutable and correlated via a shared `request_id` across API gateway, checkout service, and webhook worker logs so incident responders can reconstruct the exact timeline of any tampering attempt.

---

## Production Checklist

- **Key state by transaction ID, not session booleans:** Bind workflow progression to a server-stored `order_id` or `workflow_id`, never hidden form fields, query parameters, or broad `session.verified` flags.
- **Enforce an explicit transition table:** Centralize `ALLOWED_TRANSITIONS[current_state]` in a domain service instead of duplicating ad-hoc `if` checks across controllers.
- **Invalidate prior approvals on cart/payload edits:** Any mutation to cart items, shipping tier, or discount codes must revert `PAYMENT_AUTHORIZED` back to `CART_OPEN`.
- **Add database-level invariants:** Pair `SELECT ... FOR UPDATE` and optimistic `version` checks with a SQL `CHECK` constraint guaranteeing terminal states cannot be reached without matching payment authorization.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/krypton/sui.gif)
