---
title: "picoCTF 2023 — More SQLi: Parameterized SQLite Queries & Schema Hygiene"
description: "Using ? placeholders consistently across login and search endpoints — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2023-09-18"
slug: "picoctf-2023-more-sqli-and-parameterized-sqlite"
category: "Web"
series: "picoctf"
seriesOrder: 59
difficulty: "Intermediate"
tags: ["picoctf", "web", "sql-injection", "auth-bypass"]
officialUrl: "https://play.picoctf.org/"
featured: false
comments: true
readingTime: 7
---

Teams frequently parameterize their login query—or hand authentication off to an ORM helper—and still leave the entire SQLite database exposed one click deeper inside an internal search box. **picoCTF 2023 — More SQLi** is built around that exact asymmetry: an unparameterized login or secondary search endpoint backed by SQLite, where both the query predicate and SQLite's built-in `sqlite_master` catalog leak the underlying schema.

![Suisei Intro](/assets/images/manpage/suipad.gif)

---

## How SQLite Compiles Queries vs. String Interpolation

At the C library level, SQLite processes every statement in two distinct phases:

1. **`sqlite3_prepare_v2()`** lexes and parses the SQL string into an AST and compiles it into Virtual Database Engine (VDBE) bytecode instructions.
2. **`sqlite3_step()`** executes those VDBE opcodes, reading any `?` or `:name` placeholder registers populated beforehand via `sqlite3_bind_*()`.

When an application builds a query with Python f-strings or `%`-formatting, user data enters *before* `sqlite3_prepare_v2()`. That lets quotes, operators, and `--` comments reshape the AST and generate entirely different VDBE opcodes:

```text
  UNSAFE (f-string / concatenation):
    "WHERE username = '" + input + "'"  ──▶ sqlite3_prepare_v2() ──▶ altered AST & VDBE opcodes

  SAFE (bound placeholder):
    "WHERE username = ?"  ──▶ sqlite3_prepare_v2() ──▶ fixed VDBE bytecode
                                                            ▲
                                      sqlite3_bind_text() ──┘ (loaded strictly as data)
```

Consider a typical vulnerable Flask + `sqlite3` login and search pattern modeled on this two-stage workflow:

```python
import sqlite3
from flask import Flask, request

app = Flask(__name__)

def get_db():
    conn = sqlite3.connect("lab_app.db")
    conn.row_factory = sqlite3.Row
    return conn

@app.route("/login", methods=["POST"])
def vulnerable_login():
    username = request.form.get("username", "")
    password = request.form.get("password", "")
    # Vulnerable: SQLite parses quotes and '--' comments from user input
    query = (
        f"SELECT id, username FROM users "
        f"WHERE username = '{username}' AND password = '{password}'"
    )
    user = get_db().execute(query).fetchone()
    return ("OK" if user else "Invalid credentials", 200 if user else 401)
```

Two independent design flaws sit side by side here:

- **Mixed code and data:** Any single quote `'` terminates the SQL string literal, allowing `OR 1=1--` or `UNION SELECT` to rewrite the query logic. Because the query is constructed dynamically per request, SQLite also loses prepared-statement plan reuse and compiles a fresh VDBE program on every call.
- **Password matching inside SQL:** Comparing `password = '...'` in the `WHERE` clause couples secret verification to query syntax. Even if parameterized, comparing raw passwords in SQL exposes credentials to query logs, leaks timing differences on string comparison, and precludes modern salted KDF verification (`argon2`, `bcrypt`, or `scrypt`) in application memory. When a user record is fetched solely by unique username, the database never touches the plaintext password or hash verification logic at all.

Notice how this same pattern bites teams on the second endpoint too: developers often use an authentication library or ORM method for `/login`, then hand-write a quick `f"SELECT ... LIKE '%{q}%'"` query for `/search` because dynamic filters feel awkward in ORMs. That single raw string interpolation undermines the entire database boundary.

---

## SQLite Dynamic Typing & `sqlite_master` Enumeration

Unlike PostgreSQL—where `UNION SELECT 1, name, sql` fails immediately if column 1 expects `TEXT` or column 3 expects `INTEGER`—SQLite uses **dynamic typing** (type affinity rather than strict per-cell enforcement). As long as the column count matches the outer `SELECT`, SQLite happily returns text strings in integer columns and vice versa.

Even more helpful to an auditor (or attacker) is SQLite's embedded catalog table, `sqlite_master` (aliased as `sqlite_schema` since SQLite 3.33.0). It stores `type`, `name`, `tbl_name`, `rootpage`, and the full `sql` `CREATE TABLE` DDL for every object in the database file. In a local lab database, you can inspect what an unparameterized `LIKE` search exposes and even view SQLite's compiled VDBE bytecode:

```sql
-- 1. Inspect table definitions inside a local SQLite replica
SELECT name, sql FROM sqlite_master WHERE type = 'table';
-- users      | CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT, password TEXT)
-- more_table | CREATE TABLE more_table (id INTEGER, flag TEXT)

-- 2. Intended 3-column search query vs. unparameterized UNION injection
SELECT id, title, notes FROM catalog WHERE title LIKE '%widget%';
SELECT id, title, notes FROM catalog WHERE title LIKE '%' UNION SELECT 1, name, sql FROM sqlite_master--%';

-- 3. Inspect compiled VDBE instructions in sqlite3 CLI
EXPLAIN SELECT id, title, notes FROM catalog WHERE title LIKE ? ESCAPE '\' LIMIT 50;
```

Notice why `sqlite3`'s Python `.execute()` stops stacked statements (`; DROP TABLE ...`) by default while `.executescript()` executes multiple semicolon-separated statements: single-statement `execute()` prevents stacked DDL, yet `UNION SELECT` within the single `SELECT` still dumps every table in the file. Also remember SQLite's dialect quirks during auditing: string concatenation uses `||` rather than `+` or `CONCAT()`, both `--` line comments and `/* ... */` block comments are valid, and unlike client-server databases such as PostgreSQL or MySQL, SQLite has no per-table `GRANT`/`REVOKE` permissions. Every table, index, view, and trigger sits inside one flat file—so any query injection on a low-value catalog table exposes the entire database file.

---

## Hardening the Query Layer & Schema Hygiene

Fixing More SQLi-style vulnerabilities in real codebases means binding *every* input across login, search, filtering, and pagination—and remembering what `?` placeholders *cannot* bind (SQL identifiers such as column names or `ASC`/`DESC` sort order, which require strict dictionary allowlists).

```python
import sqlite3
from werkzeug.security import check_password_hash

SORT_COLUMNS = {"title": "title", "id": "id"}

def open_hardened_db(db_path: str, read_only: bool = False) -> sqlite3.Connection:
    uri = f"file:{db_path}?mode=ro" if read_only else db_path
    conn = sqlite3.connect(uri, uri=read_only)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.execute("PRAGMA trusted_schema = OFF;")
    conn.execute("PRAGMA busy_timeout = 5000;")
    return conn

def authenticate_user(conn: sqlite3.Connection, username: str, password: str):
    # Fetch only needed columns; verify salted password hash in Python memory
    row = conn.execute(
        "SELECT id, username, password_hash FROM users WHERE username = ? LIMIT 1",
        (username,),
    ).fetchone()
    if row is None or not check_password_hash(row["password_hash"], password):
        return None
    return {"id": row["id"], "username": row["username"]}

def search_catalog(conn: sqlite3.Connection, term: str, sort_by: str = "title"):
    order_col = SORT_COLUMNS.get(sort_by, "title")
    # Escape SQL LIKE wildcards (%, _) before binding as a single parameter
    escaped = term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    pattern = f"%{escaped}%"
    rows = conn.execute(
        f"SELECT id, title, notes FROM catalog WHERE title LIKE ? ESCAPE '\\' ORDER BY {order_col} LIMIT 50",
        (pattern,),
    ).fetchall()
    return [dict(r) for r in rows]
```

Three subtle details here eliminate edge-case bugs that slip past basic SQLi fixes:

1. **Escaping `%` and `_` inside `LIKE ?`:** Parameterization stops syntax injection, *not* wildcard semantics. Without `ESCAPE '\'`, a user searching for `%%%%` triggers costly full-table scans across large text columns.
2. **Allowlist mapping for `ORDER BY`:** Since `?` cannot bind column identifiers, `SORT_COLUMNS.get(sort_by, "title")` guarantees only known safe column names reach the SQL string.
3. **`PRAGMA trusted_schema = OFF` and `mode=ro`:** Disables potentially dangerous SQL functions in schema expressions and opens read-only search handles with OS-enforced read-only file semantics.
4. **Dynamic `IN (...)` clauses done safely:** When filtering against a variable-length list of IDs, generate one `?` placeholder per element (`placeholders = ",".join("?" for _ in ids)`) and pass `tuple(ids)` as the parameter sequence rather than interpolating a comma-joined string.

For high-sensitivity SQLite deployments in Python, you can go one step further and attach a connection-level **authorizer callback** via `conn.set_authorizer(...)`. SQLite invokes this C-backed hook during `sqlite3_prepare_v2()` for every table and column referenced by a query, letting a read-only search connection explicitly return `sqlite3.SQLITE_DENY` if any statement ever attempts to read `sqlite_master`, `sqlite_schema`, or `users.password_hash`:

```python
def search_authorizer(action, arg1, arg2, db_name, trigger_name):
    if action == sqlite3.SQLITE_READ and arg1 in {"sqlite_master", "sqlite_schema", "users"}:
        return sqlite3.SQLITE_DENY
    return sqlite3.SQLITE_OK

conn.set_authorizer(search_authorizer)
```

Even if a developer introduces an unparameterized query in a future pull request, the database engine refuses to compile any plan touching forbidden tables before execution begins.

---

## Verification, Static Analysis & Production Detection

Verify both runtime behavior and source code patterns automatically in CI rather than relying on manual spot-checks:

```bash
# 1. Run unit tests against SQLite injection & wildcard edge cases
$ pytest -q tests/test_sqlite_hardening.py
....                                                                     [100%]
4 passed in 0.14s

# 2. Inline sanity check for auth & UNION payloads
$ python3 -c "
from app import open_hardened_db, authenticate_user, search_catalog
db = open_hardened_db(':memory:')
db.execute('CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT UNIQUE, password_hash TEXT)')
db.execute('CREATE TABLE catalog (id INTEGER PRIMARY KEY, title TEXT, notes TEXT)')
assert authenticate_user(db, \"' OR 1=1 --\", 'x') is None
assert search_catalog(db, \"' UNION SELECT 1, name, sql FROM sqlite_master --\") == []
print('Injection payloads neutralized.')
"
Injection payloads neutralized.

# 3. Catch formatted SQL strings before merge with Bandit or Semgrep
$ bandit -r app/ -t B608
$ semgrep --config p/python --config p/sql-injection app/
```

### Hardening & Detection Checklist
- **Parameterize every query path:** Audit authenticated search, export, and admin endpoints with the same rigor as login forms; never skip binding behind an auth check, and avoid `.executescript()` anywhere near user input.
- **Segregate sensitive data:** Avoid storing internal flags, tokens, or admin credentials inside the same SQLite database file exposed to public search routes, and attach `set_authorizer()` on read-only search connections.
- **Eliminate SQL errors from HTTP responses:** Catch `sqlite3.Error` server-side, log full context internally, and return generic `400`/`500` responses so attackers cannot probe column counts or table names.
- **Alert on catalog probing:** Monitor application logs and WAF telemetry for repeated `sqlite_master` / `sqlite_schema` strings, `UNION SELECT` spikes, or sudden bursts of `OperationalError` exceptions.

---

Until next time — **Otsumachi!! 💙☄️✨**

![Otsumachi](/assets/images/crypto/sui.gif)
