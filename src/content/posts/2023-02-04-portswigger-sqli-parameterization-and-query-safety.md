---
title: "PortSwigger Academy — SQL Query Structure & Parameterized Defense"
description: "Understanding how string-concatenated SQL statements fail, how query parsers distinguish code from data, and how prepared statements eliminate injection classes."
pubDate: "2023-02-10"
slug: "portswigger-sqli-parameterization-and-query-safety"
category: "Web"
series: "portswigger"
seriesOrder: 1
difficulty: "Beginner"
tags: ["portswigger", "web", "sql-injection", "burp-suite", "api-security"]
featured: false
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ Today we're examining **PortSwigger Academy — SQL Query Structure & Parameterized Defense**, focusing on how relational query parsers separate SQL grammar from user data—and why string concatenation destroys that boundary.

![Suisei Intro](/assets/images/picoctf/suisei-4.gif)

---

## How SQL Parsers Read Code vs. Data

When a web backend builds a database query, it expects user input—such as a product category filter (`?category=Gifts`)—to behave strictly as a **scalar literal** inside a `WHERE` clause. However, if the application formats the SQL string manually before handing it to the database driver, the SQL engine receives a single flat stream of characters with zero metadata distinguishing template syntax from user-supplied bytes.

Consider the classic PortSwigger product-catalog pattern:

```sql
-- Expected query when category = 'Gifts'
SELECT name, description, price
FROM products
WHERE category = 'Gifts' AND released = 1;

-- Altered AST when an unescaped single quote and comment token enter the stream
SELECT name, description, price
FROM products
WHERE category = 'Gifts'--' AND released = 1;
```

In the second query, the lexer closes the string literal immediately after `Gifts`, treats `--` as a single-line SQL comment, and silently drops `AND released = 1` from the abstract syntax tree (AST). Even worse, appending a `UNION SELECT` clause can reshape the result set itself when column counts and types align.

---

## Why Escaping and Denylists Break

A common anti-pattern in legacy codebases is trying to "sanitize" SQL strings by stripping single quotes, blocking keywords like `UNION` or `SELECT`, or calling naive backslash-escaping helpers. Those defenses fail reliably for three reasons:

1. **Numeric and unquoted contexts:** Parameters used outside quotes (e.g., `WHERE id = 42` or `LIMIT 10`) do not require a single quote to break out of data context.
2. **Charset and parser mismatches:** Multi-byte encodings (such as GBK) or database-specific comment styles (`#`, `/* ... */`) can bypass regex filters that assume standard ASCII.
3. **Mutating legitimate data:** Stripping quotes or apostrophes corrupts real user strings like `O'Reilly` or `Women's Shoes`.

---

## Wire-Protocol Separation with Prepared Statements

Parameterized queries (prepared statements) solve the problem structurally rather than cosmetically. Instead of interpolating strings, the application sends the SQL **template** first so the database compiles its execution plan before any user value is evaluated.

In PostgreSQL's extended query protocol (`Parse` -> `Bind` -> `Execute`) or MySQL's binary protocol (`COM_STMT_PREPARE`), placeholders (`$1`, `%s`, or `?`) are bound strictly as typed values:

```python
import psycopg

def list_released_products(conn: psycopg.Connection, category: str) -> list[tuple]:
    # The query template is parsed independently of `category`.
    # Even if `category` contains `' OR 1=1--`, PostgreSQL treats it as literal text.
    query = """
        SELECT name, description, price
        FROM products
        WHERE category = %s AND released = 1
        ORDER BY price ASC
    """
    with conn.cursor() as cur:
        cur.execute(query, (category,))
        return cur.fetchall()
```

Under the hood, you can see the exact same two-phase separation using raw PostgreSQL SQL `PREPARE` and `EXECUTE`:

```sql
PREPARE get_products (text) AS
    SELECT name, description, price
    FROM products
    WHERE category = $1 AND released = 1;

-- The parser never re-tokenizes $1 as SQL syntax
EXECUTE get_products('Gifts'' OR 1=1--');
```

Because the AST is frozen during `PREPARE`, no character inside `$1` can ever introduce a keyword, comment, or `UNION` branch.

---

## Where Parameterization Does Not Apply: Dynamic Identifiers

Database drivers only allow bound parameters in **expression value positions** (literals inside `WHERE`, `INSERT VALUES`, `SET`, or `LIMIT`). You **cannot** parameterize table names, column names, or `ORDER BY` directions (`ASC`/`DESC`).

When an API supports user-driven sorting or column selection, enforce a strict **static allow-list dictionary** rather than interpolating the query parameter:

```python
ALLOWED_SORT_COLUMNS = {
    "price": "price",
    "name": "name",
    "newest": "created_at",
}
ALLOWED_DIRECTIONS = {"asc": "ASC", "desc": "DESC"}

def list_sorted_products(conn, category: str, sort_key: str, direction: str):
    # Fallback to safe static defaults if untrusted keys are not in the allow-list
    col = ALLOWED_SORT_COLUMNS.get(sort_key, "price")
    order = ALLOWED_DIRECTIONS.get(direction.lower(), "ASC")

    sql = f"""
        SELECT name, price
        FROM products
        WHERE category = %s AND released = 1
        ORDER BY {col} {order}
    """
    with conn.cursor() as cur:
        cur.execute(sql, (category,))
        return cur.fetchall()
```

Notice that `col` and `order` come exclusively from hardcoded constants in server memory—user input never touches the SQL string directly.

---

## Verification & Telemetry

During Burp Suite or automated integration testing, verify both functional lookups and hostile boundary inputs without exposing raw SQL exceptions to HTTP callers:

```python
def test_category_injection_stays_literal(db_conn):
    rows = list_released_products(db_conn, "Gifts' OR 1=1--")
    # Must behave as a literal string lookup returning 0 rows, not all rows
    assert rows == []
```

---

## Production Checklist

- **Enforce bound parameters everywhere:** Audit ORM `.raw()` / `.extra()` calls and string-formatted SQL templates via SAST rules (e.g., Semgrep).
- **Use allow-lists for identifiers:** Map sort fields, table partitions, and directions through static server dictionaries.
- **Apply least-privilege DB roles:** Grant web workers `SELECT/INSERT/UPDATE` only on required schemas—never superuser or file-read privileges.
- **Suppress raw database errors:** Log `psycopg.Error` internals centrally and return generic `400`/`500` responses to clients.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/suisei/chibi.gif)
