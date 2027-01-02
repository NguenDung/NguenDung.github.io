---
title: "Hack The Box — Vaccine: PostgreSQL Injection & Restricted sudo Editors"
description: "Examining PostgreSQL `COPY TO PROGRAM` risk when web apps connect as superuser, plus why granting `sudo vi` equals full root access."
pubDate: "2025-06-13"
slug: "htb-starting-point-vaccine-sqli-and-sudo-vi"
category: "Web"
series: "hackthebox"
seriesOrder: 11
difficulty: "Beginner"
tags: ["hackthebox","web","sql-injection","priv-esc","linux"]
officialUrl: "https://profile.hackthebox.com/profile/01a2bbfa-b13a-760c-942d-f93a41c479c3"
featured: false
comments: true
readingTime: 4
---

Halloo — **SuiiKawaii** here! 💙✨ Today we're walking through **Hack The Box — Vaccine**, a beginner-friendly box with two rock-solid engineering lessons: why connecting a web app to **PostgreSQL as superuser** turns SQL injection directly into OS command execution, and why granting **`sudo /bin/vi`** on a single config file effectively hands out full `root` access.

![Suisei Intro](/assets/images/advice/suihi.gif)

---

## Box Overview & Attack Chain

Vaccine illustrates how two overly permissive configurations chain together across layers:
1. **Web / Database Layer:** A PHP search endpoint interpolates user input directly into a PostgreSQL query, and the PHP application connects using the `postgres` superuser role.
2. **Host / Privilege Layer:** After landing as the `postgres` OS user, `sudo -l` reveals permission to launch `/bin/vi` as `root` against `pg_hba.conf`. Because `vi` supports arbitrary shell escapes, restricting the filename argument provides zero containment.

---

## Why PostgreSQL Superuser + SQLi Turns Into OS Execution

PostgreSQL allows superusers (and members of the built-in `pg_execute_server_program` role introduced in PostgreSQL 11) to execute operating-system commands via `COPY ... TO PROGRAM` and `COPY ... FROM PROGRAM`. This feature exists for legitimate DBA pipelines such as streaming compressed backups (`gzip`) or ETL tools—but when a web app authenticates as `postgres`, any stacked SQL injection query can invoke OS commands under the `postgres` system account.

Here is the classic PHP mistake that enables stacked queries and injection:

```php
<?php
// VULNERABLE: raw string interpolation inside pg_query()
$search = $_GET['search'] ?? '';
$sql = "SELECT id, name, category FROM vaccines WHERE name ILIKE '%" . $search . "%';";
$result = pg_query($dbconn, $sql);

// HARDENED: bound parameters via pg_query_params() prevent query-structure alteration
$stmt = "SELECT id, name, category FROM vaccines WHERE name ILIKE $1;";
$safe_result = pg_query_params($dbconn, $stmt, ['%' . $search . '%']);
```

Unlike `mysqli_query()` in MySQL (which disables stacked queries by default), PHP's `pg_query()` forwards multiple semicolon-separated statements to libpq unless parameterized with `pg_query_params()` or PDO prepared statements (`PDO::prepare`).

---

## Fixing the Database Layer: Least Privilege & Role Auditing

Even if a SQL injection flaw slips into a codebase, **database role separation** prevents it from immediately becoming an OS shell. Never connect web applications as `postgres` or grant `pg_execute_server_program`:

```sql
-- Create a dedicated, non-superuser role for the web backend
CREATE ROLE webapp_ro WITH LOGIN PASSWORD 'replace-with-vault-secret'
    NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;

REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO webapp_ro;
GRANT SELECT ON TABLE vaccines TO webapp_ro;

-- Audit any roles holding superuser or OS-program execution rights
SELECT r.rolname, r.rolsuper,
       pg_has_role(r.oid, 'pg_execute_server_program', 'member') AS can_exec_program
FROM pg_roles r
WHERE r.rolcanlogin = true;
```

Running that audit query routinely guarantees no service account silently inherited `rolsuper` or `pg_execute_server_program`.

---

## Why `sudo /bin/vi` Is Equivalent to Full Root

Once inside the host as `postgres`, checking `sudo -l` highlights a very common misconfiguration:

```bash
postgres@vaccine:~$ sudo -l
Matching Defaults entries for postgres on vaccine:
    env_reset, mail_badpass, secure_path=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

User postgres may run the following commands on vaccine:
    (ALL : ALL) /bin/vi /etc/postgresql/11/main/pg_hba.conf
```

On the surface, restricting `vi` to a single file looks safe. In reality, `vi` (along with `vim`, `nano`, `less`, `more`, `man`, and `awk`) includes built-in shell execution features. Inside `vi`, typing `:!sh` or `:set shell=/bin/sh` followed by `:shell` forks a child shell directly from the `vi` process—inheriting `euid=0` (`root`).

The right primitive for delegated config editing is **`sudoedit`** (`sudo -e`):

```text
# /etc/sudoers.d/pg-config-edit
# Safe delegation: sudo copies pg_hba.conf to a temp file, drops to postgres's UID
# to launch the editor, then copies validated edits back as root.
postgres ALL=(root) sudoedit /etc/postgresql/11/main/pg_hba.conf
```

With `sudoedit`, the editor itself never runs with root privileges, so any `:!sh` escape inside `vi` stays confined to the unprivileged `postgres` user. Furthermore, lock down `/etc/postgresql/11/main/pg_hba.conf` to `scram-sha-256` instead of `trust` or `md5` for local TCP connections so compromised credentials cannot be replayed easily across hosts. (If a non-editor binary legitimately requires direct `sudo` invocation, `Defaults!COMMAND noexec` can block `execve` child spawns via `LD_PRELOAD`, though `sudoedit` remains far cleaner for file edits.)

---

## Hardening Takeaways

- **Parameterize every query:** Use `pg_query_params()` or PDO prepared statements—never concatenate request parameters into SQL strings.
- **Drop DB superuser connections:** Audit `pg_roles` and bind web services to least-privilege roles without `pg_execute_server_program`.
- **Ban interactive editors in `sudoers`:** Replace `sudo vi` / `sudo nano` with `sudoedit` and explicit file paths.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/narnia/sui.gif)
