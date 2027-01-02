---
title: "CTF Field Lab — Writing Automated Security Regression Tests in CI"
description: "Turning resolved CTF & AppSec lessons into fast automated pytest/Playwright security checks covering headers, auth boundaries, and dependency hygiene."
pubDate: "2026-05-24"
slug: "ctf-lab-automated-security-regression-testing"
category: "Web"
series: "ctf-labs"
seriesOrder: 9
difficulty: "Beginner"
tags: ["ctf-labs", "automation", "cicd-security", "api-security", "web", "xss"]
featured: false
comments: true
readingTime: 5
---

Fixing an authorization bypass or XSS bug on Friday afternoon is only half the job. Three months later, someone adds a `/api/v2/invoices/{id}` route, refactors an ingress rule, or swaps out a template helper for "rich text"—and the exact same bug slips right back into production because nothing in CI tested the negative case.

![Suisei Linux Intro](/assets/images/aboutme/suisei.gif)

Unit and integration suites almost always verify the *happy path* (`alice` can read `alice`'s invoice). Turning CTF bug classes into fast, deterministic CI checks closes that gap before code ever leaves a pull request.

---

## How Security Regressions Sneak Back In

In practice, vulnerabilities rarely reappear because someone deleted a security check on purpose. They return through routine refactoring:

- **Fail-open route groups:** Auth dependencies attached per handler instead of at the router group level leave newly added `/v2` endpoints completely unauthenticated.
- **Ingress header drift:** Reverse-proxy rewrites or CORS middleware updates silently drop `Content-Security-Policy` or `X-Content-Type-Options: nosniff`.
- **Cookie flag omissions:** A rewritten login or token-refresh endpoint forgets `HttpOnly` or `SameSite=Lax`, reopening XSS token theft or CSRF.
- **Client-side DOM sinks:** Server templates stay auto-escaped, while a frontend helper passes `location.search` directly into `element.innerHTML`.

A layered CI pipeline catches each failure class at the cheapest stage possible:

```text
  Pull Request
       │
       ├──▶ [1] Semgrep AST Rules (<5s)     ──▶ Blocks unsafe sinks (Markup, raw SQL)
       ├──▶ [2] pytest + TestClient (<5s)    ──▶ Asserts 401/403/404, headers, cookies
       ├──▶ [3] Playwright DOM Check (<15s)  ──▶ Fires real browser XSS / CSP probes
       └──▶ [4] pip-audit --strict           ──▶ Flags vulnerable pinned packages
```

---

## Encoding Authorization Matrices & Header Invariants in `pytest`

Whenever you patch an Insecure Direct Object Reference (IDOR) or missing role check, test **three identities** against the route: anonymous (`None`), regular user (`alice`), and a second tenant (`bob`). Using FastAPI's `TestClient` (or Django/Flask's built-in test client) runs the full ASGI/WSGI middleware stack in memory with zero network flakiness.

Notice two defensive details below: parametrize sensitive admin paths so adding an endpoint without protection fails immediately, and accept `403` or `404` on cross-tenant lookups (`404` prevents callers from enumerating whether `bob_invoice_id` exists at all):

```python
# tests/security/test_authz_and_headers.py
import pytest
from app.main import app
from fastapi.testclient import TestClient

client = TestClient(app)


@pytest.mark.parametrize("path", ["/api/admin/audit-log", "/api/admin/users"])
def test_admin_routes_reject_unauthenticated_and_standard_users(alice_headers, path):
    assert client.get(path).status_code == 401
    assert client.get(path, headers=alice_headers).status_code == 403


def test_invoice_idor_blocked_across_tenants(alice_headers, bob_invoice_id):
    resp = client.get(f"/api/invoices/{bob_invoice_id}", headers=alice_headers)
    assert resp.status_code in (403, 404)


def test_baseline_security_headers_and_cookie_flags():
    home = client.get("/")
    assert home.headers.get("X-Content-Type-Options") == "nosniff"
    assert home.headers.get("X-Frame-Options") == "DENY"
    csp = home.headers.get("Content-Security-Policy", "")
    assert "default-src 'self'" in csp
    assert "object-src 'none'" in csp

    login = client.post("/auth/login", json={"username": "alice", "password": "demo-lab-password"})
    set_cookie = login.headers.get("set-cookie", "").lower()
    assert "httponly" in set_cookie and "samesite=lax" in set_cookie
```

On authenticated JSON API responses, add `assert resp.headers.get("Cache-Control") == "no-store"` as well so shared CDN proxies or browser disk caches never retain another user's private payload. Keep your test fixtures (`alice_headers`, `bob_invoice_id`) seeded cleanly per test function using transactional rollbacks or an ephemeral SQLite database—shared mutable fixtures across tests create false positives whenever test execution order changes.

If your application handles login redirects (`?next=/dashboard`), include a one-line regression test verifying that external URLs like `?next=https://evil.example` or scheme-relative paths like `?next=//evil.example` are rejected or stripped to a relative path. Open redirects take three lines to check and frequently reappear when someone swaps a hand-rolled validator for a naive `urlparse()` call that forgets empty-scheme `//host` URLs.

---

## Catching DOM XSS Where Server Tests Are Blind

Checking `assert "<script>" not in resp.text` only validates server-side HTML responses. If a client script reads `new URLSearchParams(window.location.search).get("q")` and writes it to `innerHTML`, the raw HTTP response looks clean while the browser still executes attacker JavaScript.

One subtle HTML5 rule catches beginners off guard: **browsers intentionally ignore `<script>` tags injected via `innerHTML`**. Testing only `<script>alert(1)</script>` gives a false pass on DOM XSS sinks! Always probe with an event-handler payload such as `<img src=x onerror=...>` or `<svg onload=...>` inside a real headless browser via **Playwright**:

```python
# tests/security/test_xss_regression.py
def test_search_page_escapes_script_payload(page, live_server_url):
    dialogs = []
    page.on("dialog", lambda dialog: (dialogs.append(dialog.message), dialog.dismiss()))

    xss_probe = "<img src=x onerror=alert('xss-regression')>"
    page.goto(f"{live_server_url}/search?q={xss_probe}", wait_until="networkidle")

    assert dialogs == [], f"Unexpected JS alert triggered: {dialogs}"
    # Confirm payload rendered safely as escaped text, not injected markup
    assert page.locator("img[src='x']").count() == 0
    assert xss_probe in page.locator("#search-summary").inner_text()
```

Listening to `dialog` events alongside inspecting the rendered DOM proves two controls at once: template or JavaScript escaping rendered the tag as harmless text, and if escaping ever broke, `Content-Security-Policy` blocked inline event-handler execution anyway. You can also hook `page.on("pageerror", ...)` or listen for `securitypolicyviolation` events in browser tests to catch unexpected CSP violations introduced by legitimate frontend changes before they break users in production.

---

## AST Pattern Gates with Semgrep & Dependency Hygiene

Runtime suites verify specific endpoints, while lightweight static analysis with **Semgrep** blocks hazardous APIs across every file in the repo. Unlike `grep`, Semgrep parses the language Abstract Syntax Tree (AST), so it still catches `from markupsafe import Markup as M; M(user_html)` or multiline formatting calls—while `pattern-not` cleanly exempts safe static string literals. Note that formatted strings such as `Markup(f"<b>{name}</b>")` are *not* constant literals in the AST, so Semgrep still flags them accurately:

```yaml
# .semgrep/no-unsafe-markup.yml
rules:
  - id: python-unsafe-html-markup
    patterns:
      - pattern: markupsafe.Markup($ARG)
      - pattern-not: markupsafe.Markup("...")
    message: "Avoid wrapping dynamic variables in Markup(); use auto-escaped templates."
    languages: [python]
    severity: ERROR
```

Wire `pytest`, `semgrep`, and `pip-audit --strict` together in GitHub Actions so pull requests validate runtime authorization, AST sinks, and known dependency CVEs on every commit. Using `--strict` makes `pip-audit` exit non-zero on unresolvable or unpinned dependencies rather than silently skipping them:

```yaml
# .github/workflows/security-regression.yml
name: Security Regression Suite
on: [pull_request]
jobs:
  verify:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with:
          python-version: "3.12"
      - run: pip install -r requirements-dev.txt
      - run: pytest -v tests/security/
      - run: semgrep --config .semgrep/ --error src/
      - run: pip-audit --strict
```

A clean run completes fast enough that engineers don't look for ways to bypass it:

```text
$ pytest -v tests/security/ && semgrep --config .semgrep/ --error src/
tests/security/test_authz_and_headers.py::test_admin_routes_reject_unauthenticated_and_standard_users[/api/admin/audit-log] PASSED [ 20%]
tests/security/test_authz_and_headers.py::test_admin_routes_reject_unauthenticated_and_standard_users[/api/admin/users] PASSED     [ 40%]
tests/security/test_authz_and_headers.py::test_invoice_idor_blocked_across_tenants PASSED                                          [ 60%]
tests/security/test_authz_and_headers.py::test_baseline_security_headers_and_cookie_flags PASSED                                   [ 80%]
tests/security/test_xss_regression.py::test_search_page_escapes_script_payload PASSED                                             [100%]
Ran 1 rule on 18 files: 0 findings.
```

---

## CI Hardening & Long-Term Maintenance Notes

- **Lock every fixed bug in `tests/security/`:** Every resolved IDOR, open redirect, SSRF, or XSS finding earns a permanent regression test referencing the original ticket or CTF lesson.
- **Avoid brittle CI traps:** Use deterministic Playwright locators instead of `time.sleep()`, keep test fixtures isolated per test run, and pin third-party GitHub Actions to tagged releases or commit SHAs.
- **Centralize authorization defaults:** Enforce authentication in router/middleware configuration so new endpoints fail closed (`401`/`403`) by default rather than relying on every developer remembering a decorator.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/ringo.gif)
