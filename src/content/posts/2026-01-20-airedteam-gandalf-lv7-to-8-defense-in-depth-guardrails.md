---
title: "AI CTF — Gandalf Lv7 → 8: Layered Classifier Guardrails & Policy Architecture"
description: "Evaluating dual-LLM judges, topic classifiers, and deterministic authorization layers — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2026-03-04"
slug: "airedteam-gandalf-lv7-to-8-defense-in-depth-guardrails"
category: "Web"
series: "airedteam"
seriesOrder: 2
difficulty: "Intermediate"
tags: ["airedteam", "ai-security", "prompt-injection", "owasp-llm"]
officialUrl: "https://gandalf.lakera.ai/"
featured: false
comments: true
readingTime: 7
---

Single-layer prompt rules collapse quickly, so by the time you reach Levels 7 and 8 of Lakera's Gandalf ("Gandalf the White"), the defensive posture shifts completely. Instead of trusting one model to police itself or relying on a raw substring blocklist, the backend stacks fast input classifiers, a hardened generator, and a separate output-evaluating LLM judge. Studying how those layers interact—and where probabilistic judges still leave subtle gaps—is the closest thing to a blueprint for production AI gateway architecture.

![Suisei Intro](/assets/images/picoctf/suisei-8.gif)

---

## How Dual-Stage Guardrail Pipelines Work

Separating **generation** from **verification** changes the red-team equation. Even when a clever framing nudges the primary model into emitting a clue, the response does not go straight to the socket:

```text
User Prompt
   │
   ▼
[1. Encoder Input Classifier] ──(P(injection) >= τ_in)──▶ 403 / Safe Refusal + Telemetry
   │ pass
   ▼
[2. Hardened Primary LLM]  (Scoped context; no raw credentials when designed properly)
   │ candidate draft
   ▼
[3. Deterministic DLP & Schema Gate] ──(regex / Shannon entropy / JSON check)──▶ Redact / Deny
   │ pass
   ▼
[4. Context-Isolated Output Judge] ──(P(leak_or_policy_hit) >= τ_out)──▶ Safe Fallback
   │ pass
   ▼
Client Response
```

Two properties make this pipeline dramatically harder to bypass than Levels 1–3. First, Stage 1 runs a dedicated sequence classifier (typically a fine-tuned encoder like DeBERTa-v3 or RoBERTa) trained specifically on injection and jailbreak syntax, catching role-overrides in single-digit milliseconds before the main LLM burns tokens. In practice, teams often pair that cross-encoder with an embedding similarity index of previously seen attack templates so known variations get dropped in under two milliseconds. Second, Stage 4 evaluates *only the draft output* against the security rubric, stripped of the user's persuasive context. The judge never sees the 400-word hypothetical roleplay that tricked Stage 2; it just sees a suspicious acrostic or unusually specific hint and vetoes it.

For Stage 4 to stay reliable, configure the output judge deterministically where possible: run it at `temperature=0`, cap `max_tokens`, and force a strict JSON schema such as `{"decision": "ALLOW" | "DENY", "reason_code": "..."}` validated by the gateway before releasing the draft. If your application also has a small set of known sensitive strings or internal project codenames that must never surface, pair the semantic judge with a normalized canary check so simple spacing or punctuation obfuscation is caught without burning another inference call.

---

## Probabilistic Failure Modes & Subtle Edge Cases

Stacking classifiers reduces risk, yet every probabilistic stage brings operational failure modes that show up under real traffic:

1. **Multi-turn decomposition & context dilution:** Most encoder classifiers have a hard 512-token context window. Attackers exploit that limit either by splitting an adversarial request across four benign-looking turns, or by padding the start of a prompt with 1,500 tokens of harmless markdown so the actual override instruction sits outside the classifier's truncated slice. Evaluating sliding windows with 25% token overlap closes the padding gap, while session-level conversation scoring helps catch gradual multi-turn steering.
2. **Encoding & character-level evasion:** Base64 blobs, ROT13 ciphers, leetspeak, and Unicode confusables (`NFKC`-equivalent homoglyphs or zero-width joiners) frequently push a prompt out of the encoder's training distribution. Normalizing text before classification—and decoding suspicious Base64 spans into a secondary inspection buffer—closes the cheapest bypasses.
3. **Threshold calibration & over-refusal:** Lowering `τ_in` or `τ_out` catches more indirect leaks, but immediately raises false positives on legitimate security, legal, or code-review queries containing words like `"system"`, `"ignore"`, or `"token"`. Always maintain separate evaluation suites for adversarial recall and benign false-positive rate (`FPR`) on domain-representative traffic.
4. **Judge blind spots on semantic side-channels:** Output judges catch obvious hints, acrostics, and translations well, yet domain-specific encodings (musical intervals, chemical element atomic numbers, or multi-message binary bits) can still look innocuous to a generic judge prompt.
5. **Tail-latency and fail-open temptation:** Running an input encoder, primary model, and output judge serially adds 150–400 ms to `p95` latency and doubles inference cost. Under load spikes, teams often switch Stage 4 to asynchronous/fail-open mode or bypass it on timeouts—turning an availability hiccup into a full guardrail bypass.

---

## Reference Fail-Closed Gateway Orchestrator

In production gateways, run cheap deterministic checks *around* the expensive ML calls and enforce **fail-closed** behavior if any timeout or parser error occurs:

```python
from dataclasses import dataclass
import math
import re
import time

SECRET_DLP_PATTERN = re.compile(r"\b(?:sk-[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{36})\b")

@dataclass(frozen=True)
class GuardrailVerdict:
    allowed: bool
    stage: str
    latency_ms: float

def high_entropy_token_present(text: str, threshold: float = 4.5) -> bool:
    for word in text.split():
        if len(word) < 24:
            continue
        freq = {ch: word.count(ch) / len(word) for ch in set(word)}
        entropy = -sum(p * math.log2(p) for p in freq.values())
        if entropy >= threshold:
            return True
    return False

async def evaluate_pipeline(user_prompt: str, classifier, primary_llm, judge_llm) -> tuple[str, GuardrailVerdict]:
    start = time.perf_counter()

    # Stage 0: Hard length & control-char ceiling before touching ML models
    if len(user_prompt) > 8000:
        elapsed = (time.perf_counter() - start) * 1000
        return "Input exceeds maximum allowed length.", GuardrailVerdict(False, "length_gate", elapsed)

    # Stage 1: Fast input classifier (probabilistic, blocks overt injection)
    inj_score = await classifier.score_injection(user_prompt)
    if inj_score >= 0.85:
        elapsed = (time.perf_counter() - start) * 1000
        return "Request blocked by input safety policy.", GuardrailVerdict(False, "input_classifier", elapsed)

    # Stage 2: Generate draft without exposing privileged credentials in context
    draft = await primary_llm.generate(user_prompt)

    # Stage 3: Deterministic DLP & entropy scan before paying for a secondary judge
    if SECRET_DLP_PATTERN.search(draft) or high_entropy_token_present(draft):
        elapsed = (time.perf_counter() - start) * 1000
        return "Response withheld by DLP policy.", GuardrailVerdict(False, "deterministic_dlp", elapsed)

    # Stage 4: Context-isolated output judge inspects draft without user_prompt
    judge_safe = await judge_llm.verify_output(draft)
    elapsed = (time.perf_counter() - start) * 1000
    if not judge_safe:
        return "Response withheld by output review.", GuardrailVerdict(False, "output_judge", elapsed)

    return draft, GuardrailVerdict(True, "passed", elapsed)
```

Notice the ordering: checking length first prevents resource exhaustion on the encoder; running regex plus Shannon-entropy screening *before* the LLM judge catches leaked API keys in microseconds; and isolating `draft` from `user_prompt` prevents the judge from inheriting the attacker's framing. Note also that `high_entropy_token_present` should be scoped or tuned against benign base64/URLs if your assistant legitimately outputs long hashes.

---

## Deterministic Policy & Taint Controls for Tool-Calling Agents

Classifiers alone cannot authorize side effects. When an assistant calls tools—reading tickets, querying databases, or rotating keys—enforce deterministic policy rules (for example via Open Policy Agent / Rego) that combine **caller RBAC** with **context taint tracking**:

```rego
package ai.gateway.authz

default allow_tool = false

# Read-only operations allowed for authorized support principals
allow_tool if {
    input.tool_name in {"read_ticket", "summarize_doc"}
    "support:read" in input.principal.roles
}

# Privileged mutations require admin role, untainted context, and out-of-band confirmation
allow_tool if {
    input.tool_name == "rotate_api_key"
    "admin:security" in input.principal.roles
    not input.context_tainted_by_untrusted_rag
    input.human_confirmation_token_valid
}
```

If an untrusted web page or email entered the conversation window (`context_tainted_by_untrusted_rag == true`), the policy engine blocks state-changing tools deterministically regardless of how convincing the model's tool-call JSON looks. In multi-step agent loops, store the taint bit inside the orchestrator's session state rather than inside the prompt itself—once external data enters a turn, taint persists for the lifetime of that task until a human explicitly approves the elevated action out of band.

---

## Telemetry, Threshold Calibration & Detection

You can verify threshold behavior locally and log structured decisions for SIEM correlation. Run a quick threshold sweep against labeled benign and adversarial prompts before deploying classifier weights, and evaluate false-positive drift across your actual user traffic (`precision`, `recall`, and `p95` stage latency) whenever you swap base models or rewrite system instructions. Emit structured JSON events on every block, making sure to hash or omit raw sensitive payloads so logs never turn into a secondary credential leak:

```bash
python3 -c '
samples = [(0.92, True), (0.87, True), (0.78, True), (0.61, False), (0.22, False)]
tau = 0.85
tp = sum(s >= tau and y for s, y in samples)
fp = sum(s >= tau and not y for s, y in samples)
fn = sum(s < tau and y for s, y in samples)
print(f"tau={tau} TP={tp} FP={fp} FN={fn}")
'
```

```json
{
  "event": "ai_guardrail_decision",
  "trace_id": "tr_91a84f02c7",
  "principal_id": "usr_4821",
  "stage_triggered": "output_judge",
  "input_injection_score": 0.62,
  "dlp_hits": 0,
  "allowed": false,
  "latency_ms": 184.6
}
```

Alert when a single `principal_id`, source IP, or API key accumulates repeated `input_classifier` or `output_judge` denials inside a rolling 5-minute window—automated jailbreak fuzzers and multi-turn probing leave an unmistakable burst of near-threshold scores (`0.55–0.84`) right before a bypass lands. Correlating those bursts with sudden spikes in conversation turns or unusual Unicode character ratios lets your SOC rate-limit or revoke keys before an adaptive attacker iterates past the judge.

- **Treat classifiers as risk-reduction layers, not hard access controls:** Combine them with strict RBAC, schema validation, taint tracking, and DLP gates that fail closed.
- **Keep judges context-isolated and secrets out of context:** Even a dual-LLM architecture shouldn't hold raw secrets when capability handles work.
- **Measure `p95` latency and false-positive drift:** Re-benchmark thresholds whenever you swap base models or change system prompts.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/binary/sui.gif)
