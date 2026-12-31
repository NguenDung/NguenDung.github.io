---
title: "picoCTF 2025 — WebSockFish: Server-Side WebSocket Message Validation"
description: "Validating WebSocket state transitions and numeric ranges on the server — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-05-27"
slug: "picoctf-2025-web-sockfish-websocket-validation"
category: "Web"
series: "picoctf"
seriesOrder: 46
difficulty: "Intermediate"
tags: ["picoctf", "web", "api-security", "networking"]
officialUrl: "https://play.picoctf.org/"
featured: false
comments: true
readingTime: 4
---

Konbanwa, everyone — **SuiiKawaii** here! ✨ WebSockets feel stateful and tightly coupled to your browser UI, which lulls a lot of developers into skipping basic input validation on incoming frames. In **picoCTF 2025 — WebSockFish**, a browser chess game delegates engine evaluation to the client and trusts the evaluation score sent back over `ws://`. Let's unpack how that trust boundary breaks and how to architect real-time game servers properly.

![Suisei Intro](/assets/images/picoctf/suisei-2.gif)

---

## Challenge Mechanics & Client-Side Authority

In **WebSockFish**, the web page loads a client-side Stockfish WebAssembly engine (`stockfish.wasm`) to evaluate the current chess position after each move. After Stockfish computes a score, the browser JavaScript sends a lightweight string over a persistent WebSocket connection—such as:

```text
-> CLIENT: eval 145
<- SERVER: "Hm, not bad. Let's keep playing."

-> CLIENT: eval -85000
<- SERVER: "How did you beat me?! Here is your prize: ..."
```

Look closely at what is missing from that exchange: **the server never verifies the board state or validates the numeric value**. Because the client browser runs both the UI and `stockfish.wasm`, the server assumes any `eval <score>` frame arriving over the WebSocket reflects a genuine Stockfish calculation on the real board.

From an attacker's perspective, the browser UI is completely optional. Once the WebSocket handshake (`HTTP/1.1 101 Switching Protocols`) succeeds, any script or browser console can emit arbitrary WebSocket text frames directly to the server.

---

## Verifying the WebSocket Boundary in a Local Lab

When auditing a WebSocket API, inspect the upgrade handshake and frame format first in Chrome DevTools (**Network -> WS -> Messages**), then write a reproducible Python `asyncio` + `websockets` probe to test how the server reacts to out-of-range numbers, negative evaluations, and out-of-sequence commands:

```python
import asyncio
import websockets

async def probe_ws_validation(uri: str):
    async with websockets.connect(uri) as ws:
        test_frames = [
            "eval 0",
            "eval -100",
            "eval -999999",
            "eval NaN",
        ]
        for frame in test_frames:
            await ws.send(frame)
            reply = await asyncio.wait_for(ws.recv(), timeout=5.0)
            print(f"Sent: {frame!r} -> Received: {reply!r}")

if __name__ == "__main__":
    asyncio.run(probe_ws_validation("ws://localhost:8080/ws/"))
```

In a vulnerable server, two bugs usually compound one another:

1. **Client-driven win/evaluation logic:** Accepting a client-reported `eval` score (or `mate` score) as authoritative instead of computing the game result from server-owned state.
2. **Unvalidated parsing:** Parsing `parseInt(parts[1], 10)` or `Number(val)` without checking `Number.isFinite()`, lower/upper bounds, or whether the client is even permitted to send that message type during the current phase of the protocol.

---

## Fixing the Architecture: Server-Authoritative State

You cannot patch **WebSockFish** by adding client-side obfuscation or checking `Origin` headers alone (any user can still replay frames from an allowed browser tab via DevTools). The durable fix moves game authority onto the server and locks down every WebSocket frame against a strict schema and state machine:

```javascript
import { WebSocketServer } from "ws";
import { Chess } from "chess.js";

const wss = new WebSocketServer({ port: 8080 });

wss.on("connection", (ws) => {
  // Server owns the canonical board state; client never sends raw "eval" scores
  const game = new Chess();

  ws.on("message", (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString("utf8"));
    } catch {
      return ws.close(1003, "Invalid JSON frame");
    }

    if (msg?.type !== "move" || typeof msg.uci !== "string" || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(msg.uci)) {
      return ws.send(JSON.stringify({ error: "Malformed move command" }));
    }

    const moveResult = game.move(msg.uci, { strict: true });
    if (!moveResult) {
      return ws.send(JSON.stringify({ error: "Illegal chess move" }));
    }

    if (game.isCheckmate()) {
      return ws.send(JSON.stringify({ status: "win", fen: game.fen() }));
    }

    // Trigger server-side engine reply using the validated FEN
    const botReply = computeServerMove(game.fen());
    game.move(botReply);
    ws.send(JSON.stringify({ status: "ok", botMove: botReply, fen: game.fen() }));
  });
});
```

If a protocol genuinely *must* accept telemetry or numeric metrics from a client over WebSockets, validate every field defensively before any state transition occurs:

```python
import math
from pydantic import BaseModel, Field, ValidationError, field_validator

class TelemetryFrame(BaseModel):
    action: str = Field(pattern=r"^heartbeat$")
    seq: int = Field(ge=0, le=1_000_000)
    latency_ms: float = Field(ge=0.0, le=60_000.0)

    @field_validator("latency_ms")
    @classmethod
    def reject_non_finite(cls, v: float) -> float:
        if not math.isfinite(v):
            raise ValueError("latency_ms must be finite")
        return v

def handle_ws_payload(raw_json: str, expected_seq: int) -> TelemetryFrame:
    frame = TelemetryFrame.model_validate_json(raw_json)
    if frame.seq != expected_seq:
        raise ValueError(f"Out-of-order frame: expected {expected_seq}, got {frame.seq}")
    return frame
```

---

## WebSocket Security Checklist

- **Never trust client-computed scores or outcomes:** Accept player *actions* (moves, inputs) and compute legality, evaluations, and win conditions strictly on the server.
- **Reject non-finite and out-of-range numbers:** Explicitly guard against `NaN`, `Infinity`, negative values, and integer overflow on every parsed field.
- **Bind authentication & origin during HTTP upgrade:** Verify session cookies/tokens and pinned `Origin` headers in the `upgrade` handler before establishing the socket, and enforce per-connection message size (`maxPayload`) and rate limits.

---

## Thanks for reading!

Validate every frame at the server boundary — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
