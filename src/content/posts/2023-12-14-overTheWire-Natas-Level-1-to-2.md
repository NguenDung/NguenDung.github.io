---
title: "OverTheWire Natas — Level 1 → 2"
description: "A step by step tutorial for OverTheWire Natas Level 1 → 2."
pubDate: "2024-01-18"
slug: "overTheWire-Natas-Level-1-to-2"
category: "Web"
series: "natas"
seriesOrder: 2
difficulty: "Intermediate"
tags: ["overthewire", "web", "http", "recon"]
officialUrl: "https://overthewire.org/wargames/natas/natas2.html"
comments: true
readingTime: 3
---

## Login

URL: <http://natas2.natas.labs.overthewire.org>  
Credentials: **natas2:TguMNxKo1DSa1tujBLuZJnDUlCcUAPlI**

![homepage](/assets/images/natas/level-1-to-2/file.jpg)

> 💡 Tip: you could also log in with `curl -u natas2:<password> <URL>`, but browser navigation is easier here.

## Recon Lead

Visually, the page claims there is nothing on it. Open the HTML source (`Ctrl+U` / `⌥+⌘+U`), though, and one line stands out:

```html
<img src="files/pixel.png">
```

A 1×1 transparent PNG is invisible to your eyes, yet the browser still fires a background `GET /files/pixel.png` request on load—revealing a `/files/` subdirectory on the server. Watching the DevTools **Network** tab (filtered by `Img`) shows that subresource fetch immediately, and whenever markup points to an asset folder, always check whether the parent directory itself is browsable.

## How Directory Listing Leaks Files

Relative URLs like `files/pixel.png` resolve against the current path (`/files/pixel.png`). Stripping the filename leaves `/files/`.

When Apache receives a request for a directory, `mod_dir` checks for a `DirectoryIndex` file (`index.html`, `index.php`). If you omit the trailing slash (`/files`), Apache normally issues a `301 Moved Permanently` redirect to `/files/`, and then decides what to serve:

```text
GET /files/
  ├── index.html or index.php exists? ──> Serve index file
  └── No index file found:
        ├── Options -Indexes ──> 403 Forbidden
        └── Options +Indexes ──> mod_autoindex renders HTML file listing
```

Here, Apache has `Options +Indexes` enabled and no `index.html` inside `/files/`. Instead of returning `403 Forbidden`, `mod_autoindex` dynamically generates an HTML page listing every file in that directory. Because `users.txt` sits inside the webroot without any `.htaccess` rule blocking `.txt` files, Apache serves it straight out as `text/plain`.

**Further reading:**

* <a href="https://developer.mozilla.org/en-US/docs/Learn/Common_questions/What_is_a_URL" target="_blank" rel="noopener">MDN: What is a URL?</a>
* <a href="https://httpd.apache.org/docs/2.4/mod/mod_autoindex.html" target="_blank" rel="noopener">Apache autoindex (directory listing)</a>

## Solution

1. **Open the page source** (`Ctrl+U` / `⌥+⌘+U`)—or watch the DevTools **Network** tab—and spot `files/pixel.png`.
2. **Remove the filename** and visit <http://natas2.natas.labs.overthewire.org/files/>.

   Apache returns an `Index of /files` listing showing both `pixel.png` and `users.txt`:

   ![index](/assets/images/natas/level-1-to-2/user.jpg)

3. **Click `users.txt`** and read its contents:

   ![users.txt](/assets/images/natas/level-1-to-2/succes.jpg)

   One of the lines holds the credentials for **natas3**.

4. **Log in to Level 3** with the password you just found:
   * URL: <http://natas3.natas.labs.overthewire.org>
   * Username: `natas3`
   * Password: *(the one you just found)*

### Quick Terminal Check & Troubleshooting

From the terminal, you can fetch `users.txt` directly and filter for the target user in one command:

```bash
curl -s -u natas2:TguMNxKo1DSa1tujBLuZJnDUlCcUAPlI http://natas2.natas.labs.overthewire.org/files/users.txt | grep natas3
```

* **Getting `403` or `404`?** Confirm you authenticated as `natas2` and include the trailing slash on `/files/` (or pass `-L` to `curl` if you omit it so redirects are followed).
* **Missed the clue visually?** Spacer or tracking pixels won't show on screen—always scan **View Source** and the DevTools **Network** tab for asset paths (`/static/`, `/uploads/`, `/files/`).
* **Login failing?** Copy only the password after `natas3:`, not the username prefix.

## Password

```text
3gqisGdR0pjm6tpkDKdIWO2hSvchLeYH
```

## Real-World Takeaway

Open directory listings (`Index of /uploads`, `/backups`, `/logs`) paired with stray text dumps, SQL backups, or `.env` files inside the public webroot are still a staple finding in web assessments. Even when zero pages link to `users.txt`, leaving directory indexing enabled lets anyone enumerate the folder in a single HTTP request.

**Hardening:** Disable directory listing server-wide (`Options -Indexes` in Apache or `autoindex off;` in Nginx), store non-public files outside `DocumentRoot`, and explicitly deny direct HTTP access to sensitive extensions (`.txt`, `.bak`, `.sql`, `.env`) if they share storage with static assets.

---

**Nice! 🎉** You followed a hidden relative path, explored an open directory, and grabbed the password for **natas3**.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
