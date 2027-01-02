---
title: "PortSwigger — Business Logic Flaws: Price, Quantity & State-Machine Audits"
description: "Preventing negative quantities, client-supplied prices, integer overflow, and skipped checkout steps through server-side state machines."
pubDate: "2024-10-22"
slug: "portswigger-business-logic-workflow-integrity"
category: "Web"
series: "portswigger"
seriesOrder: 14
difficulty: "Intermediate"
tags: ["portswigger","web","api-security","idor","auth-bypass"]
officialUrl: "https://portswigger.net/web-security"
featured: false
comments: true
readingTime: 4
---

Konbanwa — **SuiiKawaii** here! 💙✨ Automated scanners are great at catching syntax errors like SQL injection or reflected XSS, yet they almost always miss **Business Logic Flaws**. In this playbook—grounded in PortSwigger's Business Logic Vulnerabilities labs—we examine how attackers abuse valid requests to manipulate prices, quantities, integer bounds, and checkout state transitions, and how to enforce invariants cleanly on the server.

![Suisei Intro](/assets/images/picoctf/suisei-9.gif)

---

## Architecture & Threat Model

A business logic flaw occurs when an application processes syntactically valid input in a sequence or numeric range the developer never anticipated. Because the JSON payload or form fields pass schema validation, WAFs and regex rules let the traffic straight through.

In e-commerce, fintech, and SaaS workflows, the high-risk trust boundary sits between **client-editable request fields** and **authoritative ledger or state transitions**:
- **Client-supplied pricing or discounts:** Trusting a `price` or `discountPercent` field inside `POST /cart`.
- **Negative or unbounded quantities:** Allowing `quantity=-5` of a cheap item to subtract funds from an expensive item in the same cart.
- **32-bit integer wrap-around:** Adding enough units that `unit_price_cents * quantity` exceeds `INT32_MAX` (`2,147,483,647`) and wraps negative.
- **Workflow step skipping:** Allowing a user to call `POST /checkout/confirm` without having completed `POST /checkout/payment`, or reusing a single-use coupon code across concurrent threads.

---

## Failure Modes in Request Flows

Consider a cart endpoint where a shopper adds a \$1,337 jacket (`productId=1&quantity=1`) and then submits a negative quantity for an inexpensive item (`productId=2&quantity=-20`) to drag the order subtotal below their available store credit:

```http
POST /cart HTTP/1.1
Host: lab.example.test
Cookie: session=abc123
Content-Type: application/x-www-form-urlencoded

productId=2&price=1000&quantity=-20
```

```http
HTTP/1.1 200 OK
Content-Type: application/json

{"cartTotalCents": 13700, "items": [{"id": 1, "qty": 1}, {"id": 2, "qty": -20}]}
```

If the server computes `total += unit_price * quantity` blindly—or reads `price` directly from the body—it silently validates a corrupted ledger state and lets the checkout succeed for a fraction of the real cost.

---

## Concrete Reference Implementation

To eliminate price tampering, negative-quantity offsets, integer overflow, and step skipping together, combine **server-authoritative catalog lookups**, **strict domain bounds**, and an **explicit atomic state machine**:

```python
from enum import StrEnum

MAX_QTY_PER_LINE = 99
MAX_ORDER_TOTAL_CENTS = 100_000_000  # $1,000,000 cap avoids 32-bit/display overflow

class OrderState(StrEnum):
    DRAFT = "DRAFT"
    PAYMENT_AUTHORIZED = "PAYMENT_AUTHORIZED"
    CONFIRMED = "CONFIRMED"

ALLOWED_TRANSITIONS = {
    OrderState.DRAFT: OrderState.PAYMENT_AUTHORIZED,
    OrderState.PAYMENT_AUTHORIZED: OrderState.CONFIRMED,
}

def add_line_item(catalog_prices_cents: dict[str, int], item_id: str, qty: int) -> int:
    if not isinstance(qty, int) or isinstance(qty, bool):
        raise ValueError("Quantity must be an integer")
    if not (1 <= qty <= MAX_QTY_PER_LINE):
        raise ValueError(f"Quantity must be between 1 and {MAX_QTY_PER_LINE}")
    if item_id not in catalog_prices_cents:
        raise KeyError("Unknown catalog item")

    line_total = catalog_prices_cents[item_id] * qty
    if line_total <= 0 or line_total > MAX_ORDER_TOTAL_CENTS:
        raise OverflowError("Line total out of permitted bounds")
    return line_total

def advance_order(db, order_id: str, expected_current: OrderState) -> OrderState:
    next_state = ALLOWED_TRANSITIONS[expected_current]
    # Atomic compare-and-swap prevents race conditions & skipped workflow steps
    cur = db.execute(
        "UPDATE orders SET state = ? WHERE id = ? AND state = ?",
        (next_state.value, order_id, expected_current.value),
    )
    if cur.rowcount != 1:
        raise PermissionError("Invalid order state transition or concurrent modification")
    return next_state
```

Notice two subtle safeguards in this reference code: `isinstance(qty, bool)` is explicitly rejected because `bool` subclasses `int` in Python (`True == 1`), and the SQL `UPDATE ... WHERE id = ? AND state = ?` executes an atomic compare-and-swap—defeating both out-of-order step skipping and TOCTOU race conditions when parallel requests replay confirmation.

---

## Verification & Telemetry

Unit tests in CI should actively exercise edge-case abuse vectors alongside normal happy paths:

```python
import pytest

def test_rejects_negative_and_overflow_quantities():
    catalog = {"jacket": 133_700}
    with pytest.raises(ValueError):
        add_line_item(catalog, "jacket", -1)
    with pytest.raises(ValueError):
        add_line_item(catalog, "jacket", 10_000)
    assert add_line_item(catalog, "jacket", 2) == 267_400
```

In production telemetry, emit structured audit logs whenever a client submits negative quantities, tampered prices, or invalid `OrderState` transitions so detection engineering can alert on automated parameter-fuzzing attempts.

---

## Production Checklist

- [ ] Recompute every price, tax, shipping fee, and coupon discount exclusively from server-side catalog records.
- [ ] Enforce strict inclusive min/max bounds (`1 <= qty <= MAX_QTY`) and guard against signed 32-bit overflow.
- [ ] Persist multi-step workflow states server-side and enforce transitions with atomic `WHERE state = <expected>` updates.
- [ ] Write automated negative tests for negative amounts, zero totals, coupon stacking, and out-of-sequence endpoints.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/automation/sui.gif)
