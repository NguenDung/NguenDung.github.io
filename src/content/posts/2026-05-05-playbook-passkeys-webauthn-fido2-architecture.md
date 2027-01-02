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
readingTime: 6
---

Watch an Adversary-in-the-Middle (AitM) reverse proxy intercept a login flow in a lab and one limitation jumps out immediately: passwords and 6-digit TOTP codes sail straight through the proxy to the real identity provider, along with the freshly minted session cookie. Swap in a **WebAuthn / FIDO2 passkey**, and the same proxy hits a brick wall. The browser refuses to hand over a credential scoped to `app.example.com` while the address bar reads `app-example-login.com`—and even if tricked into signing, the signed `origin` field exposes the phishing domain on verification.

Passkeys eliminate shared secrets by binding asymmetric signatures to the browser's TLS origin, yet weak server-side verification reintroduces replay, counter, and account-recovery bugs.

![Suisei Intro](/assets/images/wsl/hi.gif)

---

## Inside the WebAuthn Signing Pipeline

When `navigator.credentials.create()` runs, the authenticator creates a fresh key pair (most commonly ECDSA P-256 `alg: -7` or Ed25519 `alg: -8`) bound to the Relying Party ID (`rp.id`, e.g., `app.example.com`). Only the `credentialId` and COSE-encoded public key are returned to the server; the private key never leaves the authenticator or its encrypted OS keychain sync fabric.

During authentication (`navigator.credentials.get()`), the browser constructs `clientDataJSON` using the **true top-level origin** from the address bar, hashes it with SHA-256, and passes it to the authenticator over CTAP2:

```text
  Browser Address Bar (https://app.example.com)
        │
        ├──► clientDataJSON = {"type":"webauthn.get","challenge":...,"origin":"https://app.example.com"}
        │          │
        │          ▼ SHA-256 (32 bytes)
        │    clientDataHash ──────────────────────┐
        │                                         ▼
  Authenticator ──► authenticatorData       [ ECDSA / Ed25519 Sign ] ──► assertion.signature
                    ├─ rpIdHash (32 B)
                    ├─ flags (1 B: UP|UV|BE|BS|AT|ED)
                    └─ signCount (4 B big-endian)
```

Notice the exact byte layout the server must verify:
- **`rpIdHash` (bytes 0..31):** `SHA-256("app.example.com")`. Must match your configured `rpId`.
- **`flags` (byte 32):** Bitmask encoding **User Present** (`0x01`, `UP`), **User Verified** (`0x04`, `UV`), **Backup Eligibility** (`0x08`, `BE`), **Backup State** (`0x10`, `BS`), **Attested Credential Data** (`0x40`, `AT`), and **Extension Data** (`0x80`, `ED`).
- **`signCount` (bytes 33..36):** Big-endian `uint32` signature counter.

Because the signature covers `authenticatorData || sha256(clientDataJSON)`, an attacker cannot tamper with the challenge, swap the `rpId`, or strip the `UV` bit without invalidating the cryptographic signature. On registration, your server also validates the attested **COSE public key** (`kty`, `alg`, `crv`, `x`, `y`) and verifies that `alg` belongs to your strict allowlist (such as `-7` for ES256 and `-8` for EdDSA, avoiding legacy or unexpected algorithms). During authentication, check `clientDataJSON.type === "webauthn.get"` explicitly (and `"webauthn.create"` on registration) so cross-ceremony confusion is impossible.

---

## Where Real-World Integrations Break

Even when teams adopt a solid library instead of hand-rolling CBOR/COSE parsing, five implementation mistakes repeatedly undercut passkey security:

1. **Non-atomic challenge consumption:** Storing the random 32-byte `challenge` inside a stateless HMAC cookie—or reading it from Redis without deleting it first—allows an attacker who intercepts one assertion payload to replay it until the TTL expires.
2. **Ignoring the `UV` bit (`userVerification: "discouraged"`):** Accepting assertions where only `UP` (a simple tap) is set lets anyone with brief physical access to an unlocked laptop authenticate without biometric or PIN verification.
3. **Naïve `signCount` enforcement on synced passkeys:** Hardware security keys increment `signCount` on each signature to detect physical cloning. Cloud-synced passkeys (iCloud Keychain, Google Password Manager) routinely keep `signCount == 0` across devices because coordinating monotonic counters across offline phones causes race conditions. Rejecting `0` breaks legitimate multi-device logins.
4. **Over-broad `rpId` or permissive origin allowlists:** Accepting `http://` outside `localhost`, omitting `crossOrigin: false` checks, or setting `rpId` to a shared multi-tenant suffix lets sibling subdomains mint or trigger assertions.
5. **Phishable recovery downgrades:** Requiring passkeys for login while leaving SMS OTP or clickable magic-link password resets active reduces account security to the weakest recovery channel.

---

## Server Verification & Counter Logic

Use a vetted FIDO2 server library (`@simplewebauthn/server`, `py_webauthn`, or `go-webauthn`), consume challenges atomically with Redis `GETDEL`, and store the `BE` (`credentialBackedUp`) flag alongside the public key:

```typescript
import {
  verifyAuthenticationResponse,
  type AuthenticationResponseJSON,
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

Evaluate `signCount` separately using the backup flags (`BE` / `BS`) so you flag hardware cloning without breaking cloud-synced credentials:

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

Watch three subtle edge cases during rollout:
- **Account enumeration via `allowCredentials`:** Returning a user's `credentialId` list on an unauthenticated email-lookup endpoint reveals whether that email has an account. Prefer **discoverable credentials** (`residentKey: "required"`) with empty `allowCredentials` (conditional UI / passkey autofill) so `userHandle` arrives inside the signed assertion instead.
- **Cross-origin iframe assertions:** If an embedded third-party checkout or payment widget calls WebAuthn inside an `<iframe>`, the browser requires `allow="publickey-credentials-get *"` on the frame and sets `crossOrigin: true` inside `clientDataJSON`. Always reject `crossOrigin: true` on your primary authentication endpoints unless you intentionally operate a dedicated cross-origin federation architecture.
- **Domain migrations and Related Origin Requests:** If you serve users across multiple brand domains such as `login.example.com` and `app.example.net`, serve WebAuthn's `.well-known/webauthn` Related Origin Requests JSON manifest rather than relaxing `expectedOrigin` or setting `rpId` to a broad multi-tenant suffix.

---

## Inspecting Raw Assertions & Automated CI Tests

During debugging, you can decode `authenticatorData` and `clientDataJSON` directly from a captured assertion in Python to confirm `rpIdHash`, `UV`, and `BE` flags match expectations:

```python
import base64, hashlib, json, struct

def b64u_decode(data: str) -> bytes:
    return base64.urlsafe_b64decode(data + "=" * (-len(data) % 4))

def inspect_assertion(client_data_b64: str, auth_data_b64: str, expected_rpid: str) -> None:
    cd = json.loads(b64u_decode(client_data_b64))
    ad = b64u_decode(auth_data_b64)
    rp_hash, flags, sign_count = struct.unpack(">32sBI", ad[:37])
    print("Origin:", cd["origin"], "CrossOrigin:", cd.get("crossOrigin"))
    print("RP ID hash matches:", rp_hash == hashlib.sha256(expected_rpid.encode()).digest())
    print(f"Flags=0x{flags:02x} (UP={bool(flags&1)} UV={bool(flags&4)} BE={bool(flags&8)} BS={bool(flags&16)})")
    print("signCount:", sign_count)
```

In CI, exercise both happy paths and negative security invariants using Chrome DevTools Protocol (CDP) virtual authenticators in Playwright—specifically testing replayed challenges, `isUserVerified: false`, and spoofed `origin` headers. You can also run a quick `curl` regression against your assertion endpoint with a captured payload: the first POST returns `200 OK`, and an immediate replay of the exact same JSON body must fail with `400` or `401` because Redis already popped the challenge:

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

---

## Production Telemetry & Rollout Hardening

Log structured WebAuthn verification telemetry (`aaguid`, `userVerified`, `credentialDeviceType`, `credentialBackedUp`, `signCount`, and failure reason) on every assertion. Alert your SOC when a single account generates a `suspicious_clone` counter event, repeated `origin_mismatch` errors (an active phishing proxy targeting your users), or a sudden switch from a hardware `aaguid` to an email/SMS recovery flow.

- **Atomic single-use challenges:** Read and delete challenges via Redis `GETDEL` with a 120–300 second TTL.
- **Strict origin & RP binding:** Pin `expectedOrigin` to exact `https://` origins and enforce `requireUserVerification: true` for sign-in and sensitive step-up actions.
- **Multi-passkey enrollment & strong recovery:** Let users register at least two passkeys (e.g., phone + laptop or hardware key) and require identity proofing or backup hardware keys for recovery instead of silent SMS fallback.
- **Attestation policy by risk tier:** Use `attestation: "none"` for consumer passkeys, and enforce FIDO Metadata Service (MDS3) AAGUID allowlists only when compliance requires hardware-bound enterprise tokens.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
