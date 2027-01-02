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
readingTime: 4
---

Yahallo! **SuiiKawaii** here! 🧪✨ Winning a web CTF challenge teaches you how an exploit works once, but in real engineering teams the bigger win is making sure that exact bug can *never* sneak back in after a refactor. In this beginner-friendly field lab, we turn classic web CTF bugs—broken authorization, missing security headers, cookie misconfigurations, and unsafe HTML rendering—into fast, automated CI regression tests.

![Suisei Linux Intro](/assets/images/aboutme/suisei.gif)

---

## Why CTF Bugs Come Back as Production Regressions

Most web vulnerabilities do not reappear because someone intentionally deletes security controls. Instead, they return quietly during routine feature work:
- A developer adds a new `/api/v2/invoices/{id}` endpoint and forgets the object-ownership check already enforced on `/api/v1/`.
- An ingress or reverse-proxy config refactor drops `Content-Security-Policy` or `X-Content-Type-Options: nosniff` headers.
- A login handler issues session cookies without `HttpOnly` or `SameSite=Lax`, exposing tokens to XSS or CSRF.
- A template helper switches to raw HTML interpolation for "rich formatting," reintroducing reflected XSS.

Automated security regression tests catch these mistakes in seconds inside pull requests—long before vulnerable code ever reaches staging or production.

---

## Testing Auth Boundaries, Cookies, and Headers with pytest

Whenever you fix an Insecure Direct Object Reference (IDOR) or missing role check, encode a negative test covering **three identities**: unauthenticated, standard user (`alice`), and a second tenant user (`bob`). Using FastAPI's `TestClient` (or Flask's built-in test client), these assertions run completely in memory with zero network flakiness:

```python
# tests/security/test_authz_and_headers.py
from app.main import app
from fastapi.testclient import TestClient

client = TestClient(app)


def test_admin_route_rejects_unauthenticated_and_standard_users(alice_headers):
    anon = client.get("/api/admin/audit-log")
    assert anon.status_code == 401

    regular = client.get("/api/admin/audit-log", headers=alice_headers)
    assert regular.status_code == 403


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

---

## Verifying DOM Escaping via Playwright

Header assertions confirm server behavior, while a lightweight headless browser test with **Playwright** verifies how the DOM actually renders untrusted query parameters—catching client-side DOM XSS sinks such as `innerHTML` that unit tests never exercise:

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

Because Playwright listens for any `dialog` event and inspects the rendered DOM directly, it proves that templating auto-escaping and CSP work together end-to-end.

---

## Custom Semgrep Rules & CI Pipeline Integration

Alongside runtime tests, add lightweight static rules (such as **Semgrep**) to flag dangerous sinks before tests even execute. For example, catching unsafe `Markup(...)` calls with dynamic arguments in Python/Jinja2:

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

Pair that with dependency auditing (`pip-audit`) in GitHub Actions so every pull request validates runtime boundaries, static patterns, and known CVEs together:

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

A clean CI run finishes in seconds and gives reviewers immediate confidence:

```text
$ pytest -v tests/security/ && semgrep --config .semgrep/ --error src/
tests/security/test_authz_and_headers.py::test_admin_route_rejects_unauthenticated_and_standard_users PASSED [ 25%]
tests/security/test_authz_and_headers.py::test_invoice_idor_blocked_across_tenants PASSED             [ 50%]
tests/security/test_authz_and_headers.py::test_baseline_security_headers_and_cookie_flags PASSED      [ 75%]
tests/security/test_xss_regression.py::test_search_page_escapes_script_payload PASSED                [100%]
Ran 1 rule on 18 files: 0 findings.
```

---

## Starter CI Security Checklist

- **Pair every fixed bug with a regression test:** If an IDOR, open redirect, or XSS payload ever worked once, keep its proof-of-concept string permanently in `tests/security/`.
- **Assert negative authorization cases:** Always verify both `401` (unauthenticated) and `403`/`404` (cross-user access) on every new endpoint.
- **Combine dynamic tests with static & dependency checks:** Fast `pytest` checks + targeted Semgrep rules + `pip-audit` catch regressions from multiple angles without slowing down PRs.

Happy building and **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/ringo.gif)
