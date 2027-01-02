---
title: "Running Local Private AI for CTF & Security Work: Ollama, RAG & Air-Gapped Lab Guide"
description: "How to deploy a fast, private, offline AI workbench for cybersecurity labs and CTF study using Ollama, local embeddings, and a hardened loopback architecture—without leaking sensitive logs or code to public clouds."
pubDate: "2026-11-18"
slug: "local-private-ai-ollama-rag-cybersec"
category: "Playbooks"
difficulty: "Beginner"
tags: ["playbook", "ai-security", "local-ai", "lab-setup", "automation", "yara", "sigma"]
featured: false
comments: true
readingTime: 6
---

Pasting an internal nginx config, a client PCAP transcript, or decompiled Ghidra pseudocode into a public web chatbot is one of the easiest OPSEC mistakes to make during a late-night triage or CTF session. Even with opt-out toggles, sensitive strings still cross external networks and third-party logging pipelines.

Running **Ollama** alongside a small **local RAG index** keeps the entire loop—model weights, embeddings, and your personal Markdown notes—inside loopback (`127.0.0.1`) on your own hardware, with zero internet required once models are pulled.

![AI Local Workbench](/assets/images/manpage/suipad.gif)

---

## 🎬 Watch First: Hosting Private Local AI with Ollama

If you haven't spun up a local inference stack yet, NetworkChuck's two walkthroughs are beginner-friendly and show the full local workflow end-to-end:

<div class="embed-16x9">
  <iframe src="https://www.youtube.com/embed/Wjrdr0NU4Sk"
          title="host ALL your AI locally — NetworkChuck"
          allowfullscreen loading="lazy"></iframe>
</div>

<div class="embed-16x9">
  <iframe src="https://www.youtube.com/embed/WxYC9-hBM_g"
          title="Run your own AI (but private) — NetworkChuck"
          allowfullscreen loading="lazy"></iframe>
</div>

---

## Loopback Workbench Architecture & Tradeoffs

Before pulling gigabytes of weights, understand how local components talk to each other—and where cloud models still have an edge:

```text
+-----------------------+   127.0.0.1:11434    +---------------------------+
| Python RAG / OpenWebUI| -------------------> | Ollama Daemon (llama.cpp) |
| (Chunks + Cosine TopK)|                      | GGUF Weights + KV Cache   |
+-----------+-----------+                      +---------------------------+
            |                                                |
            v                                                v
  ./notes/*.md + SQLite Cache                     Zero Outbound WAN Egress
```

| Use Case | Local AI (Ollama / llama.cpp) | Frontier Cloud API | Practical Choice |
|---|---|---|---|
| **Client logs, PCAPs, internal configs** | Zero external egress; works offline | Requires enterprise DPA + zero-retention tier | **Local AI** (safe by default) |
| **CTF syntax helpers, regex, Python scripts** | Sub-second streaming, zero API cost | Great, but overkill for quick helpers | **Local AI** (7B–14B coding models excel here) |
| **Searching your own Obsidian / write-up notes** | Private embeddings + local RAG | Requires uploading your personal vault | **Local AI + Local RAG** |
| **Huge multi-file audits (200k+ context)** | Limited by local VRAM & KV-cache RAM | Massive context + frontier reasoning | **Sanitized Cloud API** (redact secrets first) |

---

## Hardware Sizing, Quantization & KV-Cache Math

Two numbers govern whether a local model flies or crawls: **weight quantization** and **KV-cache memory**. `Q4_K_M` (4-bit mixed k-quantization) shrinks a 7B model from ~14 GB (FP16) down to roughly 4.5 GB while keeping coding accuracy sharp. However, increasing your context length (`num_ctx`) from `4096` to `32768` grows the KV-cache linearly in VRAM—if that pushes total memory past your GPU's capacity, Ollama spills layers onto system RAM and tokens/sec drops sharply.

| Hardware Tier | Comfortable Model Size | Ideal Roles in Your Security Lab |
|---|---|---|
| **CPU-only / 8 GB RAM** | `3B–4B` (`Q4_K_M`) + tiny embedder | Fast CLI cheat-sheets, log formatting, quick Markdown search. |
| **8 GB VRAM GPU** | `7B–9B` (`Q4_K_M`, 8k ctx) | Daily coding helper, Bash/Python refactoring, decompiled C explanations. |
| **12–16 GB VRAM GPU** | `14B` (`Q4_K_M`, 16k ctx) | Strong reasoning, CTF write-up drafting, YARA/Sigma rule prototyping. |
| **24 GB+ VRAM / 32 GB+ Unified** | `24B–32B` (`Q4_K_M`) | Complex multi-function reverse-engineering assistance and review. |

Verify your daemon and pull both a coding model and an embedding model locally:

```bash
# 1. Verify Ollama is installed and check downloaded models
ollama --version
ollama list

# 2. Pull a fast coding/reasoning model + a lightweight local embedding model
ollama pull qwen2.5-coder:7b
ollama pull nomic-embed-text

# 3. Quick offline CLI test + inspect GPU/CPU layer split while loaded
ollama run qwen2.5-coder:7b --verbose "Explain what checksec NX, PIE, and Full RELRO mean in 5 bullet points."
ollama ps
```

Passing `--verbose` prints exact `prompt eval rate` and `eval rate` (tokens/sec), so you can spot CPU fallback immediately. When analyzing long crash logs or decompiled functions on an 8 GB GPU, create a tuned local `Modelfile` (`FROM qwen2.5-coder:7b`, `PARAMETER num_ctx 8192`, `PARAMETER temperature 0.2`) with `ollama create sec-coder -f Modelfile` to lock low-hallucination decoding and prevent KV-cache allocations from spilling into system RAM.

---

## Locking Down Local Inference (Ports, CORS, and Air-Gap Checks)

Two common home-lab mistakes turn a "private" AI box into an open target:

1. **Binding port `11434` to `0.0.0.0`:** Anyone on shared café Wi-Fi or your LAN can query `/api/generate`, exhaust your GPU, or pull arbitrary models with zero auth. Keep `OLLAMA_HOST=127.0.0.1:11434`.
2. **Permissive `OLLAMA_ORIGINS=*`:** Even when bound to `127.0.0.1`, allowing wildcard CORS origins lets any malicious website you open in your browser issue cross-origin `fetch("http://127.0.0.1:11434/api/...")` calls from JavaScript. Leave `OLLAMA_ORIGINS` restricted to localhost or your specific WebUI origin.

Verify socket bindings and test an air-gapped Docker UI setup:

```bash
# Confirm Ollama listens ONLY on 127.0.0.1:11434 (not 0.0.0.0 or [::])
ss -tulpn | grep 11434
curl -s http://127.0.0.1:11434/api/tags | head -c 200

# Run Open WebUI bound strictly to loopback
docker run -d \
  --name open-webui \
  --restart unless-stopped \
  -p 127.0.0.1:3000:8080 \
  --add-host=host.docker.internal:host-gateway \
  -e OLLAMA_BASE_URL=http://host.docker.internal:11434 \
  -v open-webui:/app/backend/data \
  ghcr.io/open-webui/open-webui:main
```

Stick to `GGUF` or `safetensors` formats rather than unverified `.pkl` checkpoints, and validate air-gap isolation once by running your client container with `--network=none` (or disabling Wi-Fi) to prove zero outbound requests are needed.

![Suisei Chill](/assets/images/picoctf/suisei-5.gif)

---

## Chunked Local RAG Over Your CTF Notes (With Caching)

A naive RAG script that truncates each file to 1,800 characters drops anything past page one, and re-embedding 250 Markdown files on every question wastes minutes. Split notes into overlapping chunks, cache vectors in a local SQLite database by `(path, mtime)`, and keep an important security caveat in mind: **never mix untrusted public write-ups with sensitive prompts**, because adversarial text hidden in a downloaded Markdown file can still prompt-inject your local assistant.

```python
#!/usr/bin/env python3
"""Minimal offline Markdown RAG over CTF notes with chunking and SQLite vector cache."""
import json
import math
import sqlite3
import urllib.request
from pathlib import Path

OLLAMA_URL = "http://127.0.0.1:11434"
EMBED_MODEL = "nomic-embed-text"
CHAT_MODEL = "qwen2.5-coder:7b"

def post_json(path: str, payload: dict) -> dict:
    req = urllib.request.Request(
        f"{OLLAMA_URL}{path}",
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=60) as resp:
        return json.loads(resp.read().decode("utf-8"))

def embed(text: str) -> list[float]:
    return post_json("/api/embeddings", {"model": EMBED_MODEL, "prompt": text})["embedding"]

def chunk_text(text: str, size: int = 1200, overlap: int = 200) -> list[str]:
    step = max(1, size - overlap)
    return [text[i : i + size] for i in range(0, len(text), step) if text[i : i + size].strip()]

def cosine(a: list[float], b: list[float]) -> float:
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a)) or 1.0
    nb = math.sqrt(sum(y * y for y in b)) or 1.0
    return dot / (na * nb)

def sync_index(db: sqlite3.Connection, notes_dir: str) -> None:
    db.execute("CREATE TABLE IF NOT EXISTS chunks (path TEXT, mtime REAL, chunk TEXT, vec TEXT)")
    for md in Path(notes_dir).rglob("*.md"):
        mtime = md.stat().st_mtime
        row = db.execute("SELECT mtime FROM chunks WHERE path=? LIMIT 1", (str(md),)).fetchone()
        if row and row[0] == mtime:
            continue
        db.execute("DELETE FROM chunks WHERE path=?", (str(md),))
        for piece in chunk_text(md.read_text(encoding="utf-8", errors="ignore")):
            db.execute(
                "INSERT INTO chunks VALUES (?, ?, ?, ?)",
                (str(md), mtime, piece, json.dumps(embed(piece))),
            )
    db.commit()

def search_notes(notes_dir: str, question: str, top_k: int = 4) -> str:
    with sqlite3.connect("ctf_rag.db") as db:
        sync_index(db, notes_dir)
        q_vec = embed(question)
        scored = []
        for path, _, chunk, vec_json in db.execute("SELECT * FROM chunks"):
            scored.append((cosine(q_vec, json.loads(vec_json)), Path(path).name, chunk))

    scored.sort(key=lambda x: x[0], reverse=True)
    context = "\n\n---\n\n".join(f"[{name}]\n{text}" for _, name, text in scored[:top_k])
    prompt = f"Answer using only the local CTF notes below. Cite filenames.\n\n{context}\n\nQuestion: {question}"
    return post_json("/api/generate", {"model": CHAT_MODEL, "prompt": prompt, "stream": False})["response"]

if __name__ == "__main__":
    print(search_notes("./notes", "How do I check SUID binaries and Linux capabilities?"))
```

---

## Lab Hygiene & Pairings

Pair your local AI workbench with these foundational lab guides on this blog:
- [Build a Home Cybersecurity Lab](/posts/home-cyber-lab/) — Isolated VLANs, VM snapshots, and safe test targets.
- [Learn Linux with WSL](/posts/wsl-linux-starter/) — Clean Linux tooling side-by-side with Windows GPU acceleration.
- [AI Agents & Model Context Protocol (MCP) Security Playbook (2026)](/posts/ai-agents-mcp-security-playbook/) — Safely wiring your local models to tools.

---

### Thanks for reading!

Your notes, your GPU, your rules — zero leaks, zero monthly token anxiety, and instant lookup across all your CTF study logs.

Until next time — **Otsumachi!! 💖☄️✨**

![Cinema](/assets/images/automation/sui.gif)
