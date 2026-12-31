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
readingTime: 5
---

Konmachi — **SuiiKawaii** here! 💙✨ Today we're dissecting **picoCTF 2023 — More SQLi**, a classic multi-stage SQLite web challenge that illustrates why fixing *only* the login query isn't enough when secondary search endpoints still concatenate user strings. Let's trace how SQLite evaluates malformed predicates, inspect `sqlite_master` metadata safely in a local lab, and build a clean parameterized Python layer that stops both auth bypass and schema enumeration cold.

![Suisei Intro](/assets/images/picoctf/suisei-5.gif)

---

## Challenge Context & Initial Recon

In **More SQLi**, the application presents a two-step web workflow backed by an embedded SQLite database:

1. A **login form** (`POST /`) expecting a username and password.
2. An authenticated **search portal** (`POST /welcome` or `/search`) that filters rows from a secondary table and reflects matching records back to the UI.

What catches many developers off guard is the asymmetry between the two endpoints. Even when teams remember to parameterize authentication—or when a challenge intentionally leaves one field raw while validating another—an unparameterized search box behind authentication still exposes the entire SQLite file through `UNION SELECT` and SQLite's system catalog (`sqlite_master` / `sqlite_schema`).

---

## Why String Interpolation Breaks SQLite Auth & Search

When user input is interpolated directly into an f-string or `%`-formatted SQL statement, SQLite's parser cannot tell where the query structure ends and user data begins. Consider a typical vulnerable Python/Flask `sqlite3` handler modeled after this challenge:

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

Notice two separate design bugs here:

- **Parser-level injection:** Any single quote `'` closes the string literal, letting boolean expressions (`OR 1=1`) or comment tokens (`--`) alter the AST before execution.
- **Plaintext password comparison in SQL:** Comparing `password = '...'` inside the `WHERE` clause forces the database to handle raw secrets and makes boolean tautologies bypass verification altogether. Passwords should only ever be verified in application memory via a slow KDF (`bcrypt`, `argon2`, or `scrypt`) after fetching the user record by unique username.

---

## Probing Schema Metadata & Query Behavior in a Local Lab

In SQLite, every database carries a built-in catalog table named `sqlite_master` (aliased as `sqlite_schema` since SQLite 3.33.0) storing `type`, `name`, `tbl_name`, `rootpage`, and the exact `sql` `CREATE TABLE` DDL string. Once a secondary search endpoint interpolates a `LIKE` or equality filter without binding parameters, a `UNION SELECT` query with matching column count can read those DDL definitions directly.

In a local SQLite lab replica, we can observe what `sqlite_master` reveals and why column-count matching governs `UNION` execution:

```sql
-- 1. Inspect table definitions inside a local SQLite replica
SELECT name, sql FROM sqlite_master WHERE type = 'table';
-- users      | CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT, password TEXT)
-- more_table | CREATE TABLE more_table (id INTEGER, flag TEXT)

-- 2. Intended 3-column search query vs. unparameterized UNION injection
SELECT id, title, notes FROM catalog WHERE title LIKE '%widget%';
SELECT id, title, notes FROM catalog WHERE title LIKE '%' UNION SELECT 1, name, sql FROM sqlite_master--%';
```

Unlike PostgreSQL, SQLite uses **dynamic typing** (type affinity rather than rigid column type enforcement). That means `UNION SELECT 1, name, sql` rarely fails due to integer-vs-text type mismatches—if the column count matches, SQLite happily returns schema rows straight into the search results table.

---

## Hardening the Query Layer: Parameterized Statements & Schema Hygiene

Eliminating SQL injection across every endpoint requires replacing *all* string formatting with `?` parameter bindings (or `:name` named bindings) and enforcing strict schema hygiene so sensitive tables aren't co-located with public search data.

```python
import sqlite3
from werkzeug.security import check_password_hash

def open_hardened_db(db_path: str) -> sqlite3.Connection:
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.execute("PRAGMA busy_timeout = 5000;")
    return conn

def authenticate_user(conn: sqlite3.Connection, username: str, password: str):
    # Fetch only needed columns; verify password hash outside SQL
    row = conn.execute(
        "SELECT id, username, password_hash FROM users WHERE username = ? LIMIT 1",
        (username,),
    ).fetchone()
    if row is None or not check_password_hash(row["password_hash"], password):
        return None
    return {"id": row["id"], "username": row["username"]}

def search_catalog(conn: sqlite3.Connection, term: str):
    # Escape SQL LIKE wildcards (%, _) before binding as a single parameter
    escaped = term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    pattern = f"%{escaped}%"
    rows = conn.execute(
        "SELECT id, title, notes FROM catalog WHERE title LIKE ? ESCAPE '\\' LIMIT 50",
        (pattern,),
    ).fetchall()
    return [dict(r) for r in rows]
```

Two subtle details make `search_catalog` production-safe:

1. **Wildcard escaping with `ESCAPE '\\'`:** Even parameterized `LIKE ?` still treats `%` and `_` inside the bound string as wildcards, which can trigger expensive full-table scans (`%%%...`) if left unescaped.
2. **Explicit `LIMIT` and column allowlists:** Never use `SELECT *` on user-facing queries—explicitly naming `id, title, notes` ensures newly added sensitive columns never leak accidentally.

---

## Verification & Regression Tests

After refactoring queries to `?` placeholders, verify behavior deterministically with an automated test suite targeting both login and search inputs:

```bash
$ pytest -q tests/test_sqlite_hardening.py
....                                                                     [100%]
4 passed in 0.14s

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
```

### Engineering Checklist
- **Bind every variable:** Use `?` or `:named` parameters for `WHERE`, `LIKE`, `INSERT`, and `UPDATE` values; use strict static allowlists for dynamic column/table identifiers (`ORDER BY` sort keys).
- **Separate credentials from query logic:** Store salted `argon2`/`scrypt`/`bcrypt` hashes and verify them in Python, never inside `WHERE password = ?`.
- **Segregate sensitive secrets:** Keep administrative secrets and internal metadata out of the same SQLite database file used by public search routes, and mount read-only SQLite files with `mode=ro` URIs where writes aren't required.

---

Until next time — **Otsumachi!! 💙☄️✨**

![Otsumachi](/assets/images/advice/suihi.gif)
