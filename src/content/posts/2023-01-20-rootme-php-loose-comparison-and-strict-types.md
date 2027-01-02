---
title: "Root-Me — PHP Loose Comparison & Strict Identity Enforcement"
description: "Eliminating magic-hash and string-to-number coercion bugs with === and hash_equals — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2023-01-25"
slug: "rootme-php-loose-comparison-and-strict-types"
category: "Web"
series: "rootme"
seriesOrder: 3
difficulty: "Beginner"
tags: ["rootme", "web", "php", "type-juggling"]
officialUrl: "https://www.root-me.org/"
featured: false
comments: true
readingTime: 4
---

Yahallo — **SuiiKawaii** here! 👋✨ Today we're examining **Root-Me — PHP Loose Comparison & Strict Identity Enforcement**. Type juggling is one of PHP's most notorious footguns: a single missing `=` character in an authentication check can silently coerce strings, arrays, and scientific notation hashes into matching values.

![Suisei Intro](/assets/images/picoctf/suisei-7.gif)

---

## Why Loose Equality Turns Into an Auth Bypass

PHP separates **loose equality** (`==`) from **strict identity** (`===`). With `===`, PHP compares both the runtime type and the exact value; if one operand is an integer and the other is a string, `===` returns `false` immediately. With `==`, PHP attempts to be "helpful" by converting operands to a common numeric representation whenever both sides look numeric.

In Root-Me's PHP Type Juggling challenges, that implicit coercion breaks three common patterns:
1. Comparing a password hash or token with `==` (magic hashes).
2. Passing an HTTP array parameter (`?password[]=x`) into `strcmp()` or `md5()`.
3. Parsing JSON bodies where attackers supply booleans or integers (`{"token": true}` or `{"token": 0}`) instead of strings.

---

## Anatomy of Type Juggling & Magic Hashes

When PHP compares two strings that start with `0e` followed exclusively by decimal digits—such as `md5('240610708')` (`0e462097431906509019562988736854`) and `md5('QNKCDZO')` (`0e830400451993494058024219903391`)—loose equality interprets both strings as floating-point scientific notation: $0 \times 10^n = 0$. Consequently, `'0e4620...' == '0e8304...'` evaluates to `true` in **both PHP 7 and PHP 8**!

Note an important version distinction: PHP 8.0 fixed the classic `'0e123' == 0` and `'abc' == 0` string-to-zero surprise (`"abc" == 0` is now `false` in PHP 8), **but two numeric-looking strings like two `0e[0-9]+` hashes still compare loosely equal under `==` even in PHP 8.3**.

```php
<?php
// Vulnerable: loose equality still treats two "0e<digits>" strings as 0.0 == 0.0 in PHP 8!
$h1 = md5("240610708"); // "0e462097431906509019562988736854"
$h2 = md5("QNKCDZO");   // "0e830400451993494058024219903391"

var_dump($h1 == $h2);          // bool(true)  <-- bypass!
var_dump($h1 === $h2);         // bool(false)
var_dump(hash_equals($h1, $h2)); // bool(false)
```

---

## Array Coercion in strcmp() and in_array()

Type juggling is not limited to `==`. Consider `strcmp($_POST['password'], $secret)`: in PHP query strings and form bodies, appending `[]` (`password[]=foo`) turns `$_POST['password']` into an `array` instead of a `string`.

```http
POST /login.php HTTP/1.1
Host: lab.local:8080
Content-Type: application/x-www-form-urlencoded

password[]=anything
```

In PHP 7, `strcmp(array(), "secret")` emits a warning and returns `NULL`. When checked with `if (strcmp($a, $b) == 0)`, `NULL == 0` evaluates to `true`, granting access without knowing the secret! (PHP 8 throws a `TypeError` for `strcmp()` on an array, though `in_array($input, $allowed)` without the third `$strict = true` argument still silently performs loose `==` comparisons across all versions.)

---

## Lab Reproduction with PHP CLI

You can verify these exact coercion rules locally with `php -r` across versions without touching any live target:

```bash
# Confirm magic-hash behavior and JSON boolean coercion in local PHP CLI
php -r '
  var_dump("0e462097431906509019562988736854" == "0e830400451993494058024219903391");
  var_dump(in_array(0, ["admin", "editor"]));          // PHP 7: true | PHP 8: false
  var_dump(in_array("0e123", ["0e999"]));              // true (loose comparison!)
  var_dump(in_array("0e123", ["0e999"], true));        // false (strict!)
'
```

Watch out for `switch ($input)` statements as well: PHP `switch` uses loose `==` semantics on every `case` label, and `json_decode` preserves JSON types like `true` or `0`, which historically matched string cases in PHP 7 or passed loose `if ($token == $expected)` checks.

---

## Refactoring to Strict Identity & Constant-Time Checks

Eliminating type-juggling bugs requires explicit type guards at input boundaries plus strict, constant-time comparisons inside verification routines:

```php
<?php
declare(strict_types=1);

function verifyApiToken(mixed $userInput, string $expectedSha256Hex): bool
{
    // 1. Reject arrays, booleans, ints, and nulls before hashing or comparing
    if (!is_string($userInput) || $userInput === '') {
        return false;
    }

    // 2. Hash untrusted input into a fixed-length lowercase hex digest
    $candidateDigest = hash('sha256', $userInput);

    // 3. Always use hash_equals() for secrets/HMACs/tokens to prevent timing + type bugs
    return hash_equals($expectedSha256Hex, $candidateDigest);
}

// For user passwords, always use password_hash() / password_verify() (bcrypt or Argon2id)
function verifyUserPassword(mixed $rawPassword, string $storedHash): bool
{
    if (!is_string($rawPassword)) {
        return false;
    }
    return password_verify($rawPassword, $storedHash);
}
```

### Hardening Summary
- **Enable `declare(strict_types=1);`** at the top of PHP files to catch unexpected scalar coercions on function calls.
- **Ban `==` and `!=` on security-sensitive values:** Standardize on `===`, `!==`, and `hash_equals()`.
- **Pass `$strict = true` to `in_array()` and `array_search()`** (third parameter) everywhere.
- **Validate parameter shapes explicitly** with `is_string()` or `filter_input()`, preventing `param[]=` array-injection edge cases.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/leviathan/sui.gif)
