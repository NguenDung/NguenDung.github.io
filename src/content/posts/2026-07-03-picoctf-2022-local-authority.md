---
title: "picoCTF 2022 — Local Authority"
description: "Web auditing walkthrough for picoCTF 2022 Local Authority: spotting why client-side JavaScript authentication (secure.js) leaks credentials immediately."
pubDate: "2026-11-08"
slug: "picoctf-2022-local-authority"
category: "Web"
series: "picoctf"
seriesOrder: 59
difficulty: "Beginner"
tags: ["picoctf", "web", "auth-bypass", "recon"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 3
---

# picoCTF 2022 — Local Authority

Halloo **SuiiKawaii** dessu!! Rule #1 of web security: **never put login checks in client-side JavaScript!** Welcome to **picoCTF 2022 — Local Authority**.

![Suisei](/assets/images/leviathan/sui.gif)

## Task

Audit a login form that validates your username/password in the browser.

---

## A little bit of Theory

- Inspecting `login.php` reveals it loads a client-side script `secure.js` containing `checkPassword(username, password)`.
- Because the browser must download `secure.js` to run it, any hardcoded credential check inside JS is completely visible to the user!

---

## Solution

```bash
# Inspect secure.js via DevTools Sources tab or curl:
curl -s http://<HOST>:<PORT>/secure.js
# Reveals checkPassword comparing directly against hardcoded admin credentials!
```
Log in with the credentials discovered in `secure.js` to view the flag.

---

## Troubleshooting & Defense

- Real authentication must always execute strictly **server-side** using salted password hashes (`Argon2id` / `bcrypt`).

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
