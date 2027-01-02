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
readingTime: 5
---

Most developers treat SQL injection as a data-disclosure bug—an attacker dumps a `users` table, maybe bypasses a login check, and the blast radius stops at the database. On PostgreSQL, that mental model breaks down the moment an application connects as `postgres` (or any role with `pg_execute_server_program`). Because PHP's legacy `pg_query()` sends raw SQL over `libpq`'s Simple Query protocol, a single semicolon inside an injectable `ILIKE` filter becomes a stacked `COPY ... TO PROGRAM` statement that forks `/bin/sh` on the database host.

**Hack The Box — Vaccine** pairs that exact database trust failure with a textbook host privilege mistake: a `sudoers` rule permitting `/bin/vi` on `pg_hba.conf`. Even though the rule pins a single filename, `vi` has an interactive shell escape built straight into its command mode.

![Suisei Intro](/assets/images/advice/suihi.gif)

---

## Tracing the Two-Layer Trust Collapse

Vaccine is a short lab, yet its failure chain maps cleanly onto production architectures where web containers share a host or socket with PostgreSQL:

```text
  HTTP ?search='; ... --
         │
         ▼
  PHP pg_query()  ──(libpq PQexec / Simple Query 'Q')──▶ PostgreSQL backend (role: postgres)
                                                               │
                                                               ▼  COPY ... TO PROGRAM
                                                        popen("/bin/sh -c ...") [uid=postgres]
                                                               │
                                                               ▼  sudo /bin/vi .../pg_hba.conf
                                                        vi :!sh  ──▶ child shell [euid=0 / root]
```

Two separate boundaries fail back to back:
1. **Query & DB Role Boundary:** PHP interpolates a query string into `pg_query()` while authenticating as the cluster superuser.
2. **Host Delegation Boundary:** The `postgres` OS user is allowed to launch an interactive editor as `root` via `sudo` without privilege separation.

---

## Inside `libpq`, `pg_query()`, and `COPY ... TO PROGRAM`

Under the hood, PostgreSQL speaks two distinct query sub-protocols over its wire format:

- **Simple Query (`Q` message, `PQexec`):** Accepts a single string that may contain multiple semicolon-delimited statements. PostgreSQL parses and executes each statement sequentially inside the same backend session. PHP's `pg_query()` uses this path.
- **Extended Query (`Parse` / `Bind` / `Execute`, `PQexecParams`):** Enforces a single SQL statement per call and transmits parameter values out-of-band in `Bind` messages, never re-parsed as SQL tokens. PHP's `pg_query_params()` and native `PDO_PGSQL` prepared statements use this path.

Here is how the vulnerable filter vs. the wire-safe version behaves in PHP:

```php
<?php
// VULNERABLE: Simple Query protocol allows stacked statements after `;`
$search = $_GET['search'] ?? '';
$sql = "SELECT id, name, category FROM vaccines WHERE name ILIKE '%" . $search . "%';";
$result = pg_query($dbconn, $sql);

// HARDENED: Extended Query protocol binds $1 outside the SQL AST
$stmt = "SELECT id, name, category FROM vaccines WHERE name ILIKE $1;";
$safe_result = pg_query_params($dbconn, $stmt, ['%' . $search . '%']);
```

Why does stacked execution matter so much more on PostgreSQL than on a typical MySQL setup? Since PostgreSQL 9.3, `COPY table FROM PROGRAM 'cmd'` and `COPY (query) TO PROGRAM 'cmd'` let the backend process invoke `popen()` directly from the server's OS context. PostgreSQL 11 moved this capability into a dedicated predefined role, `pg_execute_server_program`, so administrators wouldn't need to hand out full `SUPERUSER` just for ETL or `gzip` backup streams. However, `rolsuper` implicitly bypasses all role checks—so any web backend connecting as `postgres` still retains direct OS execution.

One subtle edge case: `PDO_PGSQL` with `PDO::ATTR_EMULATE_PREPARES => true` falls back to client-side string interpolation and Simple Query messages, silently re-enabling stacked statements if an older driver setting or custom wrapper turns emulation on. Always disable emulation (`$pdo->setAttribute(PDO::ATTR_EMULATE_PREPARES, false)`) and remember that bound parameters only protect *values*—dynamic column names in `ORDER BY` or `LIMIT` clauses still require an explicit allowlist.

---

## Least-Privilege Database Role Separation

Even if a SQL injection bug slips past code review in a dynamic report query, role isolation stops it from becoming an OS shell. A web application should never authenticate as `postgres`, own schema objects, or inherit `pg_execute_server_program`:

```sql
-- Dedicated read-only role with zero OS or DDL privileges
CREATE ROLE webapp_ro WITH LOGIN PASSWORD 'replace-with-vault-secret'
    NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;

REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO webapp_ro;
GRANT SELECT ON TABLE vaccines TO webapp_ro;

-- Audit every login-capable role for superuser or OS program execution
SELECT r.rolname,
       r.rolsuper,
       r.rolbypassrls,
       pg_has_role(r.oid, 'pg_execute_server_program', 'member') AS can_exec_program,
       pg_has_role(r.oid, 'pg_read_server_files', 'member')      AS can_read_fs,
       pg_has_role(r.oid, 'pg_write_server_files', 'member')     AS can_write_fs
FROM pg_roles r
WHERE r.rolcanlogin = true
ORDER BY r.rolname;
```

Check `pg_read_server_files` and `pg_write_server_files` in the same query: even without `PROGRAM` execution, those roles allow reading `/etc/passwd` or writing SSH keys/cron fragments as the `postgres` OS user via `COPY ... FROM/TO '/path'`.

---

## Why `sudo /bin/vi <file>` Collapses Into Root

Once you have command execution as `postgres`, `sudo -l` exposes the second flaw:

```bash
postgres@vaccine:~$ sudo -l
Matching Defaults entries for postgres on vaccine:
    env_reset, mail_badpass, secure_path=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

User postgres may run the following commands on vaccine:
    (ALL : ALL) /bin/vi /etc/postgresql/11/main/pg_hba.conf
```

Pinning the path to `pg_hba.conf` creates a false sense of containment. `sudo` only controls `argv` passed to `execve("/bin/vi", ...)`; once `vi` is running with `euid=0`, `sudo` is no longer in the execution path. Inside `vi`, typing `:!sh`—or `:set shell=/bin/sh` followed by `:shell`—calls `fork()` + `execve()` directly from the `vi` process, handing the operator an interactive root shell. The exact same escape applies to `vim`, `nano` (`^R^X`), `less` (`!sh`), `more`, `man`, and `awk`.

The correct primitive for delegated configuration edits is **`sudoedit`** (alias `sudo -e`):

```text
# /etc/sudoers.d/pg-config-edit
postgres ALL=(root) sudoedit /etc/postgresql/11/main/pg_hba.conf
```

With `sudoedit`, `sudo` performs three safer steps:
1. Reads the target file as `root` into a temporary file owned by `postgres` (modern `sudo` builds verify directory permissions along the path to prevent symlink races).
2. Drops privileges completely back to `postgres`'s UID/GID before launching `$EDITOR`.
3. Waits for the editor to exit, then copies the modified bytes back into `pg_hba.conf` as `root`.

Because `vi` never runs with `euid=0`, `:!sh` only spawns an unprivileged `postgres` shell. Note that `Defaults!COMMAND noexec` in `sudoers` (which injects `sudo_noexec.so` via `LD_PRELOAD` to intercept `execve()`) is sometimes used as a bandage for non-editor tools, but it is brittle—statically linked binaries or binaries that scrub `LD_PRELOAD` bypass it. For editing files, `sudoedit` is the only clean mechanism.

---

## Production Hardening & Detection Checks

Beyond fixing the PHP query layer and `sudoers`, verify host authentication and telemetry around PostgreSQL:

- **Audit `pg_hba.conf` authentication methods:** Replace legacy `trust` or `md5` lines on local TCP sockets (`127.0.0.1/32`, `::1/128`) with `scram-sha-256` so captured hashes or local sockets cannot be trivially replayed.
- **Inspect runtime PostgreSQL configuration and logs:** Verify `log_statement = 'mod'` (or `ddl`) and monitor for unexpected `COPY ... PROGRAM` events in `postgresql-*.log`.
- **Alert on unexpected child processes via `auditd`:** Watch for `postgres` spawning shells or `vi` spawning `sh`/`bash` under `euid=0`:

```bash
# /etc/audit/rules.d/60-postgres-exec.rules
-a always,exit -F arch=b64 -S execve -F uid=postgres -k pg_child_exec
-w /etc/postgresql/11/main/pg_hba.conf -p wa -k pg_hba_change
```

- **Verify live `sudoers` policies:** Run `visudo -c` and grep `/etc/sudoers*` for interactive editors (`vi`, `vim`, `nano`, `less`, `pico`, `emacs`)—every match should be migrated to `sudoedit`.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/narnia/sui.gif)
