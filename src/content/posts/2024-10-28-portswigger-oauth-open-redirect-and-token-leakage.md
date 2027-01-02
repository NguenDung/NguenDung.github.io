---
title: "PortSwigger — OAuth Redirect Validation: Eliminating Implicit Flow & Wildcards"
description: "Using Authorization Code + PKCE and exact string comparison for redirect_uri — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-01-16"
slug: "portswigger-oauth-open-redirect-and-token-leakage"
category: "Web"
series: "portswigger"
seriesOrder: 25
difficulty: "Advanced"
tags: ["portswigger", "web", "oauth2", "auth-bypass"]
officialUrl: "https://portswigger.net/web-security"
featured: false
comments: true
readingTime: 7
---

HTTP `302` redirects never send URL fragments (`#...`) over the wire, which leads many developers to assume that `#access_token=...` stays safely trapped on the client callback page. The WHATWG Fetch Standard does the exact opposite: when a response redirects without specifying a new fragment in its `Location` header, the browser **carries the existing fragment forward** to the final destination. Pair **OAuth Implicit Flow (`response_type=token`)** with a permissive wildcard `redirect_uri`—or a single open redirect anywhere on the allowed origin—and a victim's browser will hand their live bearer token straight to an attacker's JavaScript.

![Suisei Intro](/assets/images/advice/suihi.gif)

---

## The Browser Fragment Spec Meets Wildcard Redirects

Back when browsers lacked mature CORS support on `/token` endpoints, single-page apps relied on **Implicit Flow** (`response_type=token` or `id_token token`), where the authorization server drops the `access_token` directly into the redirect URL's `#` fragment instead of issuing a one-time `code` for back-channel exchange.

```text
Victim Browser             IdP (/oauth/authorize)          Client (/legacy-redir)       Attacker (/sink)
──────────────             ──────────────────────          ──────────────────────       ────────────────
1. GET ?response_type=token
       &redirect_uri=.../legacy-redir?target=https://attacker/sink
       ───────────────────▶ 2. Matches wildcard
                               https://app.example/*
                            3. 302 Location: .../legacy-redir?target=...#access_token=ya29...
       ◀──────────────────────────────────────────────────
4. Follows /legacy-redir (fragment kept locally in browser) ──▶ 5. 302 Location: https://attacker/sink
       ◀────────────────────────────────────────────────────────── (no fragment on Location header!)
6. Fetch spec re-attaches #access_token=ya29... to final URL ──────────────────────────▶ 7. JS reads
                                                                                            location.hash!
```

Three weaknesses stack together here:
- **Fragment persistence across redirects:** Because `Referrer-Policy` only governs the `Referer` header, it does not stop the browser from attaching `#access_token=...` to `window.location.hash` on the final redirect hop. Note the contrast with Authorization Code flow: `?code=...` sits in the query string rather than the fragment, so while `302` hops don't automatically copy `?code=...` to a third-party `Location`, any external image/script loaded *on* the callback page can leak `?code=` via `Referer` unless `Referrer-Policy: no-referrer` is set.
- **Wildcard and prefix matching:** Registering `https://*.example.com/*` or `https://app.example.com/*` turns every forgotten `/logout?next=`, legacy bounce endpoint, XSS sink, or dangling subdomain CNAME into a token exfiltration bridge.
- **Long-lived secrets in browser history and third-party scripts:** Any analytics or tag-manager script running on the landing page can read `window.location.hash` directly, and the token lingers in browser history or local diagnostic logs.

For all of these reasons, **RFC 9700 (OAuth 2.0 Security Best Current Practice)** deprecates the Implicit grant outright and requires **Authorization Code + PKCE** for browser apps alongside exact `redirect_uri` string matching.

---

## Subtle Redirect-URI Parser Exploits Beyond Simple Wildcards

Even teams that think they disabled wildcards routinely leave subtle URI validation bugs in custom authorization servers or gateway plugins:

```http
# 1. Naive substring / prefix check ("startsWith('https://app.example.internal')")
redirect_uri=https://app.example.internal.collector.invalid/cb

# 2. Userinfo authority confusion (parser A sees host=app.example.internal, browser connects to collector.invalid)
redirect_uri=https://app.example.internal@collector.invalid/cb

# 3. Path traversal on an origin-only check ("url.origin === 'https://app.example.internal'")
redirect_uri=https://app.example.internal/auth/callback/../../legacy-redir?target=https://collector.invalid/sink

# 4. Trailing-dot DNS or port discrepancy ("url.hostname" vs raw string)
redirect_uri=https://app.example.internal./auth/callback
```

Look closely at case 3: even with **Authorization Code** flow (without Implicit), a weak prefix check like `https://app.example.internal/auth/*` lets an attacker bounce `?code=...` through `/auth/callback/../../legacy-redir?target=https://collector.invalid/sink`, leaking the authorization `code` in the `Referer` header or query string if PKCE is missing or optional.

Also remember that `redirect_uri` is rarely the *only* redirect parameter on an OAuth/OIDC provider. Audit `post_logout_redirect_uri` on `/oauth/logout`, `next=` / `returnTo=` parameters on login wrappers, and error-redirect pages too—if any of them allows off-origin redirects or wildcard subdomains, an attacker can chain them straight after an IdP hop. And if a client registers `https://app.example.internal/` (root path) and embeds third-party widgets on the homepage, any `code` in `?code=...` is readable by third-party scripts via `location.search`. Always bind `redirect_uri` to a dedicated, minimal `/oauth/callback` route with zero third-party scripts.

---

## Replacing Implicit Flow With Authorization Code + PKCE (`S256`)

Closing the entire vulnerability class takes coordinated changes on both sides:

1. **Identity Provider:** Disable `implicit` (`token`, `id_token token`) globally, require PKCE (`code_challenge_method=S256`, rejecting `plain` which leaks the raw verifier if the initial `/authorize` request is observed), enforce byte-for-byte exact comparison on `redirect_uri` (excluding only dynamic ports on `127.0.0.1` / `[::1]` for native loopback apps per RFC 8252), and include `iss` in authorization responses per **RFC 9207** to block IdP mix-up attacks. On `/oauth/token`, enforce single-use authorization codes with constant-time verifier verification, and revoke previously issued tokens if a `code` is ever presented twice (RFC 6749 §4.1.2).
2. **Browser SPA (or BFF):** Keep the three OAuth/OIDC security tokens distinct in your implementation: `state` binds the login transaction to the user's browser session against CSRF, `nonce` (in OIDC) binds the resulting ID token to the client session against replay, and `code_verifier` binds the authorization `code` to the client instance that initiated the flow. Generate a 48-byte CSPRNG `code_verifier`, hash it with Web Crypto `SHA-256`, and exchange the `code` over `POST /oauth/token` so tokens never touch URLs. Where your architecture allows a **Backend-for-Frontend (BFF)** proxy, keep access and refresh tokens server-side behind `HttpOnly; SameSite=Lax; Secure` cookies so browser JavaScript never holds bearer tokens at all.

```typescript
// Browser SPA helper: Authorization Code + PKCE (S256) replacing Implicit Flow
function toBase64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

export async function startPkceLogin(authEndpoint: string, clientId: string, redirectUri: string) {
  const verifierBytes = crypto.getRandomValues(new Uint8Array(48));
  const codeVerifier = toBase64Url(verifierBytes);
  const state = toBase64Url(crypto.getRandomValues(new Uint8Array(24)));

  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(codeVerifier));
  const codeChallenge = toBase64Url(new Uint8Array(digest));

  sessionStorage.setItem("pkce_verifier", codeVerifier);
  sessionStorage.setItem("oauth_state", state);

  const params = new URLSearchParams({
    client_id: clientId,
    response_type: "code",
    redirect_uri: redirectUri, // Must match exact IdP registration byte-for-byte
    scope: "openid profile",
    state,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
  });

  window.location.assign(`${authEndpoint}?${params.toString()}`);
}
```

Even if a bug elsewhere leaked the authorization `code`, the `/oauth/token` endpoint rejects any redemption attempt without the matching `codeVerifier` held in `sessionStorage`.

Two server-side checks at `/oauth/token` reinforce this flow when legacy clients still exist alongside PKCE apps:

- **Exact `redirect_uri` binding on token exchange (RFC 6749 §4.1.3):** Whenever `redirect_uri` was sent in the `/authorize` request, the client *must* supply the exact same string to `/oauth/token`, and the authorization server must verify byte-for-byte equality against the value bound to that `code`. Otherwise an attacker who tricks a multi-tenant client into issuing a `code` for one registered callback could redeem it through another client context.
- **Keep `response_mode=form_post` scoped intentionally:** Some OIDC providers offer `response_mode=form_post` (returning `code` or `id_token` inside an auto-submitted HTML form `POST`) to keep parameters out of browser history and `Referer` headers. That helps against URL-bar leaks, yet it still requires strict exact `redirect_uri` matching—because redirecting to an attacker-controlled page via an open redirect simply `POST`s the payload into attacker territory instead.

---

## Automated IdP Registry Audits and Edge Redirect Checks

In real environments, legacy OAuth client registrations sit in IdP configs for years. Start with a quick `curl` + `jq` check against your OIDC discovery metadata to verify whether `token` or `id_token token` is still advertised server-wide:

```bash
curl -fsS "https://idp.example.internal/.well-known/openid-configuration" \
  | jq '{response_types_supported, grant_types_supported, code_challenge_methods_supported}'
```

Then run a CI policy gate over exported client registrations so nobody re-enables `implicit`, wildcards, or `plain` PKCE:

```python
from urllib.parse import urlparse

def validate_client_registration(client: dict) -> list[str]:
    violations: list[str] = []
    cid = client["client_id"]
    grants = set(client.get("grant_types", []))
    resp_types = set(client.get("response_types", []))

    if "implicit" in grants or any("token" in rt.split() for rt in resp_types):
        violations.append(f"{cid}: implicit/token response_type must be disabled")

    if client.get("require_pkce") is not True:
        violations.append(f"{cid}: PKCE (S256) must be mandatory")

    for uri in client.get("redirect_uris", []):
        if "*" in uri:
            violations.append(f"{cid}: wildcard forbidden in {uri}")
            continue
        parsed = urlparse(uri)
        is_loopback = parsed.hostname in ("127.0.0.1", "::1")
        if parsed.scheme != "https" and not (parsed.scheme == "http" and is_loopback):
            violations.append(f"{cid}: non-HTTPS redirect {uri}")
        if parsed.fragment or parsed.username or parsed.password:
            violations.append(f"{cid}: fragment/userinfo forbidden in {uri}")
        if "/../" in parsed.path or parsed.path.endswith("/.."):
            violations.append(f"{cid}: dot-segment forbidden in {uri}")

    return violations

sample_clients = [
    {"client_id": "spa-legacy", "grant_types": ["implicit"], "response_types": ["token"], "require_pkce": False, "redirect_uris": ["https://*.example.internal/*"]},
    {"client_id": "spa-v2", "grant_types": ["authorization_code"], "response_types": ["code"], "require_pkce": True, "redirect_uris": ["https://app.example.internal/oauth/callback"]},
]

for c in sample_clients:
    issues = validate_client_registration(c)
    print(c["client_id"], "->", issues or ["OK"])
```

```text
spa-legacy -> ['spa-legacy: implicit/token response_type must be disabled', 'spa-legacy: PKCE (S256) must be mandatory', 'spa-legacy: wildcard forbidden in https://*.example.internal/*']
spa-v2 -> ['OK']
```

---

## Production Hardening and Detection Signals

- **Enforce exact string equality on `redirect_uri`:** Never normalize dot-segments or perform prefix/glob matching at authorization time; compare against the pre-registered callback URLs directly, and return a static error page on mismatch rather than redirecting anywhere.
- **Isolate callback pages:** Serve `/oauth/callback` with `Referrer-Policy: no-referrer`, `Cache-Control: no-store`, and a tight Content Security Policy (`script-src 'self'`) so third-party widgets or proxies cannot read `code` or `state` from `window.location`.
- **Stage Implicit deprecation with telemetry and cleanup:** Query IdP audit logs for `response_type=token` or `id_token token` over 30 days to identify straggler SPAs, migrate them to PKCE `S256`, and then disable Implicit server-wide. If you uncover an active wildcard or open-redirect exploitation path in production, revoke outstanding access and refresh tokens for the affected `client_id` immediately alongside removing the wildcard registration, and alert on `invalid_redirect_uri` and `unsupported_response_type` bursts in IdP logs.

---

## Thanks for reading!

Keep your tokens out of URL fragments and your redirect allowlists exact — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/narnia/sui.gif)
