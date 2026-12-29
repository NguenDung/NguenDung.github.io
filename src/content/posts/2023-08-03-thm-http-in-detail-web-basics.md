---
title: "TryHackMe — HTTP in Detail & Web Fundamentals"
description: "Breaking down HTTP request/response anatomy, status code families, headers, and cookie flags from TryHackMe's Web Fundamentals pathway."
pubDate: "2023-08-03"
slug: "thm-http-in-detail-web-basics"
category: "Web"
series: "tryhackme"
seriesOrder: 3
difficulty: "Beginner"
tags: ["tryhackme", "web", "http", "cookies-sessions"]
officialUrl: "https://tryhackme.com/room/httpindetail"
comments: true
readingTime: 4
---

Halloo **SuiiKawaii** dessu!! ✨ Every web pentest starts with fluent HTTP literacy — knowing exactly how browsers send methods, headers, query parameters, and cookies over the wire.

![Suisei Pad](/assets/images/natas/suipad.gif)

## HTTP Status & Header Cheat Sheet

| Status Family | Meaning | Common Security Signal |
|---|---|---|
| `2xx` | Success (`200 OK`) | Resource accessible; inspect headers & response body |
| `3xx` | Redirect (`301`/`302`) | Check `Location` header (auth redirects sometimes leak body!) |
| `4xx` | Client Error (`401`/`403`/`404`) | Verify whether auth checks apply across `GET`, `POST`, `PUT` |
| `5xx` | Server Error (`500`) | Unhandled exception; ensure stack traces stay hidden in prod |

```bash
# Inspect full HTTP exchange with curl
curl -i -X GET "http://<TARGET_IP>/api/status" -H "Accept: application/json"
```

Until next time — **Otsumachi!! 💖☄️✨**

![Cinema](/assets/images/advice/cinema.gif)
