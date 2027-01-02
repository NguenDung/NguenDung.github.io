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
readingTime: 6
---

Every field in the request is valid UTF-8, passes JSON schema validation cleanly, carries an authenticated session cookie, and triggers zero WAF signatures—yet the checkout still completes for \$0.01 on a \$1,337 order.

That is why **Business Logic Flaws** stay out of reach for generic DAST scanners and signature-based WAFs. Unlike injection bugs, nothing in the syntax is malformed; the bug lives in implicit assumptions the server made about arithmetic ranges, client trustworthiness, or the exact sequence in which endpoints are supposed to be called.

![Suisei Intro](/assets/images/picoctf/suisei-9.gif)

---

## Where Implicit Assumptions Break Down

In e-commerce, billing, and multi-tenant SaaS workflows, business logic bugs cluster along the trust boundary between **client-editable parameters** and **authoritative server ledgers**. PortSwigger's Business Logic labs map cleanly onto six real-world failure classes:

1. **Client-Supplied Pricing, Currency, or Discounts:** Trusting a `price`, `unitCents`, `currency`, or `discountPercent` field inside `POST /cart` instead of resolving prices exclusively from server-side catalog rows. Mixing currencies without normalizing exchange rates on the server creates similar arbitrage when store credit in one currency offsets purchases priced in another.
2. **Negative Quantities & Balance Offsets:** Allowing `quantity=-20` on an inexpensive item (`\$10`) to subtract `\$200` from the subtotal of a `\$1,337` item in the same cart, or passing negative transfer amounts (`amount=-500`) to reverse the direction of a wallet transfer.
3. **Integer Wrap-Around & Floating-Point Rounding Drift:** Multiplying `unit_price_cents * quantity` in a signed 32-bit integer (`INT32_MAX = 2,147,483,647`) until the total wraps negative, or using IEEE-754 floats for money (`0.1 + 0.2`) so `int()` / sub-cent truncation lets thousands of \$0.004 micro-transfers round platform fees down to zero.
4. **Workflow Step Skipping & Client-Controlled Flags:** Calling `POST /checkout/confirm` directly without passing `POST /checkout/payment`, forging a client parameter like `orderConfirmed=true`, or mutating the cart *after* payment authorization has already signed off on a lower amount.
5. **Email/String Truncation & Parser Differentials:** Checking an email suffix like `@corp.example` *before* writing into a fixed-width `VARCHAR(255)` database column that silently truncates `attacker...@evil.example@corp.example` right at the domain boundary, or validating a password-reset token for user A while applying the email update to user B's session.
6. **Concurrency TOCTOU & Idempotency Gaps:** Racing single-use promo codes, gift cards, or loyalty redemptions across parallel HTTP/2 requests (the classic single-packet race) before the database commits the "redeemed" flag, or replaying a webhook / confirmation endpoint that lacks an idempotency key.

Consider how trivial a negative-quantity offset looks on the wire:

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

If the backend computes `total += unit_price * quantity` without validating domain invariants—or worse, trusts `price` from the form body—the checkout passes the "non-negative order total" check at the very end even though line item #2 is nonsensical. Even adding an `if total < 0: raise` guard at checkout is not enough if an attacker can combine negative line items with positive ones to craft an arbitrarily small positive total like `\$0.01`.

---

## Enforcing Invariants with an Atomic State Machine

Fixing one endpoint check at a time turns into whack-a-mole. Instead, treat orders, password resets, and entitlements as **server-owned state machines** paired with integer-cent arithmetic, unique idempotency keys, and atomic database compare-and-swap (CAS) transitions:

```text
  [DRAFT] ──(1) Freeze cart snapshot + price sum──► [PAYMENT_AUTHORIZED]
     ▲                                                       │
     │ (cart mutation invalidates                            │ (2) Atomic CAS:
     │  prior authorization!)                                │     UPDATE orders SET state='CONFIRMED'
     └───────────────────────────────────────────────────────┘     WHERE id=? AND state='PAYMENT_AUTHORIZED'
```

Notice the backward arrow in that flow: if a user modifies items or applies a coupon *after* `PAYMENT_AUTHORIZED`, the order must either reject the mutation or reset back to `DRAFT` and void the stale authorization—otherwise an attacker authorizes a \$10 cart, adds a \$1,000 item, and calls `/confirm`. Similarly, bind multi-step account actions (like MFA enrollment or email verification) directly to the `(user_id, target_value, nonce)` tuple stored server-side so a user cannot verify address A and swap in address B right before confirmation.

Here is a concrete Python implementation enforcing strict type/bounds checks, catalog lookups, and atomic state transitions (including single-use coupon redemption):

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

def redeem_coupon_once(db, coupon_code: str, order_id: str) -> None:
    # Atomic single-use claim prevents concurrent HTTP/2 race exploitation
    cur = db.execute(
        "UPDATE coupons SET redeemed_order_id = ? WHERE code = ? AND redeemed_order_id IS NULL",
        (order_id, coupon_code),
    )
    if cur.rowcount != 1:
        raise PermissionError("Coupon already redeemed or invalid")

def advance_order(db, order_id: str, expected_current: OrderState) -> OrderState:
    next_state = ALLOWED_TRANSITIONS[expected_current]
    cur = db.execute(
        "UPDATE orders SET state = ? WHERE id = ? AND state = ?",
        (next_state.value, order_id, expected_current.value),
    )
    if cur.rowcount != 1:
        raise PermissionError("Invalid order state transition or concurrent modification")
    return next_state
```

Two easy-to-miss details appear in `add_line_item` and `redeem_coupon_once`. First, `isinstance(qty, bool)` is explicitly rejected because `bool` subclasses `int` in Python (`True == 1` and `False == 0`). Second, both `redeem_coupon_once` and `advance_order` push concurrency control into a single atomic `UPDATE ... WHERE` statement instead of doing `SELECT` followed by `UPDATE` in application memory—eliminating the TOCTOU window that parallel requests exploit. On databases with unique constraints, pair this with an `idempotency_key` column (`UNIQUE`) on payment/ledger tables so retries or replayed callbacks fail safely without double-crediting.

---

## Code Auditing, Negative Tests & Race Verification

During source reviews, search for places where request bodies supply monetary fields, floating-point rounding creeps into billing math, or state updates skip preconditions:

```bash
# Audit billing/cart handlers for client price fields, float arithmetic, or unguarded state transitions
rg -n "(unit_?price|discount|total_?amount|float\(|round\(|SET\s+state\s*=)" src/
```

Lock those invariants into CI with adversarial unit tests and a quick concurrency check:

```python
import pytest

def test_rejects_negative_and_overflow_quantities():
    catalog = {"jacket": 133_700}
    with pytest.raises(ValueError):
        add_line_item(catalog, "jacket", -1)
    with pytest.raises(ValueError):
        add_line_item(catalog, "jacket", True)  # bool subclass trap
    with pytest.raises(ValueError):
        add_line_item(catalog, "jacket", 10_000)
    assert add_line_item(catalog, "jacket", 2) == 267_400
```

To verify single-use coupon or gift-card endpoints against race conditions locally, fire a tight concurrent burst with `python3` (`ThreadPoolExecutor` + `threading.Barrier` so threads hit the socket simultaneously) and assert that at most **one** thread gets `200 OK`:

```python
import threading, requests
from concurrent.futures import ThreadPoolExecutor

barrier = threading.Barrier(10)
def hit(_):
    barrier.wait()
    return requests.post(
        "https://staging.example.test/cart/coupon",
        json={"code": "WELCOME20"},
        cookies={"session": "staging-token"},
        timeout=5,
    ).status_code

with ThreadPoolExecutor(max_workers=10) as pool:
    codes = list(pool.map(hit, range(10)))
assert codes.count(200) <= 1, f"Race condition allowed {codes.count(200)} redemptions!"
```

---

## Production Hardening & Detection Telemetry

- **Represent currency in exact integer minor units (cents):** Never use binary floating-point types for balances, discounts, or fees, and enforce explicit upper bounds well below `INT32_MAX` (using 64-bit integers in both application code and SQL schemas).
- **Snapshot pricing at authorization time:** Bind payment intents to an immutable hash or versioned snapshot of line items, shipping, taxes, and discounts so post-authorization cart edits fail closed.
- **Reject unexpected client fields strictly:** Configure Pydantic (`extra="forbid"`), Zod (`.strict()`), or OpenAPI schema validation so unrecognized fields like `price` or `role` return `400` rather than being silently bound or logged as noise.
- **Instrument invariant violations for SIEM alerting:** Emit structured security logs (`event=logic_invariant_violation`, `user_id`, `endpoint`, `submitted_qty`, `expected_state`, `actual_state`) whenever CAS transitions report `rowcount == 0`, negative quantities arrive, or a single account triggers rapid promo-code retries—spikes in these events reliably catch manual tampering and automated logic fuzzing early.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/automation/sui.gif)
