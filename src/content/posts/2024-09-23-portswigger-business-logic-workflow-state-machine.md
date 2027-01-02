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
readingTime: 4
---

Halloo — **SuiiKawaii** here! ✨ Today we are covering **PortSwigger — Multi-Step Workflows: Enforcing Server-Side State Machines**. Business logic flaws rarely trigger a scanner alert because every single HTTP request looks syntactically valid—the bug lives in what happens when a client jumps straight to step 4 without completing step 3.

![Suisei Intro](/assets/images/picoctf/suisei-1.gif)

---

## Architecture & Threat Model

Multi-step workflows appear everywhere: e-commerce checkout, MFA enrollment, password resets, and KYC onboarding. A common engineering mistake is modeling the workflow as a sequence of independent HTTP routes where each handler checks only user authentication (`req.session.userId`) and expects the frontend UI to guide the user in order (`step1 -> step2 -> step3 -> confirm`).

From a threat-modeling perspective, URL paths and client-supplied flags (`?step=confirmed`, `paymentVerified=true`) are **completely untrusted inputs**. If the confirmation endpoint does not verify server-side that the previous step succeeded for that exact transaction, an attacker can skip payment, 2FA verification, or approval gates entirely.

---

## Failure Modes in Workflow Design

During PortSwigger business-logic audits, multi-step bypasses typically fall into three patterns:

1. **Missing predecessor check:** `POST /cart/order-confirmation` checks that the cart is non-empty, assumes `POST /cart/checkout` already charged the customer, and marks the order fulfilled.
2. **Stale total / TOCTOU mutation:** Payment authorization happens at step 2 for \$10, the user adds a \$500 item in another tab, and step 3 finalizes the order without re-verifying `authorized_amount_cents == current_cart_total_cents`.
3. **Reusable confirmation tokens:** A workflow token or MFA-verified session flag is never consumed after completion, letting a client replay step 4 repeatedly.

In a lab trace, the bypass is unmistakable—issuing the final confirmation request directly after adding an item succeeds without ever hitting the payment gateway:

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

## Concrete Reference Implementation: Explicit State Machine

The durable fix is to represent every workflow instance as a **server-owned finite state machine (FSM)** stored in your database, with explicit allowed transitions and invariant checks before advancing.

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
    OrderState.PAYMENT_AUTHORIZED: {OrderState.CONFIRMED, OrderState.CANCELLED},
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
    version: int
```

Every route handler must load the order inside a database transaction (using `SELECT ... FOR UPDATE` or an optimistic `version` column), verify ownership, check the transition table, and re-verify business invariants such as authorized amount matching the cart total:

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
        if order.authorized_cents is None or order.authorized_cents != order.cart_total_cents:
            raise InvalidTransitionError("Authorized amount does not match cart total")

        updated = db.update_order_state(
            order_id=order.order_id,
            expected_version=order.version,
            new_state=OrderState.CONFIRMED,
        )
        if not updated:
            raise InvalidTransitionError("Concurrent workflow modification detected")
        return updated
```

Notice how `expected_version` prevents two parallel confirmation requests from both succeeding—the second update matches zero rows and fails cleanly.

---

## Automated Verification & Telemetry

Unit and integration tests should explicitly attempt out-of-order jumps (`CART_OPEN -> CONFIRMED`) and amount mismatches, asserting HTTP `409 Conflict` and structured security telemetry:

```python
def test_cannot_skip_payment_step(client, db, user_session):
    order = db.create_order(user_id=user_session.user_id, state=OrderState.CART_OPEN, total=5000)

    resp = client.post(
        "/cart/order-confirmation",
        json={"order_id": order.order_id},
        cookies={"session": user_session.cookie},
    )

    assert resp.status_code == 409
    assert db.get_order(order.order_id).state == OrderState.CART_OPEN
```

Log every `InvalidTransitionError` with `user_id`, `order_id`, `current_state`, and `attempted_target_state`. Unlike noisy 404 scans, repeated illegal state jumps from the same session are high-signal indicators of active workflow tampering.

---

## Production Checklist

- **Single source of truth:** Track workflow state in server-side persistence keyed by `workflow_id` or `order_id`, never in hidden form inputs, query strings, or unverified cookies.
- **Explicit transition map:** Enforce `ALLOWED_TRANSITIONS[current_state]` in a shared domain service rather than ad-hoc `if` statements across controllers.
- **Lock or version-check transitions:** Use `SELECT ... FOR UPDATE` or optimistic `version` predicates so concurrent requests cannot double-consume a step.
- **Re-validate invariants at commit:** Recompute prices, discounts, and authorized totals on the final transition, and invalidate workflow tokens immediately once terminal state is reached.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/krypton/sui.gif)
