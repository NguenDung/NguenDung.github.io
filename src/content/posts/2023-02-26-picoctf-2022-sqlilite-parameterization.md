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
readingTime: 6
---

A SQL engine has no built-in mechanism to distinguish bytes that originated in a developer's source file from bytes arriving inside an HTTP `POST` body. The moment application code stitches user input into a SQL template with string concatenation, SQLite's tokenizer lexes the combined buffer as a single program. **picoCTF — SQLiLite** puts that parser boundary front and center: an everyday login form backed by SQLite that leaks just enough diagnostic state when punctuation disrupts its `WHERE` clause.

![Suisei Intro](/assets/images/homelab/Suiw.gif)

---

## Reading the Broken `WHERE` Clause

Normal credentials return a standard authentication failure, whereas submitting an unmatched single quote (`'`) inside `username` breaks the query syntax immediately:

```http
POST /login.php HTTP/1.1
Host: saturn.picoctf.net:xxxxx
Content-Type: application/x-www-form-urlencoded

username=admin'&password=test
```

When a handler builds its query by formatting strings directly, SQLite's parser chokes on the dangling quote and either throws a prepare error (`Unable to prepare statement: near "test": syntax error`) or—when debug output is left enabled—prints the malformed query back to the browser:

```sql
SELECT * FROM users WHERE name='admin'' AND password='test'
```

That doubled single quote confirms the root cause without guessing: raw form bytes are being interpolated straight inside a single-quoted SQL string literal, with zero separation between SQL grammar and untrusted data.

---

## Inside `sqlite3_prepare_v2`: Why Parameter Binding Holds

People often describe prepared statements as "automatic escaping," which misses why they actually hold up under attack. SQLite compiles queries in two separate phases through `sqlite3_prepare_v2()` and `sqlite3_step()`:

```text
  String Interpolation (Vulnerable)
  "SELECT ... WHERE name='" + input + "' AND password='...'"
          |
          v  (input = "admin' --")
  SQLite Lexer -> AST -> VDBE Bytecode: [WHERE name='admin'] [-- truncated tail]

  Parameterized Query (Safe)
  sqlite3_prepare_v2("SELECT ... WHERE name = ?") -> Fixed AST & VDBE Bytecode
          |
          v  sqlite3_bind_text(stmt, 1, "admin' --")
  Bound Register Value -> Compared byte-for-byte in VDBE; never enters the lexer
```

When you pass a parameterized template to `sqlite3_prepare_v2()`, SQLite parses the SQL grammar, resolves column names against `sqlite_schema`, and compiles Virtual Database Engine (VDBE) bytecode containing `Variable` opcodes for each `?` placeholder. Only *after* the execution plan is locked in does `sqlite3_bind_text()` write the user's string into a typed register (`MEM_Str`). Even if that string contains `'`, `--`, `;`, or `UNION SELECT`, the VDBE `Eq` opcode compares it strictly as data bytes—it never re-enters the SQL tokenizer.

Two distinct design mistakes combine in the vulnerable login handler:

1. **Syntactic breakout with `--`:** In SQLite, an unescaped single quote closes the string literal, and `--` starts a single-line comment (just as `/* ... */` opens a block comment). The parser discards the entire `AND password='...'` verification clause before generating bytecode.
2. **Authentication tied to row truthiness:** Instead of fetching a single user record and checking a password digest in application code, the endpoint logs in whoever the query returns first (`admin' --` targets a specific account, while `' OR 1=1 --` matches the first row in the `users` table).

---

## SQLite Dialect Quirks & Failed Mitigations

Patching SQL injection by stripping `'` or rejecting `--` with regular expressions rarely survives contact with real traffic, and SQLite introduces several subtle traps of its own:

- **Unquoted numeric contexts and type affinity:** Numeric predicates (`WHERE id = <input>`) need no quotes at all to inject `1 OR 1=1`. SQLite also uses dynamic *type affinity* rather than strict column typing: comparing a `TEXT` column to an integer (`'admin' = 0`) can coerce values unexpectedly depending on affinity rules, which is why testing payloads blindly without understanding column types causes confusing false positives.
- **No placeholders for identifiers:** Parameter bindings (`?`, `:name`) represent *literal values* only—never table names, column names, or `ASC`/`DESC` keywords. Dynamic sorting (`ORDER BY ?`) binds a constant string rather than a column name, silently breaking sorting and tempting developers back toward f-strings unless they map user choices through an explicit server-side allowlist.
- **Multi-statement helpers and emulated prepares:** In Python's `sqlite3`, `conn.executescript()` refuses parameters altogether and splits multiple semicolon-delimited statements. Similarly, in PHP PDO, leaving `PDO::ATTR_EMULATE_PREPARES` enabled can fall back to client-side string quoting rather than native driver binding; always disable emulation when using PDO.
- **Schema enumeration beyond login:** On endpoints where results reflect back to the caller, SQLite stores table definitions inside `sqlite_schema` (aliased as `sqlite_master` on older builds), turning read-only `UNION SELECT sql FROM sqlite_schema` injections into full schema dumps if queries remain unparameterized.

---

## Separating Lookup from Verification (`sqlite3` + `scrypt`)

A sound authentication path decouples **database lookup** from **credential checking**. Bind the username with `?` to retrieve only the stored salt and password digest, then verify the password in Python using a memory-hard KDF (`scrypt` or `Argon2id`) and constant-time comparison (`hmac.compare_digest`):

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

    # Run scrypt even on missing accounts so response latency does not leak
    # whether a username exists in the database.
    if row is None:
        hashlib.scrypt(password.encode("utf-8"), salt=DUMMY_SALT, n=16384, r=8, p=1)
        return False

    salt, expected_hash = row
    candidate_hash = hashlib.scrypt(
        password.encode("utf-8"), salt=salt, n=16384, r=8, p=1
    )
    return hmac.compare_digest(candidate_hash, expected_hash)
```

That dummy `scrypt` branch matters in real systems: because `scrypt(n=16384, r=8, p=1)` intentionally consumes tens of milliseconds of CPU and memory, returning immediately when `row is None` creates a measurable timing side channel that lets attackers enumerate valid usernames before guessing passwords.

---

## Automated Checks & Production Guardrails

You can verify both normal authentication and classic SQLi payloads deterministically against an in-memory SQLite database:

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

You can also inspect SQLite's compiled VDBE opcodes from the CLI using `EXPLAIN SELECT salt, pw_hash FROM users WHERE username = ?1;` to confirm that the `Variable` opcode binds parameter slot 1 cleanly without touching query structure.

### Hardening & Detection in Production

- **Block interpolated SQL in CI:** Add `bandit -r src/` (rule `B608` flags formatted strings passed to `.execute()`) or `semgrep --config p/sql-injection` to pull-request checks so an f-string never slips into a hotfix.
- **Keep error surfaces silent:** Catch `sqlite3.Error` server-side, send stack traces and SQLite error codes only to internal structured logs, and return a uniform `Invalid username or password` response over HTTP.
- **Monitor auth telemetry for probe bursts:** Alert on spikes in HTTP `401`/`500` login attempts or WAF events carrying unmatched quotes, `--`, `/*`, or `UNION SELECT` tokens, and pair login endpoints with per-IP and per-account rate limiting.

---

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/ai/ai.gif)
