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
readingTime: 7
---

Spotting `rO0AB` (`0xAC 0xED 0x00 0x05`) or `TzoxMToi` (`O:11:"...`) inside a browser cookie or API header is one of the fastest ways to tell that an application trusts client-supplied object graphs. Native binary and text object serialization formats—Java `ObjectInputStream`, PHP `unserialize()`, Ruby `Marshal.load`, and Python `pickle`—were engineered for trusted RPC peers sharing identical codebases, not untrusted HTTP traffic. When exposed to the public internet, an attacker does not need to inject new code; they recombine classes already sitting on your classpath or autoloader path into a gadget chain that fires before your application ever gets a chance to reject the type.

![Suisei Intro](/assets/images/picoctf/suisei-6.gif)

---

## The Execution-Order Trap in Polymorphic Hydration

Developers often assume an explicit cast or type check after deserialization keeps them safe:

```java
Object obj = ois.readObject();
if (!(obj instanceof UserSession)) {
    throw new SecurityException("Unexpected type");
}
```

That guard arrives too late. In polymorphic deserializers, **instantiation and lifecycle callbacks happen inside `readObject()`**, long before the return value reaches `instanceof`. Attackers do not write arbitrary bytecode into the stream; instead, they stitch together a **POP (Property-Oriented Programming) gadget chain** from three reusable pieces already present in your dependencies: an **entry-point** class whose deserialization hook runs automatically, intermediate **trampoline** classes that forward method calls based on attacker-controlled fields, and a **sink** class that executes commands, writes files, or opens network sockets.

- **Java `ObjectInputStream`:** Deserializing a `HashMap` or `PriorityQueue` invokes its `readObject()`, which immediately calls `hashCode()`, `compareTo()`, or `equals()` on nested keys to rebuild bucket hashes or heap order. From there, trampolines such as `AnnotationInvocationHandler`, dynamic proxies, or `BadAttributeValueExpException` (`toString()`) pivot into sinks like `TemplatesImpl.newTransformer()` (loading attacker bytecode via `defineClass`), `Runtime.exec()`, or JNDI lookups.
- **PHP `unserialize()`:** Rebuilds objects with arbitrary private/protected properties (encoded with null-byte prefixes like `\x00ClassName\x00prop`) and triggers `__wakeup()` during hydration. When the request ends—or immediately when a temporary reference goes out of scope or an exception unwinds the stack—PHP invokes `__destruct()`. Chains built from Composer packages (`Monolog`, `Guzzle`, `Symfony`, `Laravel`) pivot from `__destruct()` into `__toString()`, `__call()`, or `call_user_func()` sinks even if your route throws a type-error exception right after `unserialize()`.
- **Ruby `Marshal.load`:** Reconstructs arbitrary Ruby objects and leverages `ERB`, `Gem::StubSpecification`, `Gem::Requirement`, or `Net::WriteAdapter` chains during method dispatch (`to_s`, `each`, `marshal_load`, or garbage-collection finalization). Because Ruby's standard library ships rich metaprogramming primitives (`send`, `instance_eval`), a universal gadget chain often needs zero third-party gems.

```text
Unsafe:  Cookie (rO0AB / O:11:...) ──▶ readObject() / unserialize()
                                          │
                                          ├─▶ Instantiates GadgetClass A (Entry)
                                          ├─▶ Fires readObject() / __wakeup() / __destruct()
                                          ├─▶ Trampoline invokes hashCode() / __toString()
                                          └─▶ RCE / File Write BEFORE `instanceof` runs!

Safe:    Cookie (payloadB64.hmacB64) ──▶ hash_equals(HMAC) ──▶ json_decode() ──▶ DTO Schema
                                          │                     │
                                    Rejects tampering      Pure data only;
                                    before parsing         zero class hooks
```

Even when an attacker targets a custom gadget rather than a public library chain, blind exploitation works reliably: DNS/HTTP callbacks (`URL.openConnection` or `curl` inside a sink) confirm code execution on a server that returns a generic HTTP `500` on type mismatch.

---

## Wire Signatures & Data-Tampering Risks Beyond RCE

Recognizing native streams in HTTP traffic makes audits much faster:

```http
# 1. Java ObjectInputStream (0xAC 0xED 0x00 0x05 -> "rO0AB" in Base64)
Cookie: session=rO0ABXNyAA1Vc2VyU2Vzc2lvbgAAAAAAAAABAgACTAAIdXNlcm5hbWV0ABJMamF2YS9sYW5nL1N0cmluZzs=

# 2. PHP serialize() object notation (exposes class name and property visibility)
Cookie: prefs=TzoxMToiVXNlclByb2ZpbGUiOjI6e3M6NDoidXNlciI7czo1OiJhbGljZSI7czo1OiJhZG1pbiI7YjowO30=

# 3. Hardened replacement: opaque server session ID or HMAC-signed JSON envelope
Cookie: session=eyJ1aWQiOiJ1XzQ5MjEiLCJyb2xlIjoidmlld2VyIiwiZXhwIjoxNzM4NTQwODAwfQ.9k3mF8...
```

Note that Java streams are also frequently compressed (`0x1F 0x8B` gzip, appearing as `H4sI` in Base64) or wrapped inside ViewState/RMI/JMX payloads, while .NET legacy apps expose `BinaryFormatter` (`AAEAAAD/////`) and Ruby Rack cookies historically shipped Base64-encoded `Marshal.dump` blobs prior to JSON migration.

Even in a minimal codebase with zero RCE gadgets installed, an unsigned serialized token is still an authorization vulnerability. Flipping `b:0` (`false`) to `b:1` (`true`) in PHP's `UserProfile` string, or changing `s:6:"viewer"` to `s:5:"admin"` (updating the byte-length prefix cleanly), grants instant privilege escalation. In older PHP versions (prior to PHP 8), loose-comparison quirks (`==`) could also turn a deserialized integer `0` into a match against a non-numeric string password or reset token—meaning an attacker could change `s:32:"<token>"` to `i:0;` inside a serialized cookie and bypass authentication without knowing the secret at all.

---

## Replacing Native Streams with HMAC-Signed Typed JSON

Whenever possible, store session state server-side behind a 128-bit+ CSPRNG opaque token. When stateless client-side state is genuinely warranted (such as short-lived preferences or signed handoff tokens), serialize a **flat Data Transfer Object (DTO)** as JSON and protect it with Verify-Then-Parse HMAC-SHA256 (or AEAD like AES-GCM):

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
    if ($raw === false) {
        throw new RuntimeException('Invalid payload encoding');
    }
    $data = json_decode($raw, true, 16, JSON_THROW_ON_ERROR);
    if (!is_array($data)) {
        throw new RuntimeException('Expected JSON object');
    }
    return $data;
}
```

Three implementation details keep this envelope solid:
1. **Verify before decoding:** `hash_hmac` runs on the encoded `$payload` string and is compared via constant-time `hash_equals()` *before* `json_decode()` touches a single byte.
2. **Depth and strict decoding:** `json_decode(..., depth: 16, JSON_THROW_ON_ERROR)` blocks deeply nested JSON DoS and never instantiates PHP classes or triggers `__wakeup()`.
3. **Key rotation readiness:** For multi-key zero-downtime rotation, prepend a small `kid` inside the authenticated envelope or verify against both the current and previous active secret before rejecting.

---

## Avoiding Polymorphic Traps in JSON/YAML and Legacy Java

Switching to JSON or YAML does not automatically make deserialization safe if the parser re-enables polymorphic class instantiation:
- **Jackson (Java):** Never use `ObjectMapper.enableDefaultTyping()` or `@JsonTypeInfo(use = JsonTypeInfo.Id.CLASS)` on untrusted endpoints; if polymorphism is required for known subtypes, use `JsonTypeInfo.Id.NAME` paired with a strict `BasicPolymorphicTypeValidator` allowlist.
- **Python YAML / Pickle:** Always call `yaml.safe_load()` instead of `yaml.load()` (which supports `!!python/object/apply`), and never pass client cookies or cache keys to `pickle.loads()`.
- **PHP `unserialize()` fallback:** If legacy data forces temporary `unserialize()` usage during migration, always pass `['allowed_classes' => false]` so any serialized object becomes an inert `__PHP_Incomplete_Class` without firing magic methods.

For legacy Java services that cannot retire `ObjectInputStream` in one release, attach a **JEP 290 `ObjectInputFilter`** before `readObject()` runs—and never omit the trailing `!*` deny-all rule, without which the filter acts only as a soft allow-check that permits unlisted classes by default:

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

You can also set a JVM-wide safety net via `-Djdk.serialFilter="maxdepth=5;maxbytes=4096;!*"` on services that should never deserialize arbitrary graphs.

---

## Codebase Auditing, Verification & Detection

Sweep repositories for dangerous deserialization sinks, confirm wire payloads during testing, and enforce automated CI checks:

```bash
# 1. Inspect a suspected Base64 cookie for Java serialization magic bytes (AC ED 00 05)
$ printf '%s' 'rO0ABXNyAA1Vc2VyU2Vzc2lvbg==' | base64 -d | xxd -l 8
00000000: aced 0005 7372 000d                      ....sr..

# 2. Scan polyglot codebases for unsafe deserialization sinks
$ rg -n "ObjectInputStream|enableDefaultTyping|unserialize\(|Marshal\.load|pickle\.loads|yaml\.load\(" src/

# 3. Run JEP 290 filter regression suite
$ mvn test -Dtest=SafeLegacyDeserializerTest
[INFO] Running com.example.session.SafeLegacyDeserializerTest
[INFO] ObjectInputFilter status: com.example.session.SessionDto -> ALLOWED
[INFO] ObjectInputFilter status: java.util.PriorityQueue -> REJECTED (InvalidClassException)
[INFO] Tests run: 4, Failures: 0, Errors: 0, Skipped: 0
```

In production monitoring, wire SIEM and WAF detections to flag inbound cookies or parameters starting with `rO0AB` (raw Java stream), `H4sI` (gzipped Java stream), or `O:[0-9]+:` (PHP object notation), and alert on spikes in `java.io.InvalidClassException` from `ObjectInputFilter` rejections.

---

## Production Migration Checklist

- Retire `ObjectInputStream`, `unserialize()`, `Marshal.load`, and `pickle.loads` on every external or cross-trust-boundary channel.
- Authenticate stateless client tokens with HMAC-SHA256 or AES-GCM (`hash_equals` / constant-time verification *before* parsing).
- Disable polymorphic type resolution in Jackson, Gson, and YAML parsers (`safe_load`, no `Id.CLASS` or `enableDefaultTyping`).
- Enforce JEP 290 `ObjectInputFilter` (`maxdepth`, `maxbytes`, `!*`) and `-Djdk.serialFilter` during phased Java migrations.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wink.gif)
