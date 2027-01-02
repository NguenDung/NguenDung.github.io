---
title: "Dreamhack — PHP cURL Hardening: Restricting Protocols & Redirects"
description: "Setting CURLOPT_PROTOCOLS to HTTPS-only and disabling open redirects — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2024-03-17"
slug: "dreamhack-php-curl-and-ssrf-protocol-limits"
category: "Web"
series: "dreamhack"
seriesOrder: 5
difficulty: "Intermediate"
tags: ["dreamhack", "web", "php", "ssrf"]
officialUrl: "https://dreamhack.io/"
featured: false
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ Today we are auditing **PHP `cURL` SSRF defenses** inspired by Dreamhack's server-side request forgery labs. PHP's `curl_exec()` wrapper is deceptively permissive out of the box, and combining it with `parse_url()` validation or redirect following creates subtle bypasses that let an attacker pivot from external HTTPS into local files or internal TCP services.

![Suisei Intro](/assets/images/homelab/Suiw.gif)

---

## The Hidden Attack Surface of Default `libcurl`

By default, a standard PHP `ext-curl` build links against `libcurl` with over a dozen enabled protocols. Before touching any cURL options in an application, check what your runtime actually supports:

```bash
php -r 'echo implode(", ", curl_version()["protocols"]) . PHP_EOL;'
# dict, file, ftp, ftps, gopher, gophers, http, https, imap, imaps, ldap, ldaps, mqtt, pop3, pop3s, rtsp, smb, smbs, smtp, smtps, telnet, tftp
```

Notice `file`, `gopher`, `dict`, and `smb` sitting right alongside `http` and `https`. Unless you explicitly restrict allowed protocols on the cURL handle, an SSRF sink can read local files (`file:///etc/passwd`) or speak raw TCP line protocols to local services like Redis or Memcached (`gopher://127.0.0.1:6379/...`).

---

## Why `parse_url()` + `CURLOPT_FOLLOWLOCATION` Fails

A common—and broken—PHP defense attempts to validate the scheme with `parse_url()` while leaving redirects enabled:

```php
<?php
// VULNERABLE: parse_url() disagrees with libcurl on edge-case URLs,
// and CURLOPT_FOLLOWLOCATION allows 302 redirects to gopher:// or file://
function fetchInsecure(string $url): string {
    $parts = parse_url($url);
    if (!$parts || !in_array($parts['scheme'] ?? '', ['http', 'https'], true)) {
        throw new InvalidArgumentException('Invalid scheme');
    }

    $ch = curl_init($url);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_FOLLOWLOCATION, true);
    $body = curl_exec($ch);
    curl_close($ch);
    return (string) $body;
}
```

This fails in three distinct ways:
1. **Redirect Pivoting:** Even if `https://example.org/avatar` passes `parse_url()`, an HTTP `302 Found` response with `Location: gopher://127.0.0.1:6379/_INFO` or `Location: http://169.254.169.254/latest/meta-data/` makes `libcurl` silently follow the redirect without re-running PHP's `parse_url()` check.
2. **Parser Differentials:** Ambiguous authority strings (`http://trusted.com#@internal.local/`, credentials with `@`, or non-standard ports) can be parsed differently by PHP's `parse_url()` versus `libcurl`'s RFC 3986 / WHATWG-adjacent parser.
3. **DNS Rebinding:** `libcurl` resolves the hostname independently inside `curl_exec()`, ignoring any IP check performed earlier in PHP.

---

## Hardened PHP cURL Configuration (PHP 8.2 / 8.3+)

To close all three gaps, enforce **HTTPS-only protocols** inside `libcurl` itself, disable automatic redirects, resolve the hostname once in PHP to reject private/loopback ranges, and pin the validated IP directly with `CURLOPT_RESOLVE`:

```php
<?php
declare(strict_types=1);

function fetchSafeHttps(string $url): string {
    $parts = parse_url($url);
    $scheme = strtolower($parts['scheme'] ?? '');
    $host = $parts['host'] ?? '';
    $port = $parts['port'] ?? 443;

    if ($scheme !== 'https' || $host === '' || $port !== 443) {
        throw new InvalidArgumentException('Only HTTPS on port 443 is permitted');
    }

    // Resolve DNS once and reject private, loopback, and reserved IPv4/IPv6 ranges
    $records = dns_get_record($host, DNS_A | DNS_AAAA);
    if ($records === false || $records === []) {
        throw new RuntimeException('DNS lookup failed');
    }

    $validIp = null;
    foreach ($records as $rec) {
        $candidate = $rec['ip'] ?? $rec['ipv6'] ?? null;
        if ($candidate !== null && filter_var(
            $candidate,
            FILTER_VALIDATE_IP,
            FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE
        ) !== false) {
            $validIp = $candidate;
            break;
        }
    }

    if ($validIp === null) {
        throw new RuntimeException('Resolved IP is non-public');
    }

    $ch = curl_init();
    curl_setopt_array($ch, [
        CURLOPT_URL            => $url,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_FOLLOWLOCATION => false, // Never chase 3xx redirects automatically
        CURLOPT_MAXREDIRS      => 0,
        CURLOPT_CONNECTTIMEOUT => 3,
        CURLOPT_TIMEOUT        => 5,
        CURLOPT_SSL_VERIFYPEER => true,
        CURLOPT_SSL_VERIFYHOST => 2,
        CURLOPT_RESOLVE        => [sprintf('%s:%d:%s', $host, $port, $validIp)],
    ]);

    // PHP 8.3+ supports string protocol lists; older versions use bitmasks
    if (defined('CURLOPT_PROTOCOLS_STR')) {
        curl_setopt($ch, CURLOPT_PROTOCOLS_STR, 'https');
        curl_setopt($ch, CURLOPT_REDIR_PROTOCOLS_STR, 'https');
    } else {
        curl_setopt($ch, CURLOPT_PROTOCOLS, CURLPROTO_HTTPS);
        curl_setopt($ch, CURLOPT_REDIR_PROTOCOLS, CURLPROTO_HTTPS);
    }

    $body = curl_exec($ch);
    $errNo = curl_errno($ch);
    $errMsg = curl_error($ch);
    curl_close($ch);

    if ($body === false || $errNo !== 0) {
        throw new RuntimeException('cURL request failed: ' . $errMsg);
    }
    return (string) $body;
}
```

---

## Verifying Protocol & Redirect Rejection

You can verify that `libcurl` blocks disallowed schemes and local targets cleanly in an isolated test script:

```php
<?php
require_once 'fetch_safe.php';

$cases = [
    'file:///etc/passwd',
    'http://example.com/',
    'gopher://127.0.0.1:6379/_INFO',
    'https://127.0.0.1/',
];

foreach ($cases as $probe) {
    try {
        fetchSafeHttps($probe);
        echo "FAIL: $probe was allowed\n";
    } catch (Throwable $e) {
        echo "PASS: $probe blocked ({$e->getMessage()})\n";
    }
}
```

Note one important subtlety in `FILTER_FLAG_NO_RES_RANGE`: in PHP, `127.0.0.0/8` and `::1` are classified as reserved ranges, while `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, and `fc00::/7` fall under `FILTER_FLAG_NO_PRIV_RANGE`. Combining both flags alongside `CURLOPT_RESOLVE` guarantees `libcurl` connects exclusively to the validated public IP—never re-resolving an attacker-controlled DNS record.

---

## Production Checklist

- **Enforce `CURLOPT_PROTOCOLS_STR => 'https'` (or `CURLPROTO_HTTPS`):** Let `libcurl` itself reject `file://`, `gopher://`, `dict://`, and plaintext `http://`.
- **Disable `CURLOPT_FOLLOWLOCATION`:** If your feature genuinely needs redirects, handle `3xx` responses in PHP and re-run full URL + DNS + IP validation on each hop with a tight hop limit.
- **Keep TLS verification strict:** Never set `CURLOPT_SSL_VERIFYPEER => false` or `CURLOPT_SSL_VERIFYHOST => 0`, even in staging integrations.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
