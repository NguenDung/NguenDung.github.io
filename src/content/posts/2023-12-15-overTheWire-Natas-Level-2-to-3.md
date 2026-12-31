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
readingTime: 3
---

## Login

URL: <http://natas3.natas.labs.overthewire.org>  
Credentials: **natas3:3gqisGdR0pjm6tpkDKdIWO2hSvchLeYH**

![homepage](/assets/images/natas/level-2-to-3/file.jpg)

## Following the Trail

This page looks blank again, and unlike Level 2 there isn't a convenient `<img src="...">` path waiting in the HTML. Whenever a web app gives you nothing on the index page, checking standard root metadata files—especially `/robots.txt`—is one of the fastest recon checks you can run before firing up a directory brute-forcer.

## Anatomy of `robots.txt`

The Robots Exclusion Protocol (RFC 9309) defines a plain-text file served strictly from the root of an origin (`scheme://host/robots.txt`) to tell search engine crawlers which URL prefixes to skip:

```txt
User-agent: *
Disallow: /secret/
```

Two details make `robots.txt` a classic recon source:

* **Zero server-side enforcement:** `Disallow:` is strictly voluntary. Polite search crawlers like Googlebot honor `User-agent: *` rules and skip `/secret/`, whereas browsers, `curl`, and security scanners do not—the server still hands back `200 OK` if anyone requests that path directly.
* **Public disclosure:** Because `/robots.txt` must remain publicly readable at the origin root for search engines to fetch it, any sensitive path you list there becomes a curated wordlist for everyone else. Even worse, search engines can still surface a disallowed URL in search results when external pages link to it—`robots.txt` blocks crawling, not direct HTTP access or URL indexing.

Notice how Natas also chains the previous bug here: once `robots.txt` points you to `/s3cr3t/`, Apache's directory listing (`mod_autoindex`) is still enabled inside that hidden folder, letting us read `users.txt` without guessing filenames.

**Further reading:**

* <a href="https://en.wikipedia.org/wiki/Robots_exclusion_standard" target="_blank" rel="noopener">Robots Exclusion Standard</a>
* <a href="https://developers.google.com/search/docs/crawling-indexing/robots/intro" target="_blank" rel="noopener">Google: About robots.txt</a>

## Solution

1. **Visit `robots.txt`** at the site root:
   <http://natas3.natas.labs.overthewire.org/robots.txt>

   ![robots.txt](/assets/images/natas/level-2-to-3/robots.jpg)

   It explicitly disallows `/s3cr3t/`.

2. **Browse the disallowed path** directly:
   <http://natas3.natas.labs.overthewire.org/s3cr3t/>

   ![directory](/assets/images/natas/level-2-to-3/dir.jpg)

   Because directory listing is on, `users.txt` is visible immediately.

3. **Open `users.txt`:**

   ![users.txt](/assets/images/natas/level-2-to-3/succes.jpg)

   Inside is the password for **natas4**.

4. **Log into the next level:**
   * URL: <http://natas4.natas.labs.overthewire.org>
   * Username: `natas4`
   * Password: *(the one you just found)*

### CLI Shortcut & Common Slip-Ups

From a shell, you can pull `robots.txt` and grab the exposed file with two `curl` commands (add `-i` if you want to verify the `200 OK` headers):

```bash
curl -s -u natas3:3gqisGdR0pjm6tpkDKdIWO2hSvchLeYH http://natas3.natas.labs.overthewire.org/robots.txt
curl -s -u natas3:3gqisGdR0pjm6tpkDKdIWO2hSvchLeYH http://natas3.natas.labs.overthewire.org/s3cr3t/users.txt
```

* **`404` on `robots.txt`?** Make sure you're logged in as `natas3` and requesting `/robots.txt` at the origin root rather than under a subpath—crawlers only look at the domain root.
* **Directory doesn't load?** Check the leetspeak spelling (`/s3cr3t/`) and keep the trailing slash so Apache resolves the directory directly without a redirect.
* **Wrong password?** Copy only the actual password value after `natas4:`, not the username prefix or trailing newline.

## Password

```text
QryZXc2e0zahULdHrtHxzyYkj59kUxLQ
```

## Defender's View

Listing `/admin`, `/staging`, `/backups`, or `/internal` inside `robots.txt` to "hide them from search engines" is one of the oldest missteps on the web. Recon tools (`ffuf`, `feroxbuster`, Nuclei) check `robots.txt` and `sitemap.xml` before they even touch a wordlist.

**Hardening:** Gate sensitive routes behind real server-side authentication (`401`/`403`) and turn off directory indexing (`Options -Indexes`). If you want valid internal or staging pages excluded from search results without advertising their paths at `/robots.txt`, return an `X-Robots-Tag: noindex, nofollow` HTTP header on those responses instead.

---

**Congrats 🎉** You discovered how `robots.txt` can reveal sensitive directories and retrieved the password for **natas4**!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
