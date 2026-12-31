---
title: "PortSwigger — Deserialization Defense: Signing, Type Allowlists & JSON"
description: "Eliminating native binary object streams in favor of typed JSON schemas — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-02-02"
slug: "portswigger-insecure-deserialization-java-php-ruby"
category: "Web"
series: "portswigger"
seriesOrder: 28
difficulty: "Advanced"
tags: ["portswigger", "web", "serialization", "auth-bypass"]
officialUrl: "https://portswigger.net/web-security"
featured: false
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ Native binary and object serialization formats were built for trusted RPC peers, not browser cookies or public APIs. When an application feeds untrusted bytes into Java `ObjectInputStream`, PHP `unserialize()`, or Ruby `Marshal.load`, attackers do not need custom code execution bugs—they simply assemble classes already sitting on your classpath into a gadget chain. Let's break down why native streams fail and how to replace them with signed, strictly typed JSON.

![Suisei Intro](/assets/images/advice/book.gif)

---

## Why Native Object Streams Are Unsafe by Design

The core flaw in polymorphic object deserialization is **execution order**. Before your application can inspect whether a deserialized object has the expected class (`if (!(obj instanceof UserSession))`), the deserializer has already instantiated arbitrary classes from the stream and invoked lifecycle hooks—Java's `readObject()`, PHP's `__wakeup()` and `__destruct()`, or Python's `__reduce__()`.

That means an `instanceof` check **after** `readObject()` runs too late. As long as an attacker can choose the class names inside the serialized blob, any gadget library on disk (Commons Collections, Spring, Monolog, Guzzle) can be chained during object hydration.

---

## Failure Modes: Unsigned Tokens, Magic Methods, and Gadget Chains

Spotting native serialization across web traffic is straightforward once you recognize the wire signatures:

```http
# 1. Java ObjectInputStream (0xAC 0xED 0x00 0x05 -> "rO0AB" in Base64)
Cookie: session=rO0ABXNyAA1Vc2VyU2Vzc2lvbgAAAAAAAAABAgACTAAIdXNlcm5hbWV0ABJMamF2YS9sYW5nL1N0cmluZzs=

# 2. PHP serialize() object notation (exposes class name and property visibility)
Cookie: prefs=TzoxMToiVXNlclByb2ZpbGUiOjI6e3M6NDoidXNlciI7czo1OiJhbGljZSI7czo1OiJhZG1pbiI7YjowO30=

# 3. Hardened replacement: opaque server session ID or HMAC-signed JSON envelope
Cookie: session=eyJ1aWQiOiJ1XzQ5MjEiLCJyb2xlIjoidmlld2VyIiwiZXhwIjoxNzM4NTQwODAwfQ.9k3mF8...
```

Even without code-execution gadgets, unsigned serialized objects allow trivial privilege escalation: flipping `b:0` to `b:1` in PHP or modifying `role` in an unsigned JSON/Base64 cookie bypasses authorization checks immediately.

---

## Migrating to Typed JSON with HMAC Integrity

The cleanest architecture removes native object streams entirely. Store state server-side behind a CSPRNG session token, or—when stateless tokens are genuinely required—serialize a **flat data-transfer object (DTO)** as JSON and wrap it in an authenticated envelope (HMAC-SHA256 or AEAD) using constant-time signature verification:

```php
<?php
declare(strict_types=1);

function encodeSignedPrefs(array $prefs, string $secret): string {
    $payload = base64_encode(json_encode($prefs, JSON_THROW_ON_ERROR));
    $mac = hash_hmac('sha256', $payload, $secret, true);
    return $payload . '.' . base64_encode($mac);
}

function decodeSignedPrefs(string $token, string $secret): array {
    $parts = explode('.', $token, 2);
    if (count($parts) !== 2) {
        throw new RuntimeException('Malformed token envelope');
    }
    [$payload, $sigB64] = $parts;
    $expectedMac = hash_hmac('sha256', $payload, $secret, true);
    $actualMac = base64_decode($sigB64, true);
    if ($actualMac === false || !hash_equals($expectedMac, $actualMac)) {
        throw new RuntimeException('Invalid token signature');
    }
    $raw = base64_decode($payload, true);
    $data = json_decode($raw, true, 16, JSON_THROW_ON_ERROR);
    if (!is_array($data)) {
        throw new RuntimeException('Expected JSON object');
    }
    return $data;
}
```

Two details matter here: `hash_equals()` prevents timing side channels on the MAC, and `json_decode(..., depth: 16, JSON_THROW_ON_ERROR)` parses pure data without instantiating classes or firing `__wakeup()`.

---

## Legacy Compatibility: Strict Type Allowlists & Look-Ahead Filters

When migrating a legacy Java service away from binary streams takes multiple sprints, enforce a strict **look-ahead filter** using JEP 290 `ObjectInputFilter` before any byte instantiates a class. Also verify that JSON mappers like Jackson do not reintroduce polymorphism via `enableDefaultTyping()` or `@JsonTypeInfo(use = Id.CLASS)`:

```java
import java.io.ByteArrayInputStream;
import java.io.ObjectInputFilter;
import java.io.ObjectInputStream;

public final class SafeLegacyDeserializer {
    private static final ObjectInputFilter STRICT_FILTER =
        ObjectInputFilter.Config.createFilter(
            "com.example.session.SessionDto;" +
            "java.lang.String;" +
            "maxdepth=3;maxbytes=2048;maxarray=16;!*"
        );

    public static Object readValidated(byte[] bytes) throws Exception {
        try (var ois = new ObjectInputStream(new ByteArrayInputStream(bytes))) {
            ois.setObjectInputFilter(STRICT_FILTER);
            return ois.readObject();
        }
    }
}
```

The trailing `!*` acts as a hard fail-closed deny rule: any class not explicitly named—whether `java.util.PriorityQueue` or a reflection proxy—is rejected before `readObject()` ever executes.

---

## Verification Output & Deployment Guardrails

Test both tampered tokens and disallowed classes automatically so regressions fail in CI:

```bash
$ mvn test -Dtest=SafeLegacyDeserializerTest
[INFO] Running com.example.session.SafeLegacyDeserializerTest
[INFO] ObjectInputFilter status: com.example.session.SessionDto -> ALLOWED
[INFO] ObjectInputFilter status: java.util.PriorityQueue -> REJECTED (InvalidClassException)
[INFO] Tests run: 4, Failures: 0, Errors: 0, Skipped: 0
```

- **Eliminate native object streams** (`ObjectInputStream`, `unserialize()`, `Marshal.load`, `pickle.loads`, `yaml.load`) on every untrusted input channel.
- **Authenticate client-side state** with HMAC-SHA256 or AES-GCM, rotating keys cleanly and refusing unsigned payloads.
- **Disable polymorphic type hints** in JSON/YAML parsers (`Jackson`, `Gson`, `PyYAML safe_load`) so JSON never becomes an object-instantiation gadget.
- **Apply JEP 290 `ObjectInputFilter` allowlists** (`maxdepth`, `maxbytes`, `!*`) as an interim containment control during legacy migrations.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/suihi.gif)
