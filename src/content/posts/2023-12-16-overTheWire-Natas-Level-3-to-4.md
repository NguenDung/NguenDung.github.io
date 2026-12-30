---
title: "OverTheWire Natas — Level 3 → 4"
description: "A step by step tutorial for OverTheWire Natas Level 3 → 4."
pubDate: "2024-01-26"
slug: "overTheWire-Natas-Level-3-to-4"
category: "Web"
series: "natas"
seriesOrder: 4
difficulty: "Intermediate"
tags: ["overthewire", "web", "http", "auth-bypass", "burp-suite"]
officialUrl: "https://overthewire.org/wargames/natas/natas4.html"
comments: true
readingTime: 1
---

## Login

URL: <http://natas4.natas.labs.overthewire.org>  
Credentials: **natas4:QryZXc2e0zahULdHrtHxzyYkj59kUxLQ**

![homepage](/assets/images/natas/level-3-to-4/file.jpg)

---

## Task

After logging in, the page shows:

```

Access disallowed. You are visiting from "" while authorized users should come only from "[http://natas5.natas.labs.overthewire.org/](http://natas5.natas.labs.overthewire.org/)"

```

This means the server checks the **HTTP Referer** header.

---

## A little bit of Theory

* **Referer header** is sent by browsers to indicate the previous page.  
* It can be modified easily — so using it for access control is insecure.  
* With **Burp Suite**, we can intercept and change this header before sending it to the server.

**Further reading:**

* <a href="https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Referer" target="_blank" rel="noopener">MDN: Referer</a>  
* <a href="https://portswigger.net/burp" target="_blank" rel="noopener">Burp Suite</a>

---

## Solution

1. **Setup Burp Proxy**  
   - In Burp: *Proxy → Options → Proxy Listeners*, ensure listener at `127.0.0.1:8080`.  
   - Configure your browser to use the proxy.  

   ![proxy-setup](/assets/images/natas/level-3-to-4/proxy.jpg)

2. **Intercept the request**  
   - Visit <http://natas4.natas.labs.overthewire.org>.  
   - Burp intercepts the HTTP request.  

   ![intercept](/assets/images/natas/level-3-to-4/intercept.jpg)

3. **Modify the Referer header**  
   Change:
    ```
    Referer: [http://natas4.natas.labs.overthewire.org/](http://natas4.natas.labs.overthewire.org/)
    ```

    to:

    ```
    Referer: [http://natas5.natas.labs.overthewire.org/](http://natas5.natas.labs.overthewire.org/)
    ```

    ![edit-header](/assets/images/natas/level-3-to-4/edit.jpg)

4. **Forward the request**  
    Once forwarded, the server grants access and reveals the password.


    ```
    Access granted. The password for natas5 is 0n35PkggAPm2zbEpOU802c0x0Msn1ToK
    ```

    ![success](/assets/images/natas/level-3-to-4/success.jpg)
    ![final](/assets/images/natas/level-3-to-4/final.jpg)


---
## Password


```
0n35PkggAPm2zbEpOU802c0x0Msn1ToK
```

---

**Troubleshooting**

* No traffic in Burp? → Check your browser proxy settings.  
* Still blocked? → Make sure the Referer is **exactly** `http://natas5.natas.labs.overthewire.org/`.  
* Forgot to forward? → The server won’t reply until you press **Forward** in Burp.

---

**Nice 🎉** You’ve just spoofed an HTTP header and bypassed weak Referer-based controls with Burp Suite!

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💖☄️✨

![Cinema](/assets/images/advice/cinema.gif)
