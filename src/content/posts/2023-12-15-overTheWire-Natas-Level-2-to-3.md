---
title: "OverTheWire Natas — Level 2 → 3"
description: "A step by step tutorial for OverTheWire Natas Level 2 → 3."
pubDate: "2024-01-21"
slug: "overTheWire-Natas-Level-2-to-3"
category: "Web"
series: "natas"
seriesOrder: 3
difficulty: "Intermediate"
tags: ["overthewire", "web", "http", "recon"]
officialUrl: "https://overthewire.org/wargames/natas/natas3.html"
comments: true
readingTime: 1
---

## Login

URL: <http://natas3.natas.labs.overthewire.org>  
Credentials: **natas3:3gqisGdR0pjm6tpkDKdIWO2hSvchLeYH**

![homepage](/assets/images/natas/level-2-to-3/file.jpg)

## Task

The page looks blank, but maybe hidden paths exist. Let’s check `robots.txt` — a common file that reveals excluded directories for crawlers.

## A little bit of Theory

* **robots.txt** lives at the site root and lists paths search engines should not crawl.  
* Example:
```txt
User-agent: *
Disallow: /secret/
````

* This is only advisory for bots, but humans can still visit those paths.

**Further reading:**

* <a href="https://en.wikipedia.org/wiki/Robots_exclusion_standard" target="_blank" rel="noopener">Robots Exclusion Standard</a>
* <a href="https://developers.google.com/search/docs/crawling-indexing/robots/intro" target="_blank" rel="noopener">Google: About robots.txt</a>

## Solution

1. **Visit robots.txt**:
   [http://natas3.natas.labs.overthewire.org/robots.txt](http://natas3.natas.labs.overthewire.org/robots.txt)

   ![robots.txt](/assets/images/natas/level-2-to-3/robots.jpg)

   It disallows `/s3cr3t/`.

2. **Browse the disallowed path**:
   [http://natas3.natas.labs.overthewire.org/s3cr3t/](http://natas3.natas.labs.overthewire.org/s3cr3t/)

   ![directory](/assets/images/natas/level-2-to-3/dir.jpg)

   A `users.txt` file is listed.

3. **Open users.txt**:

   ![users.txt](/assets/images/natas/level-2-to-3/succes.jpg)

   Inside is the password for **natas4**.

4. **Log into the next level**:

   * URL: [http://natas4.natas.labs.overthewire.org](http://natas4.natas.labs.overthewire.org)
   * Username: `natas4`
   * Password: *(the one you just found)*

## Password

```
QryZXc2e0zahULdHrtHxzyYkj59kUxLQ
```

**Troubleshooting**

* 404 on robots.txt? → Make sure you’re logged in as `natas3`.
* Directory empty? → Don’t forget the trailing `/s3cr3t/`.
* Wrong password? → Only copy the actual password value, not the `natas4:` prefix.

---

**Congrats 🎉** You discovered how robots.txt can reveal sensitive directories and retrieved the password for **natas4**!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)

