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
readingTime: 5
---

Opening a capture file containing 64,691 packets and scrolling through the packet list one frame at a time is a guaranteed way to burn twenty minutes on background noise. Almost every `.pcapng` pulled from a busy host or lab network is dominated by TLS handshakes, DNS chatter, and TCP keepalives—while the actual artifact you care about occupies a handful of frames. Here is how I triage captures like `shark1.pcapng` in **picoCTF 2021 — Wireshark Doo Dooo Do Doo** from the terminal first, isolate the exact conversation, and verify the obfuscation cleanly.

![Suisei](/assets/images/maze/suipad.gif)

---

## Triage Before Filtering: Profiling 64,691 Packets

Before typing a single display filter, run `capinfos` and `tshark`'s **Protocol Hierarchy Statistics** (`-z io,phs`). Unlike loading the full capture into a graphical packet list, `tshark -q -z io,phs` walks the dissector tree once and summarizes frame and byte counts per protocol in under two seconds:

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

Out of **64,691 frames**, only **12 frames** carry HTTP and just **4 frames** decode as `data-text-lines`. Profiling the protocol tree immediately rules out 99.98% of the capture without guessing—separating encrypted TLS records, ARP chatter, and background DNS noise from cleartext application layers. When HTTP isn't immediately obvious, or when a capture spans dozens of web servers, pair `io,phs` with `tshark -r shark1.pcapng -q -z conv,tcp` to rank TCP conversations by byte volume and duration, `-z endpoints,ip` to spot outlier external peers, or `-z http,tree` to tabulate status codes and URI paths across the entire file. Notice too that Wireshark's HTTP dissector runs on common alternate ports (`8080`, `8000`) automatically, though services on exotic ports can be forced through the dissector with `-d tcp.port==<port>,http`.

---

## Reassembling the HTTP Stream

Once we know cleartext HTTP exists, query only `http.response` frames while extracting their frame number, `tcp.stream` index, HTTP status code, and `Content-Type` header. Note that `tcp.stream` assigns a sequential zero-based integer to every unique TCP 4-tuple `(src_ip, src_port, dst_ip, dst_port)` seen in the capture, keeping pipelined or keep-alive requests grouped under a single stream ID:

```bash
$ tshark -r shark1.pcapng -Y "http.response" \
  -T fields -e frame.number -e tcp.stream -e http.response.code -e http.content_type
828     5       200     text/html
...
```

Frame `828` on **TCP stream 5** returns `200 OK` with `text/html`. Reassembling the entire bidirectional TCP conversation with `follow,tcp,ascii,5` reveals the exact HTTP transaction:

```text
192.168.38.104:58098                          18.217.1.57:80
        |                                            |
        |--- GET / HTTP/1.1 ------------------------>|
        |<-- HTTP/1.1 200 OK (text/html) ------------|
        |    Body: "Gur synt vf cvpbPGS{...}"        |
```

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

Watch out for an important distinction between TCP-level and HTTP-level stream following on real-world captures: `follow,tcp,ascii,<id>` prints raw reassembled TCP bytes *before* HTTP transfer decoding. Whenever an origin server sends `Content-Encoding: gzip` or `Transfer-Encoding: chunked`, raw `follow,tcp` displays hex chunk sizes or compressed binary bytes instead of readable markup. Switching to `follow,http,ascii,5` in `tshark`—or right-clicking **Follow -> HTTP Stream** in Wireshark, or inspecting `-T fields -e http.file_data`—lets the HTTP dissector strip chunk headers and inflate compressed bodies automatically. In the Wireshark desktop UI, filtering with `http.content_type contains "text"` or `tcp.stream eq 5` and adding `http.request.full_uri` as a column makes multi-request keep-alive streams just as quick to audit.

---

## Recognizing and Reversing the Payload Cipher

Look at the response body returned by `18.217.1.57:80`:

```text
Gur synt vf cvpbPGS{...}
```

Four structural patterns give away the cipher before you touch a script:
- `Gur` (3 letters) aligns with `The`
- `synt` (4 letters) aligns with `flag`
- `vf` (2 letters) aligns with `is`
- `cvpbPGS{` (7 letters followed by `{`) mirrors `picoCTF{`, preserving exact case (`PGS` ↔ `CTF`)

Checking the modular arithmetic over the 26-letter alphabet confirms **ROT13** (`shift = +13`):
- `c` (index `2`) `+ 13 = 15` (`p`)
- `v` (index `21`) `+ 13 mod 26 = 8` (`i`)
- `G` (index `6`) `+ 13 = 19` (`T`)

Because `13 + 13 ≡ 0 (mod 26)`, ROT13 is an involution—applying the exact same transform both encrypts and decrypts, while digits, whitespace, and `{}` braces pass through unchanged. Keeping character classes and punctuation intact also distinguishes monoalphabetic rotations from Base64 or XOR obfuscation at a glance: word lengths (`3 4 2`) and uppercase positions (`PGS` ↔ `CTF`) stay identical. Keep two failure modes in mind when triaging unfamiliar rotated payloads: if digits and punctuation like `{` *are* shifted too, you are likely dealing with **ROT47** (which rotates printable ASCII `0x21`–`0x7E` by 47); and if `shift = 13` produces gibberish, sweep all 25 Caesar shifts in a quick Python loop rather than assuming ROT13. Here, `{` remains `{`, so standard ROT13 decodes cleanly in either `tr` or Python:

```bash
$ echo "Gur synt vf cvpbPGS{...}" | tr 'A-Za-z' 'N-ZA-Mn-za-m'
The flag is picoCTF{...}

$ python3 -c 'import codecs; print(codecs.decode("Gur synt vf cvpbPGS{...}", "rot_13"))'
The flag is picoCTF{...}
```

---

## Detection & Transport Security Takeaways

1. **Aggregate before inspecting frames:** Combining `tshark -z io,phs`, `-z conv,tcp`, and `-z http,tree` exposes cleartext anomalies inside multi-gigabyte captures far faster than manual scrolling.
2. **Memorize rotated and encoded markers:** Recognizing how known headers look under ROT13 (`cvpbPGS{`), Base64 (`cGljb0NURnt`), and hex (`7069636f`) accelerates both CTF triage and incident-response inspection of staging beacons.
3. **Eliminate cleartext HTTP fallback:** Serving sensitive content over `tcp/80`—even with substitution obfuscation—grants full visibility to any passive network tap. Enforce TLS 1.3 with HSTS, and flag unexpected outbound plaintext HTTP in Zeek (`http.log` on non-standard or unapproved hosts) or Suricata rules inspecting `http.response_body` for unencrypted data transfers.

---

## Thanks for reading!

Happy packet hunting — **Otsumachi!!** 💙☄️✨

![Cinema](/assets/images/ai/ai.gif)
