---
title: "picoCTF 2021 — Wireshark Doo Dooo Do Doo"
description: "Network forensics walkthrough for picoCTF 2021 Wireshark Doo Dooo Do Doo: filtering HTTP traffic in a PCAP capture and decoding ROT13."
pubDate: "2026-04-14"
slug: "picoctf-2021-wireshark-doo-dooo-do-doo"
category: "Forensics"
series: "picoctf"
seriesOrder: 15
difficulty: "Beginner"
tags: ["picoctf", "forensics", "wireshark", "networking", "classical-cipher"]
officialUrl: "https://play.picoctf.org/"
comments: true
readingTime: 4
---

Halloo **SuiiKawaii** dessu!! Opening a raw packet capture packed with thousands of unrelated frames can feel overwhelming if you scroll packet by packet. In **picoCTF 2021 — Wireshark Doo Dooo Do Doo**, we will triage `shark1.pcapng` methodically using `tshark` protocol statistics, isolate the exact HTTP stream carrying hidden data, and reverse its lightweight substitution cipher.

![Suisei](/assets/images/picoctf/suisei-5.gif)

---

## Challenge Context

You download `shark1.pcapng`, a capture file recorded across noisy background network chatter, with a simple prompt asking you to recover the flag. Rather than clicking aimlessly through the Wireshark GUI, let's build a repeatable terminal triage workflow first.

---

## Initial Recon: Protocol Hierarchy & Conversations

Whenever you inspect an unfamiliar `.pcap` or `.pcapng`, always profile the capture size, **Protocol Hierarchy Statistics** (`io,phs`), and top talkers before writing display filters:

```bash
$ capinfos -c -d shark1.pcapng
File name:           shark1.pcapng
Number of packets:   64691

$ tshark -r shark1.pcapng -q -z io,phs
===================================================================
Protocol Hierarchy Statistics
Filter:

eth                                      frames:64691 bytes:...
  ip                                     frames:64200 bytes:...
    tcp                                  frames:...
      http                               frames:12 bytes:...
        data-text-lines                  frames:4 bytes:...
===================================================================
```

Look at those numbers: out of **64,691 packets**, almost everything is background TCP/UDP noise (TLS handshakes, keepalives, DNS queries), while only **12 frames** speak HTTP and just **4 frames** carry `data-text-lines`. Profiling the hierarchy eliminates 99.9% of the capture in two seconds.

---

## Stream Isolation & Traffic Inspection

Next, list the HTTP responses along with their `tcp.stream` IDs, HTTP status codes, and MIME types so we know which conversation deserves deep inspection:

```bash
$ tshark -r shark1.pcapng -Y "http.response" \
  -T fields -e frame.number -e tcp.stream -e http.response.code -e http.content_type
828     5       200     text/html
...
```

**TCP stream 5** stands out immediately: an `HTTP/1.1 200 OK` serving `text/html`. Let's reassemble the full bidirectional TCP stream in ASCII:

```bash
$ tshark -r shark1.pcapng -q -z follow,tcp,ascii,5
===================================================================
Follow: tcp,ascii
Filter: tcp.stream eq 5
Node 0: 192.168.38.104:58098
Node 1: 18.217.1.57:80
-------------------------------------------------------------------
GET / HTTP/1.1
Host: 18.217.1.57
User-Agent: Mozilla/5.0 ...
Accept: text/html,application/xhtml+xml...
-------------------------------------------------------------------
HTTP/1.1 200 OK
Server: Apache/2.4.29 (Ubuntu)
Content-Type: text/html; charset=UTF-8

Gur synt vf cvpbPGS{...}
===================================================================
```

*(Prefer the Wireshark desktop UI? Type `http.content_type contains "text"` or `tcp.stream eq 5` in the display filter bar, right-click the response frame, and choose **Follow → HTTP Stream** — Wireshark also handles chunked transfer encoding or gzip decompression automatically when present.)*

---

## Decoding the Obfuscated Response

Examine the returned HTML payload closely:

```text
Gur synt vf cvpbPGS{...}
```

Even without running a frequency analyzer, four structural clues give the cipher away immediately:
- `Gur` (3 letters) matches `The`
- `synt` (4 letters) matches `flag`
- `vf` (2 letters) matches `is`
- `cvpbPGS{` (7 letters + `{`) mirrors `picoCTF{`, preserving exact uppercase/lowercase alignment (`PGS` ↔ `CTF`)!

Checking the modular offset confirms **ROT13** (a monoalphabetic Caesar shift of +13 over the 26-letter Latin alphabet, leaving digits, spaces, and `{}` punctuation untouched):
- `c` (index 2) + 13 = `p` (index 15)
- `v` (index 21) + 13 mod 26 = `i` (index 8)
- `G` (index 6) + 13 = `T` (index 19)

Because ROT13 is self-inverse (`13 + 13 ≡ 0 mod 26`), applying the same rotation recovers the plaintext cleanly in either `tr` or Python:

```bash
$ echo "Gur synt vf cvpbPGS{...}" | tr 'A-Za-z' 'N-ZA-Mn-za-m'
The flag is picoCTF{...}

$ python3 -c 'import codecs; print(codecs.decode("Gur synt vf cvpbPGS{...}", "rot_13"))'
The flag is picoCTF{...}
```

---

## Key Takeaways for Real-World Network Forensics

1. **Top-down triage beats scrolling:** `tshark -q -z io,phs`, `-z conv,tcp`, and `-z http,tree` quickly surface anomalous protocols or plain-HTTP data leaks buried inside high-volume enterprise PCAPs.
2. **Memorize known-plaintext signatures:** Recognizing how `picoCTF{` transforms under ROT13 (`cvpbPGS{`), Base64 (`cGljb0NUR`), and hex (`7069636f4354467b`) saves minutes during both CTFs and incident-response triage of C2 beacons.
3. **Obfuscation is never confidentiality:** Sending sensitive payloads over unencrypted HTTP (`tcp/80`) with simple substitution encoding leaves complete plaintext visibility to any passive tap on the wire; enforce TLS 1.3 everywhere.

---

## Thanks for reading!

Happy packet hunting — **Otsumachi!!** 💙☄️✨

![Cinema](/assets/images/advice/cinema.gif)
