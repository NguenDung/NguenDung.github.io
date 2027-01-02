---
title: "PortSwigger — MFA Implementation: Rate-Limiting OTPs & Session Binding"
description: "Enforcing strict attempt caps, short TTLs, and step-up session states for MFA — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-02-06"
slug: "portswigger-auth-2fa-rate-limiting-and-backup-codes"
category: "Web"
series: "portswigger"
seriesOrder: 29
difficulty: "Beginner"
tags: ["portswigger", "web", "auth-bypass", "cookies-sessions"]
officialUrl: "https://portswigger.net/web-security"
featured: false
comments: true
readingTime: 5
---

While tracing a login flow in an HTTP proxy, one pattern gives away broken MFA immediately: `/login` succeeds on the password check, returns `302 Found` to `/login2`, and **sets a fully privileged `session` cookie right there in the first response**. Anyone who ignores the redirect and browses straight to `/account` is already signed in—the OTP form is pure theater. Even when routes do block unverified sessions, subtle flaws in OTP rate limiting, TOTP replay windows, and cross-user cookie binding let attackers brute-force 4- to 6-digit codes or hijack another user's verification step.

![Suisei Intro](/assets/images/picoctf/suisei-5.gif)

---

## Modeling MFA as a Strict Two-Stage State Machine

Two-factor authentication is not two independent login forms; it is a **state machine** with an intermediate gate. After password verification passes, the session must enter an explicitly restricted `mfa_pending` state—never `authenticated`—and global authorization middleware on every protected route (`/account`, `/api/*`, `/settings`) must assert `session.auth_state == "authenticated"`.

```text
POST /login (valid password)
   │
   ▼  Issue scoped token: auth_state = "mfa_pending" (ONLY /mfa/verify, /logout allowed)
   │
   ├──▶ GET /account ──▶ Middleware rejects (401/302 to /mfa/verify)
   │
   └──▶ POST /mfa/verify (bound server-side to session.user_id)
           ├─▶ Invalid code ──▶ attempts++ (invalidate challenge at MAX_ATTEMPTS = 5)
           └─▶ Valid code   ──▶ Delete challenge + ROTATE session ID -> "authenticated"
```

When state transitions or user bindings rely on client-supplied hints, classic bypasses appear immediately:

```http
POST /login2 HTTP/1.1
Host: lab.example.test
Cookie: session=opaque_alice_session; verify=bob
Content-Type: application/x-www-form-urlencoded

mfa-code=4829
```

Here, the server reads `verify=bob` from the client's cookie jar rather than binding the OTP challenge to Alice's server-side `session` record. If Alice knows or can trigger a code for Bob, she logs in as Bob using her own password-verified session.

---

## Why 4-Digit Codes & Naive Rate Limits Fail

Under the hood, a 4-digit email/SMS OTP spans only `10,000` possibilities (`0000`–`9999`), and with 50 concurrent HTTP requests per second an attacker exhausts the entire space in just over three minutes. Even RFC 6238 6-digit TOTP (`1,000,000` combinations per 30-second step, derived from `HMAC-SHA1(secret, floor(unix_time / 30))`) becomes weaker than expected if the server accepts `±1` or `±2` time steps for clock skew—meaning three to five distinct 6-digit codes are valid at any single instant—without strict per-account throttling.

Naive defenses break in four predictable ways:
1. **Per-IP rate limiting:** Attackers rotate residential proxies or spoof `X-Forwarded-For` headers when the app trusts unvalidated proxy headers. Rate limits must track the **`user_id` and `challenge_id`**, not just the client IP.
2. **Session-reset loops:** If locking out after 5 bad guesses still lets the client request a brand-new `challenge_id` every second with an unchanged password, an automated script can simply re-login and test 5 codes per cycle indefinitely—especially against a static TOTP secret that stays valid across multiple 30-second windows! Account-level exponential backoff or temporary step-up lockout is essential.
3. **TOTP replay inside the 30-second window:** If your verifier calls `totp.verify(code)` without persisting the last accepted time-step (`last_totp_step`) per user, an attacker who intercepts or races a valid code can submit it multiple times before the 30-second step rolls over. Always reject any TOTP step `<= last_totp_step`.
4. **Unprotected MFA management endpoints:** Locking down `/login2` helps little if `/settings/mfa/disable` or `/settings/backup-codes/regenerate` accepts an active session cookie without prompting for re-authentication (current password or a fresh second-factor check).

In practice, stateful counters stored in Redis (`INCR` + `EXPIRE` inside a single Lua script) or SQLite/PostgreSQL transactional updates prevent parallel requests from bypassing the 5-attempt cap via a race condition. If two HTTP requests submit guess #5 at the exact same millisecond, only an atomic check-and-increment guarantees the second request sees `attempts > MAX_OTP_ATTEMPTS` and fails closed.

---

## Bound Challenges, Atomic Updates & Single-Use Backup Codes

A solid implementation ties every challenge to `session_user_id`, caps failed attempts atomically, compares codes in constant time with `hmac.compare_digest`, and **rotates the session token** upon completion to eliminate session fixation:

```python
import hmac
import time
from dataclasses import dataclass

MAX_OTP_ATTEMPTS = 5
CHALLENGE_TTL_SEC = 180

@dataclass
class MfaChallenge:
    challenge_id: str
    user_id: str
    expected_code: str
    expires_at: float
    attempts: int = 0

def verify_mfa_step(store, challenge_id: str, session_user_id: str, submitted_code: str) -> str:
    challenge = store.get_challenge(challenge_id)
    if challenge is None or challenge.user_id != session_user_id:
        raise PermissionError("Invalid or mismatched MFA challenge")

    if time.time() > challenge.expires_at:
        store.delete_challenge(challenge_id)
        raise PermissionError("MFA challenge expired")

    if challenge.attempts >= MAX_OTP_ATTEMPTS:
        store.delete_challenge(challenge_id)
        raise PermissionError("Too many failed attempts; re-authenticate")

    challenge.attempts += 1
    if not hmac.compare_digest(submitted_code.strip(), challenge.expected_code):
        if challenge.attempts >= MAX_OTP_ATTEMPTS:
            store.delete_challenge(challenge_id)
        raise PermissionError("Incorrect verification code")

    # Single-use consumption + session rotation on full authentication
    store.delete_challenge(challenge_id)
    return store.rotate_session(user_id=challenge.user_id, auth_state="authenticated")
```

Notice one subtle concurrency pitfall with recovery/backup codes: checking `SELECT used_at FROM mfa_backup_codes` and then running `UPDATE` in two separate queries lets two parallel HTTP requests redeem the same backup code simultaneously before `used_at` is written. Always generate high-entropy codes (`secrets.token_hex(8)`), store only SHA-256 (or Argon2/bcrypt) hashes, and consume them in a **single atomic `UPDATE ... WHERE used_at IS NULL`** statement:

```python
import hashlib

def consume_backup_code(db, user_id: str, raw_code: str) -> bool:
    code_hash = hashlib.sha256(raw_code.strip().encode("utf-8")).hexdigest()
    cur = db.execute(
        """
        UPDATE mfa_backup_codes
           SET used_at = CURRENT_TIMESTAMP
         WHERE user_id = ? AND code_hash = ? AND used_at IS NULL
        """,
        (user_id, code_hash),
    )
    db.commit()
    return cur.rowcount == 1
```

---

## Verifying MFA Gates & Lockout Behavior

Test both HTTP route enforcement and unit-level concurrency/lockout invariants in CI:

```bash
# Confirm an mfa_pending cookie cannot reach protected endpoints directly
$ curl -i -s -b "session=pending_tok_123" http://127.0.0.1:8000/account | head -n 1
HTTP/1.1 403 Forbidden

# Run automated MFA state-machine & race-condition test suite
$ pytest tests/test_mfa_flow.py -v
tests/test_mfa_flow.py::test_pending_session_blocked_from_account PASSED
tests/test_mfa_flow.py::test_cross_user_challenge_id_rejected PASSED
tests/test_mfa_flow.py::test_five_bad_otps_invalidate_challenge PASSED
tests/test_mfa_flow.py::test_backup_code_cannot_be_reused_concurrently PASSED
4 passed in 0.14s
```

In production, emit structured security events for `mfa_challenge_failed`, `mfa_lockout_triggered`, and `mfa_backup_code_used` (including `user_id`, `challenge_id`, and source IP) so your SIEM catches credential stuffing paired with OTP brute-forcing early. Return consistent HTTP `429 Too Many Requests` responses with a `Retry-After` header once an account hits its sliding-window threshold, and avoid leaking whether a backup code was already used versus invalid. Finally, treat 6-digit TOTP as an intermediate baseline rather than the finish line—offering WebAuthn/FIDO2 passkeys binds authentication cryptographically to the origin domain and eliminates OTP phishing and brute-force surfaces altogether.

---

## MFA Implementation Checklist

- Require `auth_state == "authenticated"` in global middleware so `mfa_pending` sessions can only reach `/mfa/verify` and `/logout`.
- Bind every OTP challenge to the server-side `session.user_id`—never trust hidden `username` fields or client `verify=` cookies.
- Enforce both per-challenge caps (e.g., 5 attempts) **and** per-account sliding-window lockouts, and record `last_totp_step` to block same-window TOTP replay.
- Use `hmac.compare_digest`, rotate session IDs upon MFA completion, and hash single-use backup codes with atomic `UPDATE ... WHERE used_at IS NULL` consumption.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
