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
readingTime: 5
---

A SQL engine has no built-in way to tell which bytes in a query string came from a developer's source file and which bytes came from an HTTP `POST` body. Once you concatenate user input into a SQL string, the SQLite lexer tokenizes the combined text as one unified command. **picoCTF — SQLiLite** puts that parser collision right in front of you: a standard login portal backed by SQLite that leaks diagnostic feedback the moment punctuation breaks its `WHERE` clause.

![Suisei Intro](/assets/images/homelab/Suiw.gif)

---

## Observing the Login Request & Error Leak

Sending ordinary credentials to the login form returns a routine rejection, while an unmatched single quote (`'`) in `username` surfaces the flaw immediately:

```http
POST /login.php HTTP/1.1
Host: saturn.picoctf.net:xxxxx
Content-Type: application/x-www-form-urlencoded

username=admin'&password=test
```

When a backend builds its SQL statement through string interpolation, SQLite fails to tokenize the unbalanced quote and either returns a prepare error (`Unable to prepare statement: near "test": syntax error`) or echoes the assembled query during debugging:

```sql
SELECT * FROM users WHERE name='admin'' AND password='test'
```

That doubled quote tells us everything: raw HTTP form bytes are landing directly inside single-quoted SQL literals.

---

## Under the Hood: String Concatenation vs. Prepared Statements

Why does SQL injection completely collapse authentication here, and why do prepared statements stop it at the parser level rather than through character filtering? Compare what SQLite's C engine (`sqlite3_prepare_v2`) actually compiles in both cases:

```text
  String Interpolation (Vulnerable)
  "SELECT ... WHERE name='" + input + "' AND password='...'"
          |
          v  (input = "admin' --")
  SQLite Lexer -> AST: [SELECT] [WHERE name='admin'] [-- ignored tail]

  Parameterized Query (Safe)
  sqlite3_prepare_v2("SELECT ... WHERE name = ?") -> Fixed AST / VDBE bytecode
          |
          v  sqlite3_bind_text(stmt, 1, "admin' --")
  Bound Literal Value -> Compared strictly as data bytes, never parsed as SQL
```

Two distinct flaws combine in the vulnerable login handler:

1. **Syntactic breakout with `--`:** In SQLite, an unquoted single quote terminates the string literal, and `--` opens a single-line comment (just as `/* ... */` opens a block comment). The parser throws away the entire `AND password='...'` tail before building its query plan.
2. **Auth coupled to row truthiness:** Rather than fetching a user row and checking a password hash in application code, the handler grants access whenever `SELECT` returns a non-empty result (`admin' --` or `' OR 1=1 --` matches the first user row).

### Why Naive Escaping & Blocklists Fail

Developers sometimes try to patch this with `username.replace("'", "")` or regex blacklists for `OR` and `--`. That fails repeatedly in practice:

- Numeric predicates (`WHERE id = <input>`) require no quotes at all, so stripping `'` accomplishes nothing.
- Identifier positions (dynamic `ORDER BY` columns or table names) cannot use `?` placeholders in SQLite and must be mapped through an explicit server-side allowlist instead.
- Even in SQLite, `conn.executescript()` in Python rejects parameter bindings altogether and executes semicolon-separated statements, making it unsafe on any path reachable by user data.

---

## Rebuilding the Login Handler with `sqlite3` & `scrypt`

A durable authentication flow separates **database lookup** from **credential verification**:

1. Bind parameters exclusively with `?` placeholders so SQLite compiles the query structure before seeing user bytes.
2. Store per-user 16-byte random salts and memory-hard `scrypt` (or `Argon2id`) hashes instead of plaintext passwords.
3. Verify digests in constant time using `hmac.compare_digest` so response timing does not leak matching prefix bytes.

```python
import hashlib
import hmac
import os
import sqlite3

DUMMY_SALT = b"\x00" * 16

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

    # Subtle timing edge case: still run scrypt on unknown users so response
    # latency cannot be used to enumerate valid usernames.
    if row is None:
        hashlib.scrypt(password.encode("utf-8"), salt=DUMMY_SALT, n=16384, r=8, p=1)
        return False

    salt, expected_hash = row
    candidate_hash = hashlib.scrypt(
        password.encode("utf-8"), salt=salt, n=16384, r=8, p=1
    )
    return hmac.compare_digest(candidate_hash, expected_hash)
```

Notice the dummy `scrypt` computation when `row is None`: because `scrypt` intentionally takes tens of milliseconds, returning immediately on missing users creates an observable latency gap that attackers can exploit to enumerate accounts.

---

## Deterministic Verification & Production Safeguards

You can validate both legitimate logins and injection payloads locally using an in-memory SQLite database:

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

Running this prints `All parameterized SQLite auth checks passed.`—confirming that quote and comment characters stay confined inside the bound literal value.

### Catching Regressions Before Deployment

- **Enforce SAST rules in CI:** Run `semgrep` or `bandit` (rule `B608` flags formatted SQL strings passed to `execute()`) on every pull request so f-strings never sneak back into database helpers.
- **Suppress raw database errors in HTTP responses:** Catch `sqlite3.Error` server-side, write details to structured internal logs, and return only a generic `Invalid username or password` message to clients.
- **Monitor WAF and app logs for syntax probes:** Repeated `4xx`/`5xx` login bursts containing unmatched quotes, `--`, or `UNION SELECT` payloads give an early signal of automated scanners testing endpoints.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/ai/ai.gif)
