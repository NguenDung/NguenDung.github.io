---
title: "Hack The Box Tier 1 — Appointment & Sequel (SQL & DB Hygiene)"
description: "HTB Starting Point Tier 1 notes for Appointment and Sequel: understanding authentication query flaws, parameterized statements, and MySQL network binding."
pubDate: "2024-10-11"
slug: "htb-tier1-appointment-and-sequel"
category: "Web"
series: "hackthebox"
seriesOrder: 2
difficulty: "Beginner"
tags: ["hackthebox", "web", "sql-injection", "auth-bypass"]
officialUrl: "https://app.hackthebox.com/starting-point"
comments: true
readingTime: 5
---

In a typical PHP-and-MariaDB stack, database security breaks in one of two places: either the application concatenates untrusted HTTP input straight into an SQL command string, or the database daemon leaves an unauthenticated TCP socket listening on every interface. **Appointment** and **Sequel** isolate those exact two failure modes back-to-back, making them an ideal pair for studying the boundary between query parsing and socket/identity hygiene.

![Suisei Pad](/assets/images/bandit/suipad.gif)

## Two Failure Modes on the Same Data Path

Tracing a login request from the browser down to storage shows where each control belongs:

```text
[HTTP POST Form] ---> [PHP App / SQL Driver] ---> [TCP 3306 / Unix Socket] ---> [MariaDB Engine]
                             ^                                ^
                      Appointment fails here           Sequel fails here
                     (string interpolation)          (0.0.0.0 + blank root)
```

Securing the SQL parser does nothing if port `3306/tcp` accepts unauthenticated remote connections, and firewalling `3306/tcp` does nothing if the web application itself hands attackers arbitrary SQL execution over `localhost`.

## Appointment: SQL Lexing vs. Native Prepared Statements

When PHP builds a query via string interpolation, the MariaDB SQL parser receives one flat character stream and cannot distinguish developer-written grammar from user-supplied characters:

```php
<?php
// VULNERABLE: raw string interpolation allows input to reshape the SQL AST
$username = $_POST['username'] ?? '';
$password = $_POST['password'] ?? '';

$sql = "SELECT id, username FROM users WHERE username = '$username' AND password = '$password'";
$result = $mysqli->query($sql);
```

Submitting `admin'#` or `admin' OR 1=1-- -` closes the opening single quote around `$username` and injects new syntax tokens:

```sql
SELECT id, username FROM users WHERE username = 'admin' OR 1=1-- -' AND password = ''
```

Notice a small MySQL/MariaDB parser detail that trips up many beginners: `--` alone is *not* treated as a comment in MariaDB unless followed by whitespace (such as `-- -` or `-- `), whereas `#` starts a comment immediately without trailing space. Either way, `1=1` forces the `WHERE` predicate to evaluate true and returns the first user record regardless of `$password`.

Switching to **native prepared statements** fixes this structurally at the wire protocol level. Instead of sending one interpolated SQL string via `COM_QUERY`, the driver sends the SQL template first (`COM_STMT_PREPARE`) so MariaDB compiles the abstract syntax tree (AST) in advance, and then transmits user values separately (`COM_STMT_EXECUTE`) as typed scalar parameters:

```php
<?php
// SECURE: AST compiled separately; bound parameters never re-enter the SQL lexer
$pdo = new PDO($dsn, $dbUser, $dbPass, [
    PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
    PDO::ATTR_EMULATE_PREPARES   => false,
    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
]);

$stmt = $pdo->prepare('SELECT id, username, password_hash FROM users WHERE username = :username LIMIT 1');
$stmt->execute(['username' => $_POST['username'] ?? '']);
$user = $stmt->fetch();

if ($user && password_verify($_POST['password'] ?? '', $user['password_hash'])) {
    session_regenerate_id(true);
    $_SESSION['user_id'] = $user['id'];
}
```

Why does `PDO::ATTR_EMULATE_PREPARES => false` matter? By default in many PHP builds, PDO *emulates* prepared statements client-side by quoting strings inside PHP before sending `COM_QUERY`. Disabling emulation forces the database engine to perform real parameter binding natively, eliminating character-set quoting edge cases (such as legacy multi-byte GBK sequences) and preserving clean query-plan caching. Pairing it with `password_verify()` (bcrypt or Argon2id) ensures that even a separate read-only leak does not expose plaintext user passwords.

One critical real-world caveat: prepared statements only bind **literal values** (`WHERE`, `INSERT VALUES`, `SET`). They cannot parameterize structural SQL identifiers such as table names, column names, or `ORDER BY` directions. Whenever an endpoint lets users sort or filter by column name, map the input against an explicit server-side allowlist array before interpolating the validated identifier. Also verify a dummy bcrypt/Argon2id hash when `$user` is missing so failed logins do not leak valid usernames via response timing differences, and configure `PDO::ERRMODE_EXCEPTION` to write full stack traces only to internal server logs while returning a generic `401` or `500` response to the browser—raw SQL syntax errors handed back to HTTP clients leak table schemas immediately.

## Sequel: Socket Exposure, Auth Plugins & File Primitives

**Sequel** skips HTTP entirely. Scanning the target shows MariaDB listening directly on `3306/tcp`:

```bash
nmap -sV -p 3306 10.129.x.x
# PORT     STATE SERVICE VERSION
# 3306/tcp open  mysql   MariaDB (unauthorized / open access)
```

On a Linux host, two commands reveal how a misconfiguration like this happens:

```bash
# Inspect listening addresses and inspect MariaDB account authentication plugins
ss -tlnp | grep 3306
mysql -e "SELECT User, Host, plugin, authentication_string FROM mysql.user;"
```

Three dangerous defaults often combine in lab or rushed staging deployments:
1. **Wildcard TCP binding (`0.0.0.0:3306`):** When `bind-address` is commented out or set to `0.0.0.0`, MariaDB accepts connections across every network interface instead of loopback or a dedicated backend VLAN.
2. **Remote `root@%` without `unix_socket`:** Modern Debian/Ubuntu MariaDB packages configure `root@localhost` to authenticate via the `unix_socket` plugin (requiring local OS `root` UID via `SO_PEERCRED` on `/run/mysqld/mysqld.sock`). Creating `root@%` with `mysql_native_password` and an empty `authentication_string` bypasses that OS check over TCP, whereas stronger plugins like `ed25519` or `caching_sha2_password` require explicit cryptographic verification.
3. **Enabled file I/O primitives:** When `local_infile` is left enabled (`ON`) or `secure_file_priv` is unset (`""`), an attacker with SQL access can read arbitrary local files (`LOAD DATA LOCAL INFILE`) or drop web shells (`SELECT ... INTO OUTFILE`) wherever the `mysql` user can write. Check those runtime variables directly during host audits (`SHOW VARIABLES WHERE Variable_name IN ('local_infile', 'secure_file_priv', 'bind_address');`).

## Hardening MariaDB & Verifying Socket Isolation

Lock down the daemon configuration so single-host web apps communicate only over `127.0.0.1` (or `/run/mysqld/mysqld.sock`) and disable dangerous file-transfer directives:

```ini
# /etc/mysql/mariadb.conf.d/50-server.cnf
[mysqld]
bind-address            = 127.0.0.1
skip-name-resolve       = 1
local_infile            = 0
secure_file_priv        = /var/lib/mysql-files
skip-symbolic-links     = 1
```

Next, strip anonymous users, drop remote `root` grants, and create a least-privilege application account restricted to the exact database schema and client host:

```sql
DELETE FROM mysql.global_priv WHERE User = '';
DELETE FROM mysql.global_priv WHERE User = 'root' AND Host NOT IN ('localhost', '127.0.0.1', '::1');

CREATE USER IF NOT EXISTS 'booking_app'@'127.0.0.1'
  IDENTIFIED BY 'Replace-With-32Byte-Random-Secret!';
GRANT SELECT, INSERT, UPDATE ON appointments_db.* TO 'booking_app'@'127.0.0.1';
FLUSH PRIVILEGES;
```

After `systemctl restart mariadb`, confirm the change from both sides—verify `ss -tlnp | grep 3306` prints `127.0.0.1:3306` (never `0.0.0.0:3306`), verify `SHOW GRANTS FOR 'booking_app'@'127.0.0.1';` lists only schema-scoped DML privileges, and test from a remote host that `mysql -h <SERVER_IP> -u root` fails with connection refused at the TCP layer before any MariaDB handshake occurs. For multi-tier deployments where the database must live on a separate host, bind to the private interface IP, enforce TLS (`require_secure_transport = ON`), and restrict `3306/tcp` via `nftables` or cloud security groups exclusively to the app server's private IP.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/aboutme/imin.gif)
