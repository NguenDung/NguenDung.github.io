---
title: "HTB — Craft: Auditing Git History for Secrets & Hardening HashiCorp Vault"
description: "Avoiding eval() in REST APIs and auditing Vault SSH OTP role scopes — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2023-10-26"
slug: "htb-craft-gogs-secret-review-and-vault-otp"
category: "Web"
series: "hackthebox"
seriesOrder: 21
difficulty: "Intermediate"
tags: ["hackthebox", "web", "git", "api-security"]
officialUrl: "https://profile.hackthebox.com/profile/01a2bbfa-b13a-760c-942d-f93a41c479c3"
featured: false
comments: true
readingTime: 5
---

Konbanwa, **SuiiKawaii** here! ✨ **HTB — Craft** is one of my favorite boxes for illustrating how two everyday engineering shortcuts—committing secrets into a repository before "deleting" them and evaluating user-supplied JSON expressions with Python's `eval()`—compound into a full infrastructure compromise alongside overly permissive HashiCorp Vault SSH OTP roles. Let's walk through the inspection and remediation from a defensive engineering lens.

![Suisei Intro](/assets/images/picoctf/suisei-4.gif)

## Challenge Context & Service Topology

Craft models a small startup stack centered on a self-hosted **Gogs** Git server (`gogs.craft.htb`), a Python Flask REST API (`api.craft.htb`) managing craft-beer catalog records backed by MariaDB, and **HashiCorp Vault** issuing SSH One-Time Passwords (OTPs) for host administration. From an audit standpoint, the attack chain highlights three distinct trust-boundary breakdowns:

1. **Source-code provenance:** Credentials removed in a later commit remain permanently reachable in Git object history.
2. **Input evaluation:** An API validation endpoint passes an untrusted JSON field into `eval()` instead of a typed parser.
3. **Secret-engine scoping:** A Vault SSH OTP role permits generating root OTPs across broad IP ranges without user restrictions.

---

## Auditing Gogs Commit History for Leaked Credentials

Developers frequently realize a secret was committed accidentally and push a follow-up commit that strips the line or moves it to environment variables. Because Git is content-addressed and append-only by default, the previous blob remains intact inside `.git/objects` and in Gogs commit diffs.

During a source review of the `craft-api` repository, inspecting the full commit diff history quickly exposes hardcoded database and service-account credentials in an early test script:

```bash
$ git log --stat --oneline
4f19c2a (HEAD -> main) Remove temporary test credentials from dbtest.py
9a80e11 Add ABV validation check to /api/brew endpoint
2c74b03 Initial API commit with test script

$ git show 2c74b03 -- tests/dbtest.py
diff --git a/tests/dbtest.py b/tests/dbtest.py
--- /dev/null
+++ b/tests/dbtest.py
@@ -0,0 +1,9 @@
+import pymysql
+
+# TODO: move to Vault before prod
+conn = pymysql.connect(
+    host="127.0.0.1",
+    user="dinesh",
+    password="REDACTED_EXAMPLE_PASSWORD",
+    db="craft",
+)
```

Deleting a credential in commit `4f19c2a` does not revoke it. In real environments, any leaked secret—even in a private internal Gogs instance—must be **rotated immediately**, and Git history should be scrubbed with `git filter-repo` only *after* rotation, backed by pre-receive hooks or CI scanners such as `gitleaks`.

---

## Root Cause: Dynamic `eval()` in the Flask REST API

Inspecting `9a80e11` reveals why authenticated API access becomes arbitrary code execution. The `POST /api/brew` handler attempts to validate that a submitted `abv` (alcohol by volume) value is below `1.0` by building a string expression and passing it directly to Python's built-in `eval()`:

```python
# VULNERABLE PATTERN: arbitrary expression evaluation on JSON input
from flask import request, jsonify

def validate_brew_payload(payload: dict):
    # Intended to accept numeric values like "0.065" or "6.5 / 100"
    expr = f"{payload['abv']} > 1"
    if eval(expr):  # Unsafe: executes arbitrary Python expressions
        return jsonify({"error": "ABV exceeds maximum threshold"}), 400
```

Even with an authentication token required on `/api/brew`, `eval()` evaluates arbitrary Python bytecode in the Flask worker process's context, allowing an authenticated caller to inspect environment variables, read application configs, or interact with the local MariaDB socket. Even restricting `__builtins__` is notoriously bypassable via object-hierarchy gadgets (`().__class__.__mro__`).

The durable fix eliminates expression evaluation completely in favor of strict numeric parsing and schema validation:

```python
# HARDENED PATTERN: typed schema validation without eval()
from decimal import Decimal, InvalidOperation
from flask import request, jsonify

def parse_abv(raw_value: object) -> Decimal:
    if isinstance(raw_value, bool) or not isinstance(raw_value, (int, float, str)):
        raise ValueError("ABV must be a numeric value")
    try:
        abv = Decimal(str(raw_value))
    except InvalidOperation as exc:
        raise ValueError("Invalid decimal format for ABV") from exc
    if not (Decimal("0") <= abv <= Decimal("1")):
        raise ValueError("ABV must be between 0 and 1")
    return abv
```

---

## Reviewing HashiCorp Vault SSH OTP Role Boundaries

Once an auditor reaches the host environment or Vault configuration, Craft demonstrates a classic Vault misconfiguration: an overly broad **SSH Secrets Engine** OTP role. When Vault manages SSH access with one-time passwords, the security boundary depends on two controls:

- **Vault ACL policies** controlling *who* can call `ssh/creds/<role>`
- **Role attributes** (`default_user`, `allowed_users`, `cidr_list`) controlling *what* target user and CIDR block the minted OTP is valid for

```hcl
# Example audit check & tightened Vault SSH OTP role configuration
$ vault read ssh/roles/craft-ops
Key                     Value
---                     -----
allowed_users           root,gilfoyle,ebenezer
cidr_list               0.0.0.0/0
default_user            root
key_type                otp
port                    22

# Hardened role: restrict to non-root ops account and management subnet only
$ vault write ssh/roles/craft-ops \
    key_type=otp \
    default_user="craft-ops" \
    allowed_users="craft-ops" \
    cidr_list="10.10.10.0/24" \
    port=22
Success! Data written to: ssh/roles/craft-ops
```

Granting `allowed_users=root` with `cidr_list=0.0.0.0/0` allows any identity holding `update` permission on `ssh/creds/craft-ops` to mint a root SSH OTP for any host wired to that Vault PAM helper. Replacing OTP auth with **signed SSH certificates** (`key_type=ca`) plus tight principal allowlists and short TTLs (`ttl=5m`) provides far stronger auditability and removes shared PAM-to-Vault polling dependencies.

---

## Remediation & Hardening Summary

To prevent this chain in production:

```bash
# Enforce pre-commit & CI secret detection before commits land in Gogs/Git
gitleaks detect --source . --verbose --redact
```

- **Rotate on first exposure:** Treat any secret that ever touched a Git blob as permanently compromised; never rely on a follow-up removal commit.
- **Ban `eval()`/`exec()` on request data:** Enforce strict DTO/Pydantic numeric types and run static analysis (`bandit -r src/` flagging `B307`) in CI.
- **Scope Vault SSH roles tightly:** Remove `root` from `allowed_users`, pin `cidr_list` to dedicated host subnets, and audit Vault policies for wildcard `ssh/creds/*` grants.

Until next time — **Otsumachi!! 💙☄️✨**

![Otsumachi](/assets/images/advice/suihi.gif)
