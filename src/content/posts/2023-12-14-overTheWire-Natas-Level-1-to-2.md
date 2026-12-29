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
readingTime: 2
---

## Login

URL: <http://natas2.natas.labs.overthewire.org>  
Credentials: **natas2:TguMNxKo1DSa1tujBLuZJnDUlCcUAPlI**

![homepage](/assets/images/natas/level-1-to-2/file.jpg)

> 💡 Tip: you could also log in with `curl -u natas2:<password> <URL>`, but browser navigation is easier here.

## Task

The page looks almost empty, but the HTML source reveals an **image reference**:

```html
<img src="files/pixel.png">
````

If there’s an image under `/files/`, maybe there are more files there. Let’s check the directory.

## A little bit of Theory

* **Relative URLs** like `files/pixel.png` point to a subdirectory of the site. Removing the filename often exposes a folder path.
* Some servers allow **directory listing**, which lets you browse everything inside.
* Plain text files (like `users.txt`) can be opened directly in the browser.

**Further reading:**

* <a href="https://developer.mozilla.org/en-US/docs/Learn/Common_questions/What_is_a_URL" target="_blank" rel="noopener">MDN: What is a URL?</a>
* <a href="https://httpd.apache.org/docs/2.4/mod/mod_autoindex.html" target="_blank" rel="noopener">Apache autoindex (directory listing)</a>

## Solution

1. **Open the page source** (Ctrl+U / ⌥+⌘+U) and notice `files/pixel.png`.

2. **Remove the filename** and visit: [http://natas2.natas.labs.overthewire.org/files/](http://natas2.natas.labs.overthewire.org/files/)

   You’ll see a directory listing with `pixel.png` and `users.txt`

    ![index](/assets/images/natas/level-1-to-2/user.jpg)


3. **Click `users.txt`** and read its contents:

   ![users.txt](/assets/images/natas/level-1-to-2/succes.jpg)

   Inside, one of the lines reveals the password for **natas3**.

4. **Use that password** to log in to Level 3:

   * URL: [http://natas3.natas.labs.overthewire.org](http://natas3.natas.labs.overthewire.org)
   * Username: `natas3`
   * Password: *(the one you just found)*

## Password

```
3gqisGdR0pjm6tpkDKdIWO2hSvchLeYH
```

**Troubleshooting**

* Getting `403/404`? → Ensure the path ends with `/files/`.
* Can’t see the listing? → Some browsers render differently; try Chrome/Firefox.
* Password not obvious? → Look for the line beginning with `natas3:`.

---

**Nice! 🎉** You followed a hidden relative path, explored a directory, and grabbed the password for **natas3**.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
