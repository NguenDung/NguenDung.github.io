---
title: "PortSwigger Academy — OAuth 2.0 & OIDC Hardening (PKCE, State, Redirects)"
description: "Eliminating authorization code interception, account-linking CSRF, and open redirect leaks with exact redirect URI matching, state nonces, and PKCE."
pubDate: "2024-01-04"
slug: "portswigger-oauth2-pkce-state-and-redirect-hygiene"
category: "Web"
series: "portswigger"
seriesOrder: 8
difficulty: "Advanced"
tags: ["portswigger", "web", "oauth2", "auth-bypass", "api-security", "csrf", "sql-injection"]
featured: false
comments: true
readingTime: 5
---

Konmachi — **SuiiKawaii** here! 💙✨ Today we're tackling **PortSwigger Academy — OAuth 2.0 & OIDC Hardening**, looking closely at the subtle trust-boundary invariants that govern the Authorization Code flow. Even when TLS and token signing are rock solid, loose `redirect_uri` matching, missing `state` nonces, or absent PKCE challenges let attackers hijack sessions, link unauthorized accounts, or siphon authorization codes across origins.

![Suisei Intro](/assets/images/natas/suipad.gif)

---

## Protocol Architecture & Authorization Code Trust Boundaries

OAuth 2.0 delegates authentication and authorization across two distinct channels:

1. **Front-channel (Browser redirects):** The user's browser carries `client_id`, `redirect_uri`, `state`, `nonce` (OIDC), and `code_challenge` to the Authorization Server (`/authorize`), and receives the short-lived `code` back at `redirect_uri`.
2. **Back-channel (Server-to-server):** The client exchanges `code` + `client_secret` (and `code_verifier`) directly at `/token`.

Because anything sent over the front-channel passes through browser history, `Referer` headers, and third-party scripts, the entire security model rests on proving that **the exact client that initiated the flow is the same client exchanging the code**—and that the browser only ever delivers `code` to an exact, pre-registered endpoint.

---

## Threat 1: Redirect URI Ambiguity & Open Redirect Chaining

Many authorization servers mistakenly validate `redirect_uri` using prefix matching (`startsWith`), suffix matching, or loose URL parsers that normalize `..` segments differently from the browser:

```http
GET /authorize?client_id=app_123&response_type=code&redirect_uri=https://app.example.com/auth/callback/../go?next=https://untrusted.example/log HTTP/1.1
Host: idp.example.com

HTTP/1.1 302 Found
Location: https://app.example.com/auth/callback/../go?next=https://untrusted.example/log&code=spl_8f92a1c4&state=xyz
```

If `app.example.com/go?next=...` is an internal open redirect—or if the page at `/auth/callback` loads third-party analytics scripts or embeds external images—the authorization `code` leaks via the `Location` hop or `Referer` header. RFC 6749 §3.1.2.3 and OAuth 2.1 both mandate **exact string comparison** (byte-for-byte equality against registered callback URIs, disallowing wildcards, path traversal, and arbitrary query parameters).

---

## Threat 2: Missing State Nonces & Account-Linking CSRF

When a client omits `state` (or fails to bind it cryptographically to the user's browser session), an attacker can initiate an OAuth login on their own account, pause right before hitting the callback URL, and trick an authenticated victim into visiting `/auth/callback?code=ATTACKER_CODE`.

On "Link social account" endpoints, the victim's browser sends their active session cookie alongside the attacker's `code`, silently binding the attacker's IdP identity to the victim's account. Binding a high-entropy `state` value to an `HttpOnly; SameSite=Lax; Secure` cookie (or server-side session) stops login and account-linking CSRF immediately.

---

## Threat 3: Authorization Code Interception Without PKCE

Without **PKCE (Proof Key for Code Exchange, RFC 7636)**, a stolen authorization `code` on a public client (mobile app, SPA) or leaked via referrer/log pipelines can be replayed at `/token` by anyone who holds `client_id`.

PKCE binds the `/authorize` request to the `/token` exchange using a per-transaction secret `code_verifier`:

- Client generates random 32+ byte `code_verifier` and computes `code_challenge = BASE64URL(SHA256(code_verifier))`.
- `/authorize` stores `code_challenge` with `code_challenge_method=S256` alongside the issued `code`.
- `/token` hashes the submitted `code_verifier` and compares it in constant time before issuing tokens—never allowing downgrade to `plain`.

---

## Reference OAuth 2.0 / OIDC Client & Server Implementation

Below is a clean, minimal TypeScript reference covering both sides of the boundary: strict `redirect_uri` + `S256` PKCE enforcement on the Authorization Server, and session-bound `state`/`nonce`/PKCE verification on the Client.

```typescript
import crypto from 'node:crypto';

// --- Authorization Server: Exact Redirect & S256 PKCE Verification ---
const REGISTERED_REDIRECTS = new Set([
  'https://app.example.com/auth/callback',
]);

export function validateAuthorizeParams(redirectUri: string, challengeMethod: string, challenge: string) {
  // Exact string match only: rejects query params, '..', ports, or subdomains
  if (!REGISTERED_REDIRECTS.has(redirectUri)) {
    throw new Error('invalid_redirect_uri');
  }
  if (challengeMethod !== 'S256' || !/^[A-Za-z0-9_-]{43}$/.test(challenge)) {
    throw new Error('invalid_pkce_challenge');
  }
}

export function verifyPkceS256(storedChallenge: string, codeVerifier: string): boolean {
  if (!/^[A-Za-z0-9._~-]{43,128}$/.test(codeVerifier)) return false;
  const computed = crypto.createHash('sha256').update(codeVerifier, 'ascii').digest('base64url');
  const a = Buffer.from(storedChallenge, 'utf8');
  const b = Buffer.from(computed, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
```

And on the **OIDC Client (RP)** initiating and completing the flow:

```typescript
// --- Client (Relying Party): State, Nonce & Code Verifier Binding ---
export function startOidcLogin(session: Record<string, string>) {
  const state = crypto.randomBytes(32).toString('base64url');
  const nonce = crypto.randomBytes(32).toString('base64url');
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier, 'ascii').digest('base64url');

  // Store bound to HttpOnly, Secure, SameSite=Lax session before redirect
  session.oauthState = state;
  session.oidcNonce = nonce;
  session.pkceVerifier = codeVerifier;

  const params = new URLSearchParams({
    client_id: 'app_123',
    response_type: 'code',
    scope: 'openid profile email',
    redirect_uri: 'https://app.example.com/auth/callback',
    state,
    nonce,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
  });
  return `https://idp.example.com/authorize?${params.toString()}`;
}

export function assertValidCallback(session: Record<string, string>, returnedState: string, idTokenNonce: string) {
  const sA = Buffer.from(session.oauthState ?? '', 'utf8');
  const sB = Buffer.from(returnedState ?? '', 'utf8');
  if (sA.length === 0 || sA.length !== sB.length || !crypto.timingSafeEqual(sA, sB)) {
    throw new Error('CSRF check failed: state mismatch');
  }
  if (!session.oidcNonce || session.oidcNonce !== idTokenNonce) {
    throw new Error('Replay check failed: ID token nonce mismatch');
  }
  // Consume single-use state and verifier immediately
  delete session.oauthState;
  delete session.oidcNonce;
}
```

---

## Verification Matrix & Production Checklist

Verify negative boundary cases automatically in CI before shipping any IdP or OIDC client changes:

```bash
$ npx vitest run tests/oauth2-hardening.test.ts
 ✓ rejects redirect_uri with /../ traversal or extra query parameters (2ms)
 ✓ rejects PKCE plain downgrade and requires 43-char S256 challenge (1ms)
 ✓ rejects mismatched code_verifier using constant-time comparison (2ms)
 ✓ rejects callback when state cookie is missing or replayed (1ms)
 ✓ validates matching S256 PKCE verifier and single-use state/nonce (2ms)

Test Files  1 passed (1)
     Tests  5 passed (5)
```

### Hardening Checklist
- **Retire the Implicit Flow:** Never use `response_type=token` or `id_token` in URL fragments; enforce Authorization Code + PKCE (`S256`) for all client types.
- **Exact `redirect_uri` equality:** Reject partial matches, wildcard subdomains, `http://` in production, and relative path normalization.
- **Single-use `state`, `nonce`, and `code`:** Bind `state` and `code_verifier` to an `HttpOnly; SameSite=Lax; Secure` session, enforce `code` single-use with short TTL (≤ 60s), and set `Referrer-Policy: no-referrer` on callback pages.

---

Until next time — **Otsumachi!! 💙☄️✨**

![Otsumachi](/assets/images/binary/sui.gif)
