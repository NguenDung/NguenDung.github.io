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
readingTime: 6
---

Open a wire trace of a web application querying PostgreSQL and the difference between a vulnerable endpoint and a safe one jumps out before you even read the SQL text: one sends a single flat `Query` (`'Q'`) message, while the other splits SQL parsing and parameter binding into separate protocol frames.

![Suisei Intro](/assets/images/picoctf/suisei-4.gif)

---

## Flat Strings vs. Frozen Syntax Trees

When an API builds a database query by concatenating strings—such as interpolating `?category=Gifts` into a `WHERE` clause—the SQL engine receives one undifferentiated stream of bytes. The lexer has no metadata marking where developer-written SQL stops and user-controlled input begins.

```sql
-- Intended query when category = 'Gifts'
SELECT name, description, price
FROM products
WHERE category = 'Gifts' AND released = 1;

-- Altered syntax tree when an unescaped quote and comment enter the stream
SELECT name, description, price
FROM products
WHERE category = 'Gifts'--' AND released = 1;
```

In the second statement, the lexer terminates the string literal immediately after `Gifts`, interprets `--` as a single-line SQL comment, and drops `AND released = 1` from the abstract syntax tree (AST). Worse, injecting a `UNION SELECT` clause grafts extra rows onto the result set whenever column counts and data types line up.

Here is how the wire boundary differs between string interpolation and true parameterization:

```text
[String Concatenation — Simple Query ('Q')]
  App string: "SELECT ... WHERE category = '" + user_input + "'"
  Driver ──('Q' raw text)──▶ DB Lexer ──▶ Parses user bytes as SQL AST!

[Prepared Statement — Extended Query ('P' / 'B' / 'E')]
  1. Driver ──('P' Parse: "SELECT ... WHERE category = $1")──▶ DB freezes AST
  2. Driver ──('B' Bind:  $1 = "Gifts' OR 1=1--")───────────▶ Typed literal slot
  3. Driver ──('E' Execute)──────────────────────────────────▶ Runs frozen plan
```

In PostgreSQL's extended query protocol, the `Parse` frame (`'P'`) transmits only the parameterized SQL text and optional type OIDs so the server builds and caches the query tree upfront. The `Bind` frame (`'B'`) then attaches raw parameter bytes—explicitly marked as text or binary format codes—into fixed slots, and `Execute` (`'E'`) runs the already-planned portal. Even if you inspect the TCP stream with `tshark -Y pgsql`, the user payload never appears inside a `Parse` or `Query` frame.

---

## Why Escaping, Quote-Stripping, and Denylists Fail

Legacy codebases often try to "sanitize" SQL strings by stripping single quotes, blocking keywords like `UNION` or `SELECT`, or escaping quotes with backslashes. Those defenses fail predictably in production:

1. **Unquoted and numeric contexts:** Expressions like `WHERE id = 42`, `LIMIT 10`, or `OFFSET 0` never sit inside single quotes, so an attacker can append `OR 1=1` or subqueries without typing a single quote character.
2. **Charset and parser mismatches:** Under multibyte encodings like GBK, legacy escaping functions (`addslashes`) prepend `0x5c` (`\`) before `0x27` (`'`). Sending `0xbf27` causes the escaping layer to emit `0xbf5c27`, which the database decodes as one valid two-byte character (`0xbf5c`) followed by an unescaped single quote (`0x27`).
3. **Dialect comment and whitespace tricks:** Regexes checking for `--` and spaces miss MySQL `#` comments, inline `/*comment*/` token separators (`UNION/**/SELECT`), or case/whitespace variants.
4. **Data corruption:** Stripping apostrophes mangles legitimate strings like `O'Reilly` or `Women's Shoes`.

---

## Protocol-Level Separation with Prepared Statements

Parameterized queries fix the boundary structurally. In PostgreSQL's extended query protocol (`Parse` -> `Bind` -> `Execute`) and MySQL's binary protocol (`COM_STMT_PREPARE` -> `COM_STMT_EXECUTE`), placeholders (`$1`, `%s`, or `?`) are bound strictly as typed values after the AST is compiled.

```python
import psycopg

def list_released_products(conn: psycopg.Connection, category: str) -> list[tuple]:
    # The SQL template is parsed independently of `category`.
    # Even `' OR 1=1--` is evaluated strictly as literal text in $1.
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

You can observe the same two-phase lock directly in raw PostgreSQL SQL:

```sql
PREPARE get_products (text) AS
    SELECT name, description, price
    FROM products
    WHERE category = $1 AND released = 1;

-- The parser never re-tokenizes $1 as SQL syntax
EXECUTE get_products('Gifts'' OR 1=1--');
```

**Watch out for emulated prepares and connection poolers:** Some database drivers default to *client-side* string interpolation unless configured otherwise. In PHP's PDO for MySQL, `PDO::ATTR_EMULATE_PREPARES` defaults to `true`, meaning PDO escapes and splices values locally before sending a flat query string rather than using `COM_STMT_PREPARE`. Always disable emulation (`PDO::ATTR_EMULATE_PREPARES => false`) so the database server enforces the AST boundary itself. Likewise, in Python `psycopg` 3, never pass untrusted strings to `cur.mogrify()` and execute the concatenated result manually. Note also that if you sit behind PgBouncer in `transaction` pooling mode, named server-side prepared statements can collide across pooled backend connections unless unnamed extended-query statements or PgBouncer's `max_prepared_statements` support are configured properly—teams sometimes disable server prepares to work around pooler errors without realizing they fell back to client-side string interpolation.

---

## Edge Cases Parameterization Cannot Cover

Database wire protocols only permit bound parameters in **expression value positions** (scalar literals inside `WHERE`, `SET`, `INSERT VALUES`, or `LIMIT`). Three common patterns require extra care:

1. **Dynamic identifiers (`ORDER BY`, table, or column names):** You cannot bind a column name or sort direction with `$1`. Map user keys through a static server-side dictionary with safe defaults:

```python
ALLOWED_SORT_COLUMNS = {
    "price": "price",
    "name": "name",
    "newest": "created_at",
}
ALLOWED_DIRECTIONS = {"asc": "ASC", "desc": "DESC"}

def list_sorted_products(conn, category: str, sort_key: str, direction: str):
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

2. **Dynamic `IN (...)` lists:** Avoid building `f"WHERE id IN ({','.join(ids)})"`. In PostgreSQL, bind a single array parameter (`WHERE id = ANY(%s)`); in SQLite or MySQL, generate `(?, ?, ?)` placeholders matching `len(ids)` and bind the tuple of values separately.
3. **Second-order SQLi and `LIKE` wildcards:** Data stored safely via `INSERT` can still cause injection later if a background job reads that column back out and interpolates it into a raw query. Separately, bound values inside `LIKE %s` still interpret `%` and `_` as wildcards unless escaped in application code.

---

## Auditing, Testing & Production Controls

In automated tests and code reviews, verify both literal handling on hostile inputs and the absence of dynamic SQL sinks across your codebase:

```python
def test_category_injection_stays_literal(db_conn):
    rows = list_released_products(db_conn, "Gifts' OR 1=1--")
    # Must query the literal string and return 0 rows, never dump all products
    assert rows == []
```

Run a targeted Semgrep rule in CI to catch f-strings or `.format()` passed directly to `.execute()`, `.raw()`, or `.extra()`:

```bash
semgrep scan --config p/sql-injection src/
```

For production defense-in-depth:

- **Enforce true server-side prepares** and ban raw string interpolation across ORM escape hatches (`.raw()`, `text()`, `Sequelize.literal()`).
- **Restrict DB role privileges** so web application workers hold only `SELECT`/`INSERT`/`UPDATE` on application schemas—never `SUPERUSER`, `pg_read_file()`, or `xp_cmdshell`.
- **Suppress driver exceptions** at the API boundary: log SQLSTATE codes internally, return generic `400`/`500` responses, and alert on sudden spikes in database syntax errors (`42601` in PostgreSQL).

---

Thanks for keeping your query boundaries at the wire protocol — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/suisei/chibi.gif)
