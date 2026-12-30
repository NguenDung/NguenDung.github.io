---
title: "TryHackMe — Burp Suite: The Basics"
description: "Setting up Burp Suite Community proxy, installing the CA certificate, filtering Target scope, and iterating HTTP requests cleanly with Repeater."
pubDate: "2023-09-12"
slug: "thm-burp-suite-basics"
category: "Web"
series: "tryhackme"
seriesOrder: 4
difficulty: "Beginner"
tags: ["tryhackme", "web", "http", "lab-setup", "burp-suite"]
officialUrl: "https://tryhackme.com/room/burpsuitebasics"
comments: true
readingTime: 4
---

Halloo **SuiiKawaii** dessu!! ✨ **Burp Suite** is the daily driver for web security auditing. This TryHackMe room locks in the cleanest workflow so you aren't fighting browser proxy settings mid-CTF.

![Suisei Sparkle](/assets/images/picoctf/suisei-4.gif)

## Clean Proxy & Scope Setup
1. Launch Burp's built-in Chromium browser (pre-wired to `127.0.0.1:8080` with the Burp CA already trusted!) or configure FoxyProxy on Firefox.
2. Add your lab host to **Target → Scope** and toggle **Proxy → HTTP History → Show only in-scope items** to silence browser noise.
3. Right-click any interesting request → **Send to Repeater (`Ctrl+R`)** to modify headers, parameters, or cookies cleanly and diff every server response.

## Best Practice Tip
Use **Comparer** to diff a normal response against a modified request — subtle header or content-length changes stand out immediately!

Until next time — **Otsumachi!! 💖☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
