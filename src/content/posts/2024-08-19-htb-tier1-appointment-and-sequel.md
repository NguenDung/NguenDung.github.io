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
readingTime: 4
---

Halloo **SuiiKawaii** dessu!! ✨ Hack The Box Starting Point's **Appointment** and **Sequel** are great companion labs because they show database security from opposite ends of the stack: one breaks at the **application SQL parser**, and the other breaks at the **network socket and credential layer**. Even as a beginner box pair, the exact same two mistakes show up constantly in real production audits.

![Suisei Pad](/assets/images/bandit/suipad.gif)

## Lab Context: Two Sides of Database Exposure

In **Appointment**, the HTTP login form appears straightforward, yet the backend glues raw POST fields straight into an SQL string. In **Sequel**, there is no web exploit required at all — MariaDB listens openly on `3306/tcp`, and `root` authenticates without a password. Together, they reinforce a core defensive lesson: securing a database requires both **safe query construction** inside your app code and **strict network/identity isolation** at the database daemon.

## Appointment — Tracing SQL String Interpolation

When an application builds SQL statements by concatenating user input, the database engine cannot distinguish between query structure (keywords, operators, comment tokens) and user-supplied data. Consider a classic vulnerable PHP login check:

```php
<?php
// VULNERABLE: raw string interpolation lets input alter SQL syntax
$username = $_POST['username'] ?? '';
$password = $_POST['password'] ?? '';

$sql = "SELECT id, username FROM users WHERE username = '$username' AND password = '$password'";
$result = $mysqli->query($sql);
```

If a client submits `admin' OR 1=1-- -` as `username`, the database parses `SELECT id, username FROM users WHERE username = 'admin' OR 1=1-- -' AND password = ''`.

Because `-- -` comments out the trailing `AND password = ''` clause and `1=1` always evaluates to true, the query returns the first row in `users` regardless of password.

The architectural fix is **parameterized queries (prepared statements)** paired with modern password hashing (`password_verify`), never input blacklisting:

```php
<?php
// SECURE: query structure is pre-compiled; input binds strictly as scalar data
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

Setting `PDO::ATTR_EMULATE_PREPARES => false` ensures MySQL/MariaDB natively compiles the SQL AST separately from bound parameters, eliminating multi-byte encoding edge cases in emulated prepares.

## Sequel — Network Binding & Root Credential Hygiene

In **Sequel**, scanning the lab host reveals port `3306/tcp` reachable over the network:

```bash
# Non-destructive lab service check on port 3306
nmap -sV -p 3306 10.129.x.x
# PORT     STATE SERVICE VERSION
# 3306/tcp open  mysql   MariaDB (unauthorized / open access)

# On the host itself, inspect listening sockets and database account grants
ss -tlnp | grep 3306
mysql -e "SELECT user, host, plugin FROM mysql.user;"
```

If `ss` shows `0.0.0.0:3306` (or `*:3306`) and `mysql.user` lists `root@%` with `mysql_native_password` and an empty authentication string, any host on the network segment can connect directly and dump every schema.

## Locking Down MariaDB Configuration & Privileges

A production-ready database tier follows three rules: bind only to loopback or a private backend VLAN, enforce strong per-application credentials, and disable filesystem/local-infile primitives unless explicitly required.

```ini
# /etc/mysql/mariadb.conf.d/50-server.cnf
[mysqld]
bind-address            = 127.0.0.1
skip-name-resolve       = 1
local_infile            = 0
skip-symbolic-links     = 1
```

Then replace shared `root` access with a dedicated, least-privilege application account scoped to `127.0.0.1` (or the app server's private IP):

```sql
-- Remove anonymous accounts and remote root logins
DELETE FROM mysql.global_priv WHERE User = '';
DELETE FROM mysql.global_priv WHERE User = 'root' AND Host NOT IN ('localhost', '127.0.0.1', '::1');

-- Create a scoped application role instead of granting ALL PRIVILEGES
CREATE USER IF NOT EXISTS 'booking_app'@'127.0.0.1'
  IDENTIFIED BY 'Use-A-Long-Generated-Secret-Here!';
GRANT SELECT, INSERT, UPDATE ON appointments_db.* TO 'booking_app'@'127.0.0.1';
FLUSH PRIVILEGES;
```

After restarting MariaDB (`systemctl restart mariadb`), re-run `ss -tlnp | grep 3306` to verify the socket listens solely on `127.0.0.1:3306`, and confirm that `mysql -h <EXTERNAL_IP> -u root` is rejected at the TCP layer.

## Key Takeaways

- **Separate code from data:** Native prepared statements (`ATTR_EMULATE_PREPARES => false`) ensure SQL keywords cannot be injected through form fields.
- **Hash credentials properly:** Even if read access leaks via another bug, `password_hash()` (bcrypt/Argon2id) prevents instant plaintext credential compromise.
- **Close unnecessary DB sockets:** Keep `3306/tcp` bound to `127.0.0.1` or an isolated private subnet behind host firewall rules, and never run application workloads as database `root`.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/aboutme/imin.gif)
