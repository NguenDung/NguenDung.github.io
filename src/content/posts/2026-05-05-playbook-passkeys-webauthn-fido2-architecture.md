---
title: "Passkeys & WebAuthn / FIDO2 Implementation Playbook for Modern Web Apps"
description: "Migrating from passwords and SMS OTPs to phishing-resistant WebAuthn passkeys — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2026-06-03"
slug: "playbook-passkeys-webauthn-fido2-architecture"
category: "Playbooks"
difficulty: "Intermediate"
tags: ["playbook", "web", "passkeys", "auth-bypass"]
featured: false
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ Password reuse and SMS OTP interception still drive most account takeovers—and even TOTP authenticator apps fall to Adversary-in-the-Middle (AitM) reverse proxies. Implementing **WebAuthn / FIDO2 passkeys** eliminates shared secrets by binding asymmetric signatures directly to the browser's verified TLS origin.

![Suisei Intro](/assets/images/wsl/hi.gif)

---

## Architecture & Phishing-Resistance Model

During passkey registration (`navigator.credentials.create`), the user's authenticator generates a fresh asymmetric key pair (typically ECDSA P-256 or Ed25519) scoped strictly to the Relying Party ID (`rp.id`, e.g., `app.example.com`). Only the public key and `credentialId` leave the device.

At login (`navigator.credentials.get`), the server issues a high-entropy random `challenge`. The browser constructs `clientDataJSON` containing the **real top-level origin** from the address bar, and the authenticator signs `sha256(clientDataJSON) || authenticatorData`:

```json
{
  "type": "webauthn.get",
  "challenge": "c29tZS1zaW5nbGUtdXNlLTMyLWJ5dGUtcmFuZG9tLW5vbmNl",
  "origin": "https://app.example.com",
  "crossOrigin": false
}
```

If an attacker tricks a user onto `https://app-example-login.com` via an AitM proxy, the browser refuses to present the `app.example.com` credential—or signs the attacker's origin, which your backend immediately rejects.

---

## Common WebAuthn Implementation Pitfalls

WebAuthn is cryptographically strong, yet flawed server integrations routinely reintroduce auth bypasses:
- **Challenge replay:** Storing challenges in stateless signed cookies without server-side invalidation lets an attacker replay the same assertion response indefinitely.
- **Permissive origin or `rpId` checks:** Skipping strict origin allowlists (or accepting `http://` outside `localhost`) breaks phishing resistance.
- **Ignoring the `UV` (User Verified) flag:** Accepting assertions where only `UP` (User Present) is set allows someone with brief unlocked device access to bypass biometric/PIN verification on sensitive actions.
- **Broken `signCount` handling for synced passkeys:** Hardware keys increment `signCount` to detect cloning, whereas cloud-synced passkeys (iCloud Keychain, Google Password Manager) often keep `signCount == 0`. Blindly rejecting `0` breaks legitimate multi-device logins.
- **Insecure recovery fallback:** Leaving unauthenticated SMS OTP or magic-link reset enabled lets attackers downgrade passkey accounts back to phishable factors.

---

## Reference Server-Side Registration & Assertion Flow

Use a maintained FIDO2 library (such as `@simplewebauthn/server` or `py_webauthn`) rather than hand-rolling COSE/CBOR parsing, and bind every challenge to a single-use Redis `GETDEL` slot:

```typescript
import {
  verifyRegistrationResponse,
  verifyAuthenticationResponse,
} from "@simplewebauthn/server";

const RP_ID = "app.example.com";
const EXPECTED_ORIGINS = ["https://app.example.com"];

export async function finishPasskeyLogin(
  redis: RedisClient,
  sessionChallengeKey: string,
  responsePayload: AuthenticationResponseJSON,
  storedCred: StoredPasskey
) {
  // Atomically read & delete challenge so it can NEVER be replayed
  const expectedChallenge = await redis.getDel(sessionChallengeKey);
  if (!expectedChallenge) {
    throw new Error("Missing or expired WebAuthn challenge");
  }

  const verification = await verifyAuthenticationResponse({
    response: responsePayload,
    expectedChallenge,
    expectedOrigin: EXPECTED_ORIGINS,
    expectedRPID: RP_ID,
    requireUserVerification: true,
    credential: {
      id: storedCred.credentialId,
      publicKey: storedCred.publicKeyBytes,
      counter: storedCred.signCount,
      transports: storedCred.transports,
    },
  });

  if (!verification.verified) {
    throw new Error("WebAuthn signature verification failed");
  }

  return verification.authenticationInfo;
}
```

Handle `signCount` and backup-eligibility flags (`credentialBackedUp` / `BE` & `BS`) explicitly after verification so you catch cloned hardware tokens without breaking synced passkeys:

```typescript
export function evaluateCounter(
  previousCount: number,
  newCount: number,
  isBackedUp: boolean
): "ok" | "suspicious_clone" {
  // Synced passkeys commonly report 0 on every assertion
  if (isBackedUp && previousCount === 0 && newCount === 0) {
    return "ok";
  }
  // If a hardware-bound authenticator previously incremented, a non-increasing counter signals cloning
  if (previousCount > 0 && newCount <= previousCount) {
    return "suspicious_clone";
  }
  return "ok";
}
```

---

## Verification, Virtual Authenticators & Telemetry

Test registration, UV rejection, and origin-mismatch rejection automatically in CI using Chrome DevTools Protocol (CDP) virtual authenticators in Playwright:

```typescript
const cdp = await page.context().newCDPSession(page);
await cdp.send("WebAuthn.enable");
await cdp.send("WebAuthn.addVirtualAuthenticator", {
  options: {
    protocol: "ctap2",
    transport: "internal",
    hasResidentKey: true,
    hasUserVerification: true,
    isUserVerified: true,
  },
});
```

Emit structured audit telemetry on every registration and login—recording `aaguid`, `userVerified`, `credentialDeviceType` (`singleDevice` vs `multiDevice`), `signCount`, and origin failures—so security teams spot anomalous downgrades or spoofed-origin attempts early.

---

## Production Rollout Checklist

- Consume challenges atomically from a short-TTL server store (`GETDEL` in Redis) and reject reused or missing challenges.
- Enforce exact `expectedOrigin` (`https://`) and `expectedRPID` matches in every verification call.
- Require `userVerified: true` (`UV`) for initial sign-in and step-up authorization (payouts, email changes, API key creation).
- Support multi-passkey enrollment per user and gate account recovery behind identity-verified or phishing-resistant fallback policies—never silent SMS downgrade.
- Automate negative WebAuthn tests (wrong origin, replayed challenge, `isUserVerified: false`) in CI using CDP virtual authenticators.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
