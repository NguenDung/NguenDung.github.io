---
title: "OverTheWire Natas — Level 0 → 1"
description: "A step by step tutorial for OverTheWire Natas Level 0 → 1."
pubDate: "2024-01-11"
slug: "overTheWire-Natas-Level-0-to-1"
category: "Web"
series: "natas"
seriesOrder: 1
difficulty: "Intermediate"
tags: ["overthewire", "web", "http", "recon"]
officialUrl: "https://overthewire.org/wargames/natas/natas1.html"
comments: true
readingTime: 2
---

## Login

URL: <http://natas1.natas.labs.overthewire.org>  
Credentials: **natas1:0nzCigAq7t2iALyvU9xcHlYN4MlkIwlq**

![homepage](/assets/images/natas/level-0-to-1/file.jpg)

> 💡 Tip: you can also use `curl -u natas1:<password> <URL>` if you prefer the terminal, but the intended solution is straight from the browser.

## Task

In this level, **right-click is disabled** in the browser.  
Your goal is still to view the HTML source — the password for **natas2** is hidden in a comment.

## A little bit of Theory

* Websites can use **JavaScript** to intercept and block right-click, but it only affects the UI, not the actual page source.
* Use keyboard shortcuts to open source directly:
  * Windows/Linux: **Ctrl+U**
  * macOS: **Option+Command+U**
* As always, HTML comments (`<!-- ... -->`) are a common hiding spot.

**Further reading:**

* <a href="https://developer.mozilla.org/en-US/docs/Web/HTTP/Authentication#basic_authentication_scheme" target="_blank" rel="noopener">MDN: Basic Authentication</a>  
* <a href="https://developer.mozilla.org/en-US/docs/Learn/Common_questions/View_source" target="_blank" rel="noopener">MDN: View Source vs. DevTools</a>  
* <a href="https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Event/preventDefault" target="_blank" rel="noopener">How right-click is disabled with JS</a>  

## Solution

1. **Log in with the given credentials.**
2. **Ignore the right-click restriction** and open the page source via shortcut.
3. **Locate the HTML comment** inside the source:

   ```html
   <!--The password for natas2 is TguMNxKo1DSa1tujBLuZJnDUlCcUAPlI -->
````

!\[view-source]\(/assets/images/natas/level-0-to-1/succes.jpg)

4. **Copy the password** exactly.
5. **Proceed to Level 2** at [http://natas2.natas.labs.overthewire.org](http://natas2.natas.labs.overthewire.org) using:

   * Username: `natas2`
   * Password: `TguMNxKo1DSa1tujBLuZJnDUlCcUAPlI`

## Password

```
TguMNxKo1DSa1tujBLuZJnDUlCcUAPlI
```

**Troubleshooting**

* Can’t open source? → Use the keyboard shortcut instead of right-click.
* Still blocked? → Try another browser.
* Prefer terminal? → Use `curl -u natas1:<password> <URL>` to fetch raw HTML.

---

**Congrats 🎉** You just bypassed a simple JavaScript trick and revealed the hidden password for **natas2**!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)

