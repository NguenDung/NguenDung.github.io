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
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ Multi-factor authentication looks reassuring on an architecture diagram, yet subtle state-machine flaws often let attackers skip the second factor entirely or brute-force a 4- to 6-digit OTP in seconds. In this guide, we examine the classic MFA implementation traps and build a step-up session model with strict per-challenge attempt caps, short TTLs, and single-use backup codes.

![Suisei Intro](/assets/images/suisei/chibi.gif)

---

## Authentication State Machine & Threat Model

Authentication with MFA is a **two-stage state machine**, not two independent forms. After password verification succeeds, the user is **partially authenticated** (`mfa_pending`), never fully authenticated. Every protected application route—API endpoints, profile settings, file downloads—must explicitly require `auth_state == "authenticated"`.

When these two states blur, three classic bypasses emerge:

1. **Direct navigation bypass:** `/login` issues a full session cookie immediately, and `/login2` merely acts as a UI redirect.
2. **Client-controlled user binding:** `/login2` trusts a hidden form field or modifiable cookie (`verify=alice`) instead of reading the user ID from the server-side `mfa_pending` session.
3. **Unbounded OTP brute-forcing:** A 4-digit code has only 10,000 possibilities (`0000`–`9999`), and even a 6-digit TOTP is vulnerable if the endpoint allows unlimited guesses or forgets to invalidate the challenge after repeated failures.

---

## Common MFA Breakages: Orphaned Sessions & Unbounded OTPs

Inspecting HTTP traffic during a broken MFA handshake usually reveals an unauthenticated or weakly bound transition:

```http
POST /login2 HTTP/1.1
Host: lab.example.test
Cookie: session=opaque_alice_session; verify=bob
Content-Type: application/x-www-form-urlencoded

mfa-code=4829
```

Here, the server reads `verify=bob` from the cookie jar rather than binding the OTP check to `session`. Worse, if `/login2` only rate-limits per IP or resets the counter when a fresh session starts, an attacker can automate thousands of guesses against a victim's OTP window without triggering a lockout.

---

## Reference Implementation: Bound Step-Up Tokens & Per-Challenge Caps

Fix both issues by storing an explicit `mfa_challenge` record on the server tied to a single `user_id`, a short expiration (`<= 300s`), and a strict `attempts` counter. On success, **rotate the session identifier** (preventing session fixation) and promote the state from `mfa_pending` to `authenticated`:

```python
import hmac
import secrets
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

Backup/recovery codes deserve the same care. Generate high-entropy codes (`secrets.token_hex(8)`), store only their cryptographic hashes, and mark a code consumed **atomically** in the database so concurrent requests cannot redeem the same backup code twice:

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

## Testing Brute-Force Lockouts & Cross-User Binding

Verify your MFA gates with deterministic tests covering premature route access, cross-user cookie tampering, and the 5-attempt lockout threshold:

```bash
$ pytest tests/test_mfa_flow.py -v
tests/test_mfa_flow.py::test_pending_session_blocked_from_account PASSED
tests/test_mfa_flow.py::test_cross_user_challenge_id_rejected PASSED
tests/test_mfa_flow.py::test_five_bad_otps_invalidate_challenge PASSED
tests/test_mfa_flow.py::test_backup_code_cannot_be_reused_concurrently PASSED
4 passed in 0.14s
```

---

## MFA Hardening Checklist

- Enforce `auth_state == "authenticated"` in global authorization middleware so `mfa_pending` sessions can only reach `/mfa/verify` and `/logout`.
- Bind OTP challenges to the authenticated `user_id` server-side—never read target usernames or email addresses from hidden fields or client cookies.
- Cap attempts per challenge (e.g., 5 tries) **and** per account over a sliding window, rotating/invalidating the challenge once the threshold is reached.
- Use `hmac.compare_digest` for code comparisons, rotate the session token upon MFA completion, and store backup codes hashed with atomic single-use updates.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
