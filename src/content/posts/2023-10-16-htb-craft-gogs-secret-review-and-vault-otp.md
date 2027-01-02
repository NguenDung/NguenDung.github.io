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
readingTime: 7
---

Deleting a hardcoded database password in commit `N+1` feels like cleaning up, right up until you remember that Git is a content-addressed Merkle DAG. Every blob ever pushed to a repository remains addressable by its SHA hash inside `.git/objects` and cached across pull requests, forks, and web diff views.

**HTB — Craft** illustrates how that single oversight—combining a deleted-but-reachable secret in a self-hosted **Gogs** repository with an `eval()` validation shortcut in a Python Flask API and an overly permissive **HashiCorp Vault** SSH OTP role—collapses three separate trust boundaries into one continuous compromise path. Let's inspect the underlying mechanics at each hop and build durable defensive controls for all three layers.

![Suisei Intro](/assets/images/picoctf/suisei-8.gif)

## Service Topology & Trust-Boundary Collapse

Craft models a compact microservice stack: an internal **Gogs** Git server (`gogs.craft.htb`), a Python Flask REST API (`api.craft.htb`) backed by MariaDB, and **HashiCorp Vault** acting as the SSH access broker for host administration.

```text
+-------------------+       leaked DB/API creds       +-------------------------+
|  Gogs Git Server  | ------------------------------> |  Flask API (/api/brew)  |
|  .git/objects/    |   still intact in commit 2c74   |  eval(f"{abv} > 1")     |
+-------------------+                                 +------------+------------+
                                                                   |
                                                      CPython MRO  | RCE in worker
                                                      gadget chain v
+-------------------+     allowed_users=root          +-------------------------+
|  Target Host SSH  | <------------------------------ |  HashiCorp Vault        |
|  vault-ssh-helper |     cidr_list=0.0.0.0/0         |  ssh/creds/craft-ops    |
+-------------------+                                 +-------------------------+
```

Three distinct engineering assumptions fail here:
1. **Git retention assumption:** Treating `git rm` or editing out a secret in a follow-up commit as equivalent to revoking it.
2. **Input evaluation shortcut:** Treating `eval()` on an authenticated JSON route as safe because the input is "supposed to be a float."
3. **Secrets-engine over-scoping:** Assuming Vault ACL policies alone protect SSH access when the underlying `ssh/roles/*` definition permits `root` across `0.0.0.0/0`.

---

## Why Deleted Secrets Persist in Gogs & Git Object Graphs

When a developer pushes commit `2c74b03` with a database credential and pushes `4f19c2a` ten minutes later to remove it, Git creates two tree objects pointing to two different blob hashes—it never overwrites or deletes the original blob. Even if you force-push a rewritten history later, Gogs pull-request refs (`refs/pull/*/head`), tag refs, CI artifact logs, and local reflogs often keep the old commit reachable.

During an internal repository audit, checking `HEAD` alone misses historical exposures. Auditing the full object graph with `git log` and `git rev-list` surfaces the original blob immediately:

```bash
# Audit every commit diff in history, including deleted lines and branches
$ git log --all --stat --oneline
4f19c2a (HEAD -> main) Remove temporary test credentials from dbtest.py
9a80e11 Add ABV validation check to /api/brew endpoint
2c74b03 Initial API commit with test script

# Search all commits (including unreachable or historical blobs) for a keyword
$ git log --all -p -S "pymysql.connect"
commit 2c74b03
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

Notice the operational order of operations when you find a secret like this in production: **rotate the credential first, scrub history second**. Running `git filter-repo --path tests/dbtest.py --invert-paths` (preferred over deprecated `git filter-branch`) rewrites commit IDs cleanly, but it cannot un-read a secret that was already mirrored, cloned, or indexed by a Gogs webhook. In real pipelines, pair `gitleaks` in CI with a server-side `pre-receive` hook so secrets never enter `.git/objects` in the first place:

```bash
# Scan full Git history (all commits and branches) before publishing or mirroring
$ gitleaks git --source . --verbose --redact

# Inspect dangling or hidden refs in a bare Gogs repository directory
$ git for-each-ref --format='%(refname) %(objectname)'
```

---

## Inside the Flask `eval()` Bug & Why Restricted Builtins Still Fail

Inspecting commit `9a80e11` shows why reaching the API with a valid token turns into arbitrary Python execution. The `POST /api/brew` handler validates whether a beer's `abv` (alcohol by volume) exceeds `1.0` by interpolating the JSON field directly into an expression evaluated by Python's `eval()`:

```python
# VULNERABLE PATTERN: arbitrary expression evaluation on JSON input
from flask import request, jsonify

def validate_brew_payload(payload: dict):
    # Intended to accept numeric strings like "0.065" or "6.5 / 100"
    expr = f"{payload['abv']} > 1"
    if eval(expr):  # Compiles and executes arbitrary Python AST nodes
        return jsonify({"error": "ABV exceeds maximum threshold"}), 400
```

A common knee-jerk patch is passing empty globals (`eval(expr, {"__builtins__": {}}, {})`) to "sandbox" `eval()`. In CPython, that fails because every object literal still inherits from `object` (`type`). Walking `().__class__.__base__.__subclasses__()` gives an expression access to every loaded class in the interpreter—including `os._wrap_close` or `subprocess.Popen`—letting a single JSON string reach environment variables, database sockets, or the OS shell without touching `__builtins__`.

Even `ast.literal_eval()` is more than a numeric parser needs if fractional expressions aren't required. Replacing `eval()` with `Decimal` validation (rejecting booleans, `NaN`, and `Infinity`) eliminates the entire expression parser from the trust boundary:

```python
# HARDENED PATTERN: strict numeric validation without eval()
from decimal import Decimal, InvalidOperation

def parse_abv(raw_value: object) -> Decimal:
    # In Python, isinstance(True, int) is True—explicitly exclude bool
    if isinstance(raw_value, bool) or not isinstance(raw_value, (int, float, str)):
        raise ValueError("ABV must be a numeric value")
    try:
        abv = Decimal(str(raw_value).strip())
    except InvalidOperation as exc:
        raise ValueError("Invalid decimal format for ABV") from exc
    if not abv.is_finite() or not (Decimal("0") <= abv <= Decimal("1")):
        raise ValueError("ABV must be finite and between 0 and 1")
    return abv
```

Notice `abv.is_finite()`: `Decimal("NaN")` and `Decimal("Infinity")` parse cleanly without raising `InvalidOperation`, and `Decimal("NaN") <= Decimal("1")` evaluates to `False`. Explicitly checking `.is_finite()` closes a subtle edge case that breaks downstream MariaDB `DECIMAL(4,3)` inserts or JSON serialization.

---

## Scoping HashiCorp Vault SSH Secrets Engine Roles

Once an attacker lands inside the host or obtains a Vault token from the API worker's environment, Craft exposes the second half of the blast radius: a loosely scoped **Vault SSH OTP** role.

In OTP mode, SSH authentication works via PAM (`vault-ssh-helper`) on the target host:
1. A client calls `vault write ssh/creds/craft-ops ip=10.10.10.x username=root` and receives a one-time password.
2. When the client connects over SSH, PAM sends the submitted OTP, client IP, and username to Vault's `POST /v1/ssh/verify` endpoint.
3. Vault checks whether that OTP matches the role's `allowed_users` and `cidr_list`, then marks it spent.

There is also a subtle operational detail with `vault-ssh-helper`: if `allowed_cidr_list` is misconfigured on the PAM helper config (`/etc/vault-ssh-helper.d/config.hcl`) or `cidr_list` on the Vault role defaults to `0.0.0.0/0`, network segmentation collapses completely. Worse, because Vault's OTP engine tracks neither the SSH client's public key nor the originating bastion identity beyond the TCP peer address seen by `sshd`, an attacker pivoting through a jump box inside `10.10.10.0/24` still blends into legitimate traffic if `allowed_users` includes `root`.

If the role itself is misconfigured, a policy granting `update` on `ssh/creds/craft-ops` turns into unrestricted root SSH across every server wired to Vault:

```bash
# Audit existing SSH OTP role attributes and attached Vault policies
$ vault read ssh/roles/craft-ops
Key                     Value
---                     -----
allowed_users           root,gilfoyle,ebenezer
cidr_list               0.0.0.0/0
default_user            root
key_type                otp
port                    22

# Hardened OTP role: remove root, restrict to non-privileged ops user and management CIDR
$ vault write ssh/roles/craft-ops \
    key_type=otp \
    default_user="craft-ops" \
    allowed_users="craft-ops" \
    cidr_list="10.10.10.0/24" \
    port=22
```

In production environments, **Vault Signed SSH Certificates (`key_type=ca`)** are strongly preferable to OTPs. OTP mode requires every target host to maintain live HTTPS reachability to Vault during login and stores no cryptographic binding to a user's public key or principal lifetime beyond single-use verification. With an SSH CA mount (`ssh-client-signer`), Vault signs an ephemeral OpenSSH user certificate with a 5-minute TTL, explicit `valid_principals`, and an audit log entry tied to the caller's Vault entity ID—while `sshd` verifies the signature offline using `TrustedUserCAKeys /etc/ssh/trusted-user-ca-keys.pem`.

---

## Production Hardening & CI/SIEM Verification

Locking down this stack requires controls at commit time, build time, and Vault runtime:

```bash
# 1. Fail CI builds if eval()/exec() appears anywhere in API source
$ bandit -r src/ -t B307

# 2. Verify Vault audit logging is enabled before rotating tokens or roles
$ vault audit list -detailed
```

- **Rotate immediately on Git leaks:** Treat any credential committed to Gogs or Git—even briefly—as burned. Scrub history with `git filter-repo` only after rotation and revoke stale Gogs personal access tokens.
- **Ban dynamic evaluation in web handlers:** Replace `eval()`/`exec()` with explicit `Decimal` or Pydantic schema models (`allow_inf_nan=False`), and enforce `bandit` (`B307`) or Semgrep rules in CI.
- **Enforce least-privilege Vault SSH boundaries:** Remove `root` from `allowed_users`, constrain `cidr_list` to dedicated bastion/management subnets, replace OTPs with short-lived `key_type=ca` certificates, and ship Vault audit logs (`ssh/creds/*` writes) to your SIEM to alert on off-hours or unexpected principal requests.

Until next time — **Otsumachi!! 💙☄️✨**

![Otsumachi](/assets/images/aboutme/imin.gif)
