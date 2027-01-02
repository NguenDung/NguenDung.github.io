---
title: "PortSwigger Academy — Authentication Flows, MFA & Brute-Force Controls"
description: "Designing resilient login, password reset, and multi-factor authentication pipelines that resist username enumeration, credential stuffing, and MFA state skipping."
pubDate: "2023-05-18"
slug: "portswigger-authentication-mfa-and-rate-limiting"
category: "Web"
series: "portswigger"
seriesOrder: 4
difficulty: "Beginner"
tags: ["portswigger", "web", "auth-bypass", "cookies-sessions", "burp-suite", "sql-injection"]
featured: false
comments: true
readingTime: 6
---

Spend twenty minutes reviewing login handlers in a busy codebase and you start seeing the same pattern: the password hashing uses Argon2id, the TLS configuration is spotless, and yet a four-line session state bug lets someone skip the second factor entirely. Broken authentication rarely comes down to weak crypto primitives—it happens in the transitions between login, MFA, password reset, and rate limiting.

![Suisei Intro](/assets/images/picoctf/suisei-3.gif)

---

## Mapping the Authentication State Machine

A real login pipeline is a multi-step state machine, not a single `POST /login` call. Every edge between states is a boundary attackers probe with Burp Intruder or custom Python scripts:

```text
[UNAUTHENTICATED]
       │  POST /login (valid password + Argon2id constant-work check)
       ▼
[MFA_PENDING]  ◀── Rotate session ID at creation; max 5 OTP attempts;
       │           block access to /my-account & /api/* while in this state!
       │  POST /login2 (valid TOTP / WebAuthn, single-use check)
       ▼
[AUTHENTICATED] ◀── Rotate session ID AGAIN on promotion (defeats fixation)
```

If step 1 issues a full session cookie and merely asks the frontend to redirect to `/login2`, or relies on a client-modifiable `mfa_verified=false` cookie, the entire second factor collapses to a single `GET /my-account` request.

---

## Timing Oracles, Header Spoofing, and Rate-Limit Bypasses

PortSwigger's authentication labs highlight five failure modes that routinely slip past unit tests:

- **Response-length and timing oracles:** Returning `"Invalid username"` versus `"Incorrect password"` leaks valid accounts immediately. Even when error strings match identically, skipping Argon2id/bcrypt hashing for missing users turns a ~150 ms response into a 1 ms response—an unmistakable side channel over a small sample. Keep lookup and normalization steps consistent too, since Unicode NFKC normalization or locale-dependent case folding (`ı` / `İ`) can create subtle collisions or differential DB errors.
- **Spoofable forwarding headers:** Rate limiters keyed on `X-Forwarded-For` or `X-Client-IP` let a script reset its quota on every attempt simply by incrementing a fake header value (`203.0.113.1`, `203.0.113.2`, ...). Even behind a load balancer, reading the *leftmost* IP instead of the *rightmost* proxy-appended IP keeps the bypass alive.
- **Dual-key gaps (spraying vs. NAT lockouts):** Limiting only by IP locks out entire corporate offices or mobile CGNAT pools when one user mistypes a password, whereas limiting only by username lets an attacker spray one common password across 10,000 accounts without ever tripping a per-user threshold. Enforce independent sliding-window buckets for *both* verified client IP and normalized account identifier.
- **Batching and array payloads:** Endpoints accepting JSON arrays of passwords (`{"username":"carlos","password":["123456","password",...]}`) or GraphQL query aliases let an attacker test hundreds of candidates inside a single HTTP request, sidestepping per-request WAF thresholds.
- **Unthrottled, lateral, or replayable OTPs:** A 4-digit MFA code has only 10,000 combinations (`0000`–`9999`), and a 6-digit TOTP remains valid for 30–90 seconds across clock-skew windows unless the server records used codes to stop replay. Worse, accepting a client-supplied `verify=alice` parameter during step 2 lets a logged-in attacker trigger or brute-force another user's OTP flow laterally.

```http
POST /login HTTP/1.1
Host: lab.example.internal
X-Forwarded-For: 203.0.113.42
Content-Type: application/x-www-form-urlencoded

username=carlos&password=password123
```

---

## Server-Side Stage Binding & Edge Throttling

Keep authentication progress strictly inside an opaque server-side session record. Always verify a dummy Argon2id digest when a username does not exist, enforce an atomic attempt counter on `MFA_PENDING`, and **rotate the session identifier** when promoting to `AUTHENTICATED` so a pre-auth cookie can never be reused. Never read the target account from a form field on `/login2`; bind the MFA challenge exclusively to `session.userId` stored at step 1, and revoke all existing active sessions whenever a password reset or MFA method change occurs:

```typescript
import argon2 from "argon2";
import crypto from "node:crypto";

// Precomputed valid Argon2id hash used solely to equalize response timing
const DUMMY_HASH =
  "$argon2id$v=19$m=65536,t=3,p=1$c29tZXNhbHQxMjM0NTY$uK7vQm9W0pP3aN1nX8zY2w";

type AuthStage = "MFA_PENDING" | "AUTHENTICATED";

interface SessionRecord {
  userId: string;
  stage: AuthStage;
  mfaAttempts: number;
  expiresAt: number;
}

export async function handlePasswordStep(
  username: string,
  password: string,
  userStore: UserRepo,
  sessions: SessionStore
): Promise<{ ok: boolean; sessionId?: string }> {
  if (typeof password !== "string" || password.length > 256) {
    return { ok: false };
  }

  const user = await userStore.findByUsername(username.trim().toLowerCase());
  const targetHash = user ? user.passwordHash : DUMMY_HASH;

  // Always run Argon2id so unknown usernames burn equivalent CPU time
  const passwordValid = await argon2.verify(targetHash, password);
  if (!user || !passwordValid) {
    return { ok: false };
  }

  const sessionId = crypto.randomBytes(32).toString("base64url");
  await sessions.put(sessionId, {
    userId: user.id,
    stage: user.mfaEnabled ? "MFA_PENDING" : "AUTHENTICATED",
    mfaAttempts: 0,
    expiresAt: Date.now() + 5 * 60 * 1000,
  });

  return { ok: true, sessionId };
}
```

When validating the second factor, atomically increment `mfaAttempts` *before* comparing the TOTP or WebAuthn assertion, invalidate the `MFA_PENDING` session after five failures, and store the accepted TOTP time-step in Redis with a 90-second TTL so the same 6-digit code cannot be replayed. Treat **recovery and backup codes** with the same rigor: generate them with at least 8–10 high-entropy alphanumeric characters, store only salted hashes (never plaintext rows in SQL), and delete each code atomically upon single use. Whenever a user changes their password, rotates MFA devices, or redeems a recovery code, revoke all other active sessions immediately so stolen refresh cookies cannot outlive credential recovery.

At the reverse proxy, trust `X-Forwarded-For` exclusively from your internal ingress CIDR so clients cannot spoof `$binary_remote_addr`:

```nginx
# Strip client-supplied X-Forwarded-For outside the trusted ingress subnet
set_real_ip_from 10.20.0.0/16;
real_ip_header X-Forwarded-For;
real_ip_recursive on;

limit_req_zone $binary_remote_addr zone=auth_ip:10m rate=5r/m;

location ~ ^/(login|login2|forgot-password)$ {
    limit_req zone=auth_ip burst=10 nodelay;
    limit_req_status 429;
    proxy_pass http://auth_backend;
}
```

---

## Probing Timing & State Isolation Before Release

Verify three invariants in staging before shipping auth changes: valid and missing usernames return identical HTTP status codes, body sizes, and median latencies; an `MFA_PENDING` cookie receives `401`/`403` on every protected route; and rotating `X-Forwarded-For` still triggers `429 Too Many Requests`:

```python
import statistics
import time
import requests

TARGET = "https://staging.example.internal/login"

def sample_timing(username: str, rounds: int = 8) -> tuple[set[int], set[int], float]:
    statuses, lengths, timings = set(), set(), []
    for i in range(rounds):
        t0 = time.perf_counter()
        r = requests.post(
            TARGET,
            data={"username": username, "password": "DefinitelyWrongPassword!99"},
            headers={"X-Forwarded-For": f"198.51.100.{10 + i}"},
            timeout=5,
        )
        timings.append((time.perf_counter() - t0) * 1000)
        statuses.add(r.status_code)
        lengths.add(len(r.content))
    return statuses, lengths, statistics.median(timings)

print("Known user:", sample_timing("alice"))
print("Missing user:", sample_timing("nonexistent_user_94821"))
```

In production telemetry, alert on spikes in `429` responses on `/login` and `/login2`, high counts of `MFA_PENDING` sessions that expire without promotion, and repeated failed OTP checks targeting a single `userId` (indicating credential-stuffing success on step 1 followed by step-2 brute force). Prefer phishing-resistant WebAuthn/Passkeys wherever supported, and issue single-use, cryptographically random password reset tokens bound to the target user record. Crucially, construct password-reset URLs from a configured `APP_BASE_URL` environment variable rather than trusting client-supplied `Host` or `X-Forwarded-Host` headers, which otherwise let attackers poison reset emails with links pointing to their own servers.

Also verify step-up state isolation directly with `curl` before releasing changes: authenticate through `/login` on an MFA-enabled account, capture the `MFA_PENDING` cookie, and assert that `GET /my-account` returns `401` or `403`—never `200`—until `/login2` completes and issues a rotated `AUTHENTICATED` session ID.

---

Keep your state transitions airtight — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/ai/ai.gif)
