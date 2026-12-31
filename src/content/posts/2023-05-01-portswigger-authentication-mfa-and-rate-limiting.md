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
readingTime: 5
---

Hello again — **SuiiKawaii** here! 👋✨ Today we're digging into **PortSwigger Academy — Authentication Flows, MFA & Brute-Force Controls**. Broken login state machines and leaky error paths remain some of the fastest ways attackers turn weak credentials into full account takeovers, so let's examine how these flaws appear in labs and how to eliminate them cleanly in production.

![Suisei Intro](/assets/images/picoctf/suisei-7.gif)

---

## Architecture & Threat Model

Authentication is rarely a single `POST /login` endpoint. A realistic pipeline spans credential verification, multi-factor challenge issuance, session promotion, password reset tokens, and abuse throttling. Every transition between these steps introduces a state boundary that an attacker can probe using tools like Burp Intruder or automated Python scripts:

1. **Pre-authentication reconnaissance:** Probing login and forgot-password forms to harvest valid usernames or emails via status codes, response sizes, or subtle timing differences.
2. **Credential stuffing & brute-forcing:** Replaying leaked username/password pairs while evading naive IP-based rate limits via `X-Forwarded-For` header spoofing or multi-credential payloads.
3. **Multi-factor state skipping:** Exploiting weak session tracking where step-1 login already grants access to `/my-account` or where client-editable cookies signal MFA completion.

---

## Failure Modes in Real Auth Pipelines

In PortSwigger's authentication labs, three recurring anti-patterns break otherwise solid cryptography:

- **Timing and response-length oracles:** Returning `"Invalid username"` vs `"Incorrect password"` leaks accounts immediately. Even when messages match, skipping Argon2/bcrypt verification for unknown usernames causes a 1 ms response versus a 150 ms response for real accounts—an unmistakable signal over a 20-request sample.
- **Trusting spoofable client headers:** Rate limiters keyed on `X-Forwarded-For` or `X-Client-IP` let an attacker reset their quota on every request simply by incrementing a fake IP header.
- **Unbound or unthrottled MFA steps:** Issuing a 4-digit OTP (`0000`–`9999`) with no attempt counter, or letting a user pass `verify=alice` as a form parameter while logged in as `bob`, allows trivial lateral MFA bypass.

```http
POST /login HTTP/1.1
Host: lab.example.internal
X-Forwarded-For: 203.0.113.42
Content-Type: application/x-www-form-urlencoded

username=carlos&password=password123
```

If the edge proxy appends rather than overwrites `X-Forwarded-For`, or if the application reads the leftmost IP in the header chain, an attacker rotates `203.0.113.x` endlessly without ever hitting the IP lockout threshold.

---

## Concrete Reference Implementation

To make authentication transitions tamper-proof, bind every step to an opaque server-side session record. Never issue an authenticated session cookie until all required factors succeed, and always run the password hash verifier against a dummy digest when a username does not exist.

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
  const user = await userStore.findByUsername(username.trim().toLowerCase());
  const targetHash = user ? user.passwordHash : DUMMY_HASH;

  // Always execute Argon2id verification so unknown users take the same CPU time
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

When the user submits their TOTP or WebAuthn assertion, verify that `session.stage === "MFA_PENDING"`, increment `mfaAttempts` atomically before validation, and revoke the `MFA_PENDING` session after five failed guesses. Equally important: **rotate the session ID** upon promoting from `MFA_PENDING` to `AUTHENTICATED` to defeat session fixation.

At the reverse proxy layer, enforce rate limiting using the real TCP peer address (or only trust `X-Forwarded-For` from explicitly declared upstream load balancer CIDRs):

```nginx
# Only trust X-Forwarded-For from our internal ingress CIDR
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

## Verification & Telemetry

Before shipping changes, run an automated check against your staging environment to confirm three invariants: unknown and valid usernames produce identical HTTP statuses, byte lengths, and comparable latencies; direct requests to protected routes with an `MFA_PENDING` cookie fail with `401` or `403`; and spoofed `X-Forwarded-For` headers do not reset rate-limit counters.

```python
import statistics
import time
import requests

TARGET = "https://staging.example.internal/login"

def sample_timing(username: str, rounds: int = 8) -> tuple[set[int], set[int], float]:
    statuses, lengths, timings = set(), set(), []
    for _ in range(rounds):
        t0 = time.perf_counter()
        r = requests.post(
            TARGET,
            data={"username": username, "password": "DefinitelyWrongPassword!99"},
            headers={"X-Forwarded-For": "198.51.100.77"},
            timeout=5,
        )
        timings.append((time.perf_counter() - t0) * 1000)
        statuses.add(r.status_code)
        lengths.add(len(r.content))
    return statuses, lengths, statistics.median(timings)

print("Known user:", sample_timing("alice"))
print("Missing user:", sample_timing("nonexistent_user_94821"))
```

In production telemetry, alert on spikes in `429` responses, high ratios of `MFA_PENDING` sessions that never complete step 2, and repeated OTP failures across a single account.

---

## Production Checklist

- Return uniform HTTP status codes, response bodies, and constant-work password verification regardless of whether an account exists.
- Store authentication stage (`MFA_PENDING` vs `AUTHENTICATED`) exclusively server-side and regenerate the session identifier on privilege elevation.
- Rate-limit login, OTP verification, and password-reset endpoints per account identifier **and** per verified client IP, stripping untrusted forwarding headers at the edge.
- Prefer phishing-resistant WebAuthn/Passkeys or 6-digit TOTP with a strict 5-attempt cap and short challenge TTLs.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/suihi.gif)
