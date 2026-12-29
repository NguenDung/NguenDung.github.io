---
title: "OverTheWire Natas — Level 5 → 6"
description: "A step by step tutorial for OverTheWire Natas Level 5 → 6."
pubDate: "2024-02-03"
slug: "overTheWire-Natas-Level-5-to-6"
category: "Web"
series: "natas"
seriesOrder: 6
difficulty: "Intermediate"
tags: ["overthewire", "web", "php", "recon"]
officialUrl: "https://overthewire.org/wargames/natas/natas6.html"
comments: true
readingTime: 1
---

## Login

URL: [http://natas6.natas.labs.overthewire.org](http://natas6.natas.labs.overthewire.org)

Credentials: **natas6:0RoJwHdSKWFTYR5WuiAewauSuNaBXned**

![homepage](/assets/images/natas/level-5-to-6/file.jpg)

## Task

The page asks for a **secret**. If the secret is correct, it will reveal the password for **natas7**.

## A little bit of Theory

* The page links to **“View sourcecode”**, which shows the PHP behind the challenge.
* PHP can **include** other files with `include` / `require`. If the included file is web-accessible, you might read it directly.
* Comparing `$_POST['secret']` to a variable (like `$secret`) often means the real value sits in an included file.

**Further reading:**

* <a href="https://www.php.net/manual/en/function.include.php" target="_blank" rel="noopener">PHP: include</a>
* <a href="https://developer.mozilla.org/en-US/docs/Web/HTTP/Methods/POST" target="_blank" rel="noopener">HTTP POST method</a>

## Solution

1. **Open the provided source**

   Click **“View sourcecode”** on the page.

   ```php
   <?php
   include "includes/secret.inc";

   if (array_key_exists("submit", $_POST)) {
     if ($secret == $_POST['secret']) {
       print "Access granted. The password for natas7 is <censored>";
     } else {
       print "Wrong secret";
     }
   }
   ?>
   ```

   ![view-source](/assets/images/natas/level-5-to-6/source.jpg)

   *Why?* It includes `includes/secret.inc`, which likely defines `$secret`.

2. **Read the included file directly**

   Visit:

   ```
   http://natas6.natas.labs.overthewire.org/includes/secret.inc
   ```

   You’ll see something like:

   ```php
   <?php
   $secret = "FOEIUWHGFEEUHFUOIVUOIU";
   ?>
   ```

   ![secret.inc](/assets/images/natas/level-5-to-6/secret.jpg)

3. **Submit the secret**

   Paste the secret into the form and press **Submit**.

   ![success](/assets/images/natas/level-5-to-6/success.jpg)

   The page prints the password for **natas7**.

## Password

```
bmg8SvU1LizuWjx3y7xkNERkHxGre0GS
```

**Troubleshooting**

* Getting **“Wrong secret”**? → Copy the secret **exactly** from `secret.inc` (no spaces/newlines).
* Can’t open `secret.inc`? → Make sure the path is correct: `/includes/secret.inc` (case-sensitive).
* Still stuck? → Re-check the Basic Auth credentials for **natas6**.

---

**Great work 🎉** You traced an included file, grabbed the secret, and used it to unlock **natas7**!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
