---
title: "picoCTF — SQLiLite: Diagnosing Unparameterized SQLite Login Queries"
description: "Analyzing how string-interpolated SQLite login clauses fail and rewriting the authentication handler cleanly with parameterized bindings and password hashing."
pubDate: "2023-03-04"
slug: "picoctf-2022-sqlilite-parameterization"
category: "Web"
series: "picoctf"
seriesOrder: 34
difficulty: "Beginner"
tags: ["picoctf", "web", "sql-injection", "auth-bypass", "ctf"]
featured: false
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ In this write-up we analyze **picoCTF — SQLiLite**, an authentication challenge backed by SQLite that demonstrates how unparameterized `WHERE` clauses collapse when a login form builds SQL strings directly from user input.

![Suisei Intro](/assets/images/picoctf/suisei-6.gif)

---

## Challenge Context

The **SQLiLite** web app presents a standard username/password login portal. Unlike blind challenges where responses stay silent, this app gives diagnostic clues when punctuation breaks the underlying query, letting us inspect the failure mode and understand exactly how to harden SQLite authentication handlers in real Python or PHP backends.

---

## Recon & Observing the Login Endpoint

Inspecting the page source or proxying the login submission shows a `POST` form sending `username` and `password` fields to `/login.php` (or `/login`). Submitting normal test credentials returns an authentication failure, whereas submitting an unmatched single quote reveals a SQLite syntax failure or query echo:

```http
POST /login.php HTTP/1.1
Host: saturn.picoctf.net:xxxxx
Content-Type: application/x-www-form-urlencoded

username=admin'&password=test
```

In a vulnerable SQLite handler, the response either surfaces an `SQLite3::query(): Unable to prepare statement: near "test": syntax error` message or logs the constructed query string directly:

```sql
SELECT * FROM users WHERE name='admin'' AND password='test'
```

That doubled quote tells us everything: the server interpolates raw form values straight into single-quoted SQLite string literals without prepared parameter bindings.

---

## Root Cause: SQLite Predicate Short-Circuiting

When the backend evaluates a query structured like:

```sql
SELECT * FROM users WHERE name='<username>' AND password='<password>';
```

two separate engineering flaws combine to break authentication:

1. **Syntactic breakout:** A single quote (`'`) closes the `name` string early. In SQLite, `--` starts a single-line comment, causing the parser to ignore the entire `AND password='...'` tail of the statement.
2. **Authentication coupled to query truthiness:** Instead of fetching a user record and verifying a cryptographic password hash in application code, the handler assumes *any non-empty row returned by `SELECT`* represents a valid login (`admin' --` or `' OR 1=1 --` matches the first user row in the table).

Even if a developer switched from SQLite to PostgreSQL or added naive `replace("'", "")` filtering, coupling login validity to inline SQL `AND password = ...` comparisons remains brittle and exposes plaintext or unsalted password comparisons inside SQL logs.

---

## Hardening the Handler with `sqlite3` Bindings & `scrypt`

A durable fix separates **record lookup** from **credential verification**:

1. Query `sqlite3` exclusively with `?` positional placeholders so user input is never parsed as SQL syntax.
2. Store per-user random salts and slow memory-hard password hashes (`scrypt` or `Argon2id`) instead of plaintext passwords.
3. Compare digests using `hmac.compare_digest` to prevent timing side channels.

```python
import hmac
import hashlib
import os
import sqlite3

def create_user(conn: sqlite3.Connection, username: str, password: str) -> None:
    salt = os.urandom(16)
    pw_hash = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=16384, r=8, p=1)
    conn.execute(
        "INSERT INTO users (username, salt, pw_hash) VALUES (?, ?, ?)",
        (username, salt, pw_hash),
    )
    conn.commit()

def verify_login(conn: sqlite3.Connection, username: str, password: str) -> bool:
    row = conn.execute(
        "SELECT salt, pw_hash FROM users WHERE username = ?",
        (username,),
    ).fetchone()
    if row is None:
        return False

    salt, expected_hash = row
    candidate_hash = hashlib.scrypt(
        password.encode("utf-8"), salt=salt, n=16384, r=8, p=1
    )
    return hmac.compare_digest(candidate_hash, expected_hash)
```

---

## Local Verification with In-Memory SQLite

We can verify both legitimate authentication and injection resistance deterministically in a standalone Python check using `:memory:`:

```python
conn = sqlite3.connect(":memory:")
conn.execute(
    "CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT UNIQUE, salt BLOB, pw_hash BLOB)"
)
create_user(conn, "admin", "CorrectHorseBattery99!")

assert verify_login(conn, "admin", "CorrectHorseBattery99!") is True
assert verify_login(conn, "admin' --", "anything") is False
assert verify_login(conn, "' OR 1=1 --", "anything") is False
print("All parameterized SQLite auth checks passed.")
```

Running this outputs `All parameterized SQLite auth checks passed.`—confirming that quote and comment characters are treated strictly as literal bytes inside the `username` column lookup.

---

## Key Takeaways

- **Always use `?` placeholders in `sqlite3`:** Never format SQLite statements with f-strings, `%`, or `.format()`, and avoid `conn.executescript()` on any path reachable by user data.
- **Decouple lookup from password verification:** Fetch the user row by identifier, then verify the `scrypt`/`Argon2id` hash in constant time.
- **Never leak `sqlite3.OperationalError` details:** Log syntax or schema exceptions internally and return a generic `Invalid username or password` message to the client.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
