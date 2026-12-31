---
title: "Root-Me — LDAP Filter Injection & RFC 4515 Escaping Controls"
description: "Properly escaping distinguished names and search filters in directory lookups — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2023-02-21"
slug: "rootme-ldap-filter-injection-and-escaping"
category: "Web"
series: "rootme"
seriesOrder: 6
difficulty: "Intermediate"
tags: ["rootme", "web", "auth-bypass", "api-security"]
officialUrl: "https://www.root-me.org/"
featured: false
comments: true
readingTime: 4
---

Yahallo — **SuiiKawaii** here! 👋✨ Wrapping up this batch of Root-Me Web notes, we're tackling **Root-Me — LDAP Filter Injection & RFC 4515 Escaping Controls**. Directory services power enterprise SSO and internal portals everywhere, yet LDAP's Polish prefix notation trips up developers who assume SQL-style quote escaping protects directory lookups.

![Suisei Intro](/assets/images/picoctf/suisei-6.gif)

---

## Directory Lookups & Prefix Filter Grammar

Unlike SQL, LDAP search filters use parenthesized **Polish prefix notation** defined in **RFC 4515**. Operators (`&` for AND, `|` for OR, `!` for NOT) sit *before* their operand clauses, and every clause is wrapped in parentheses:

```text
# Intended filter: authenticate user "alice"
(&(uid=alice)(mail=alice@example.internal))

# Injected filter when uid is "alice)(|(uid=*)"
(&(uid=alice)(|(uid=*)(mail=alice@example.internal))
```

Notice what happens inside the directory server's filter parser: the `)` after `alice` closes `(uid=...)`, and `(|(uid=*)` opens an OR clause matching *any* entry with a `uid` attribute! Even worse, unlike SQL, LDAP does **not** have a prepared-statement protocol for search filters—meaning proper contextual escaping is mandatory whenever user input enters a filter string.

---

## How Wildcards & Parentheses Alter LDAP Queries

In LDAP filters, five characters carry special syntactic meaning under RFC 4515:
- `*` — Substring wildcard (matches zero or more characters; `(attr=*)` acts as a presence check!)
- `(` and `)` — Filter grouping delimiters
- `\` — Escape prefix
- `\0` (`0x00`) — NUL byte terminator

If an application checks credentials or looks up users with `(&(uid=$user)(userPassword=$pass))`, submitting `*` for both fields turns the query into `(&(uid=*)(userPassword=*))`, matching the first directory object that has both attributes—often a service or admin account.

---

## Blind Attribute Enumeration Mechanics

Even when an endpoint only returns a boolean outcome (`200 OK` vs `401 Unauthorized` or "User found" vs "Not found"), unescaped wildcards enable character-by-character blind enumeration of attributes such as `sn`, `mail`, or `pager`:

```bash
# Safe lab demonstration against a local OpenLDAP container
# Testing whether an attribute starts with a specific prefix via wildcard
ldapsearch -x -H ldap://127.0.0.1:389 \
  -b "dc=lab,dc=internal" \
  "(&(uid=suisei)(description=star*))" dn
```

Because `star*` matches any `description` beginning with `star`, an application that exposes a `true`/`false` branch based on non-empty `ldap_search` results acts as an oracle for attribute values—unless `*` and parentheses are escaped before building the filter.

---

## RFC 4515 Filter Escaping vs. RFC 4514 DN Escaping

A subtle but critical distinction in directory security is that **LDAP Search Filters (RFC 4515)** and **Distinguished Names / DNs (RFC 4514)** use completely different escaping rules! Escaping a search filter with a DN helper—or vice versa—leaves injection paths open.

| Context | Standard | Metacharacters | Escape Format |
|---|---|---|---|
| Search Filter (`(uid=...)`) | RFC 4515 | `\`, `*`, `(`, `)`, `\0` | Hex byte: `\5c`, `\2a`, `\28`, `\29`, `\00` |
| Distinguished Name (`cn=...,dc=...`) | RFC 4514 | `\`, `,`, `+`, `"`, `<`, `>`, `;`, `=`, `#`, leading/trailing space | Backslash `\` or `\HH` hex |

In Python (`ldap3`), always pick the matching helper from `ldap3.utils.conv`:

```python
from ldap3 import Connection, Server, SUBTREE
from ldap3.utils.conv import escape_filter_chars

def find_user_dn(server_uri: str, bind_dn: str, bind_pw: str, username: str) -> str | None:
    # RFC 4515 escaping converts *, (, ), \, and NUL to \2a, \28, \29, \5c, \00
    safe_uid = escape_filter_chars(username)
    search_filter = f"(&(objectClass=inetOrgPerson)(uid={safe_uid}))"

    server = Server(server_uri)
    with Connection(server, user=bind_dn, password=bind_pw, auto_bind=True) as conn:
        conn.search(
            search_base="ou=people,dc=example,dc=internal",
            search_filter=search_filter,
            search_scope=SUBTREE,
            attributes=["dn"],
        )
        if len(conn.entries) != 1:
            return None
        return conn.entries[0].entry_dn
```

In PHP, `ldap_escape()` takes a dedicated flag (`LDAP_ESCAPE_FILTER` vs `LDAP_ESCAPE_DN`) so both contexts stay cleanly separated:

```php
<?php
declare(strict_types=1);

function authenticateLdapUser($ldapConn, string $username, string $password): bool
{
    if ($username === '' || $password === '') {
        return false; // Crucial: reject empty passwords so anonymous LDAP bind is never attempted
    }

    $safeUser = ldap_escape($username, '', LDAP_ESCAPE_FILTER);
    $filter   = sprintf('(&(objectClass=inetOrgPerson)(uid=%s))', $safeUser);

    $result  = ldap_search($ldapConn, 'ou=people,dc=example,dc=internal', $filter, ['dn']);
    $entries = ldap_get_entries($ldapConn, $result);
    if (($entries['count'] ?? 0) !== 1) {
        return false;
    }

    // Verify credentials via an actual LDAP bind as the resolved DN, never via filter comparison
    return @ldap_bind($ldapConn, $entries[0]['dn'], $password);
}
```

---

## Secure Bind Authentication & Hardening

- **Never authenticate passwords inside an LDAP search filter:** Resolve the single matching user DN first using an RFC 4515-escaped filter, then call `ldap_bind` / `Connection(..., user=user_dn, password=password)`.
- **Reject empty passwords before binding:** Per RFC 4513, an LDAP simple bind with a DN and an empty password can fall back to an **unauthenticated/anonymous bind** that succeeds on permissive servers!
- **Match escaping to context:** Use RFC 4515 escaping (`LDAP_ESCAPE_FILTER` / `escape_filter_chars`) for search filters and RFC 4514 escaping (`LDAP_ESCAPE_DN`) for DNs.
- **Enforce LDAPS or StartTLS** with certificate verification so directory bind credentials are never exposed on the wire.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/suihi.gif)
