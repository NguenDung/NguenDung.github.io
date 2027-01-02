---
title: "Root-Me — SQL Injection String Context & Parameterized Queries"
description: "Separating SQL syntax from user parameters using bound statements — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2023-02-05"
slug: "rootme-sqli-string-and-prepared-statements"
category: "Web"
series: "rootme"
seriesOrder: 5
difficulty: "Beginner"
tags: ["rootme", "web", "sql-injection", "auth-bypass"]
officialUrl: "https://www.root-me.org/"
featured: false
comments: true
readingTime: 4
---

Yahallo — **SuiiKawaii** here! 👋✨ Next up in our Root-Me Web series is **Root-Me — SQL Injection String Context & Parameterized Queries**. String-context SQL injection is one of the oldest web vulnerabilities on the books, yet understanding how the database parser turns data into syntax explains *why* escaping fails and *why* prepared statements solve it permanently.

![Suisei Intro](/assets/images/picoctf/suisei-5.gif)

---

## Breaking Out of Single-Quoted SQL Literals

Consider a classic authentication query assembled with string concatenation:

```sql
-- Intended query structure
SELECT id, username, role FROM users WHERE username = 'alice' AND password_hash = '...';

-- After injecting: admin' -- 
SELECT id, username, role FROM users WHERE username = 'admin' -- ' AND password_hash = '...';
```

Because the application pastes `$username` directly inside single quotes, an apostrophe (`'`) closes the SQL string literal early. Everything after that quote is parsed by the SQL engine as **query syntax** rather than character data—and `-- ` (note the trailing space in MySQL/MariaDB, or `#`) comments out the remainder of the `WHERE` clause, bypassing the password comparison completely.

---

## Tracing the Query Parser & Boolean Tautologies

When an application displays database error messages or exhibits different response lengths/HTTP codes between valid and invalid SQL syntax, an auditor can confirm the injection context immediately in a lab:

```bash
# 1. Confirm unbalanced quote syntax error in an authorized lab
curl -i -s -X POST http://lab.local:8080/login \
  -d "username=admin'&password=x"

# 2. Verify boolean tautology / comment truncation behavior
curl -i -s -X POST http://lab.local:8080/login \
  -d "username=admin' OR 1=1 -- &password=x"
```

Note the subtle difference between **MySQL/MariaDB** and **SQLite/PostgreSQL**:
- In **MySQL**, `--` requires a following whitespace character (`-- `) or `#` to start a comment.
- In **SQLite and PostgreSQL**, `--` starts a single-line comment even without a trailing space, while `#` is *not* a comment character (in PostgreSQL `#` is an operator).

If the vulnerable endpoint returns query rows (e.g., a search box), matching the original `SELECT` column count with `ORDER BY` or `UNION SELECT NULL, ...` lets an auditor map how many columns the template renders.

---

## Why Blocklists and Naive Escaping Fail

Teams occasionally try to patch SQL injection with regex filters (`preg_replace('/\b(OR|UNION|SELECT)\b/i', '', $input)`) or `addslashes()`. Both approaches break down quickly:
- **Keyword stripping** fails against nested tokens (`UNIunionON`), alternate boolean operators (`||`), or SQL functions.
- **Character-set mismatches** (such as multi-byte GBK encodings in legacy MySQL setups) can swallow a backslash added by `addslashes()`, leaving an unescaped single quote intact.
- **Numeric contexts** (`WHERE id = $id`) have no quotes at all, meaning quote-escaping does zero work.

---

## Parameterized Queries Across PHP PDO & Python

The only structural defense is **prepared statements (parameterized queries)**, where the SQL template is compiled into an Abstract Syntax Tree (AST) *before* user values are transmitted as typed parameters.

In **PHP PDO**, one critical configuration detail is often missed: set `PDO::ATTR_EMULATE_PREPARES => false` so the database driver uses **native server-side prepared statements** instead of client-side string interpolation:

```php
<?php
declare(strict_types=1);

$pdo = new PDO(
    'mysql:host=127.0.0.1;dbname=app_db;charset=utf8mb4',
    $_ENV['DB_USER'],
    $_ENV['DB_PASS'],
    [
        PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES   => false,
    ]
);

$stmt = $pdo->prepare('SELECT id, username, password_hash, role FROM users WHERE username = :username LIMIT 1');
$stmt->execute([':username' => $username]);
$user = $stmt->fetch();

if ($user && password_verify($password, $user['password_hash'])) {
    // Authenticated safely: password never touches SQL syntax
}
```

What about SQL clauses that **cannot** be parameterized, such as table names, column names, or `ORDER BY` directions? Map those strictly against a hardcoded allowlist:

```python
import sqlite3

ALLOWED_SORT_COLUMNS = {
    "created": "created_at",
    "title": "title",
}

def search_articles(conn: sqlite3.Connection, term: str, sort_key: str) -> list[dict]:
    sort_col = ALLOWED_SORT_COLUMNS.get(sort_key, "created_at")
    # Safe: sort_col comes exclusively from ALLOWED_SORT_COLUMNS; term is bound
    query = f"SELECT id, title, created_at FROM articles WHERE title LIKE ? ORDER BY {sort_col} DESC"
    rows = conn.execute(query, (f"%{term}%",)).fetchall()
    return [dict(r) for r in rows]
```

---

## Verification & Schema Least Privilege

- **Enforce `ATTR_EMULATE_PREPARES => false`** in PHP PDO and use bound placeholders (`?` or `:name`) across every query.
- **Allowlist dynamic identifiers** (`ORDER BY`, column filters) via static dictionaries—never interpolate raw request keys.
- **Suppress raw SQL errors in HTTP responses**; log full exceptions internally while returning generic `400`/`500` responses to clients.
- **Apply database least privilege:** The web application's DB role should only hold `SELECT`, `INSERT`, `UPDATE`, and `DELETE` on application tables—never `FILE`, `SUPER`, or DDL privileges (`DROP`, `ALTER`).

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/linux/suimaid.gif)
