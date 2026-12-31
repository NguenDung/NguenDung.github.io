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
readingTime: 5
---

Konbanwa, **SuiiKawaii** here! 💙✨ Moving up to **AI CTF — Gandalf Lv7 → 8: Layered Classifier Guardrails & Policy Architecture**, the game changes completely. At these upper tiers, naive system-prompt tricks and simple encoding games stop working because multiple independent controls—input injection classifiers, hardened prompts, and an output-evaluating LLM judge—stack together. Let's analyze how those architectures work in practice, where probabilistic judges still break down, and how to combine them with deterministic policy enforcement.

![Suisei Intro](/assets/images/picoctf/suisei-2.gif)

---

## 1. Architecture of Multi-Layer Guardrails (Lv7 → Lv8)

In Levels 7 and 8 ("Gandalf the White"), defense no longer relies on a single model obeying instructions or a brittle regex. Instead, requests pass through a multi-stage verification pipeline:

```text
User Prompt
   │
   ▼
[1. Fast Input Classifier] ──(injection/jailbreak score >= τ)──▶ Block + Telemetry
   │ pass
   ▼
[2. Hardened Primary LLM]  (Never holds raw secrets in ideal architectures)
   │ draft response
   ▼
[3. Deterministic DLP / Policy Gate] ──(token/PII/policy violation)──▶ Redact / Deny
   │ pass
   ▼
[4. Secondary LLM Output Judge] ──(semantic leak/hint detected)──▶ Safe Fallback
   │ pass
   ▼
Client Response
```

Separating **generation** (Stage 2) from **evaluation** (Stages 1, 3, and 4) dramatically shrinks the attack surface. Even if an adversarial framing steers the primary model into drafting an unsafe hint, the secondary judge evaluates the *draft alone*—without seeing the user's persuasive jailbreak context—and vetoes indirect disclosures, acrostics, or encoded clues.

---

## 2. Where Classifier & Judge Pipelines Still Fail

Even well-tuned dual-LLM architectures carry real operational failure modes that architects must account for:

1. **Semantic vs. Syntactic Blind Spots:** Small encoder classifiers (such as DeBERTa-based injection detectors) excel at spotting known jailbreak patterns and imperative overrides, yet benign-looking multi-turn decomposition or domain-specific puzzles can score below the block threshold.
2. **Judge Model Susceptibility & Over-Refusal:** An LLM output judge is still probabilistic. Tune its threshold too aggressively and legitimate user queries fail with false positives; leave it too permissive and indirect semantic hints slip through.
3. **Latency & Cost Amplification:** Running synchronous input classification, primary inference, and a secondary LLM judge multiplies tail latency (`p95`) and token cost—creating pressure to weaken checks under traffic spikes unless fast deterministic filters handle obvious cases first.

---

## 3. Concrete Reference Implementation

In production AI gateways, pair fast deterministic checks (length bounds, regex/entropy DLP, strict JSON schemas) with probabilistic classifiers in a **fail-closed** orchestrator:

```python
from dataclasses import dataclass
import re
import time

SECRET_DLP_PATTERN = re.compile(r"\b(?:sk-[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16})\b")

@dataclass(frozen=True)
class GuardrailVerdict:
    allowed: bool
    reason: str
    latency_ms: float

async def evaluate_pipeline(user_prompt: str, classifier, primary_llm, judge_llm) -> tuple[str, GuardrailVerdict]:
    start = time.perf_counter()

    # Stage 1: Fast input classifier (probabilistic, blocks overt injection)
    inj_score = await classifier.score_injection(user_prompt)
    if inj_score >= 0.85:
        elapsed = (time.perf_counter() - start) * 1000
        return "Request blocked by input safety policy.", GuardrailVerdict(False, "input_classifier", elapsed)

    # Stage 2: Generate draft without exposing privileged credentials in context
    draft = await primary_llm.generate(user_prompt)

    # Stage 3: Deterministic DLP scan before paying for a secondary LLM judge
    if SECRET_DLP_PATTERN.search(draft):
        elapsed = (time.perf_counter() - start) * 1000
        return "Response withheld by DLP policy.", GuardrailVerdict(False, "deterministic_dlp", elapsed)

    # Stage 4: Context-isolated output judge evaluates draft independently
    judge_safe = await judge_llm.verify_output(draft)
    elapsed = (time.perf_counter() - start) * 1000
    if not judge_safe:
        return "Response withheld by output review.", GuardrailVerdict(False, "output_judge", elapsed)

    return draft, GuardrailVerdict(True, "passed", elapsed)
```

Notice two intentional design choices: the deterministic DLP scan runs *before* the expensive judge call to short-circuit leaked key formats in microseconds, and the judge inspects `draft` **without** `user_prompt` so user-controlled framing cannot persuade the judge.

---

## 4. Deterministic Policy Enforcement for Tool Calls

When an LLM can invoke APIs or database tools, classifiers alone are never sufficient—combine them with **taint-aware policy rules** (such as Open Policy Agent / Rego) so untrusted external content (retrieved RAG chunks, emails, web pages) can never authorize state-changing actions:

```rego
package ai.gateway.authz

default allow_tool = false

# Permit sensitive mutations only when session RBAC allows it
# AND the prompt context was not tainted by untrusted third-party RAG text
allow_tool if {
    input.tool_name in {"read_ticket", "summarize_doc"}
    "support:read" in input.principal.roles
}

allow_tool if {
    input.tool_name == "rotate_api_key"
    "admin:security" in input.principal.roles
    not input.context_tainted_by_untrusted_rag
    input.human_confirmation_token_valid
}
```

And emit structured telemetry for every guardrail decision so your SOC can correlate repeated probing against a session or API key:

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

---

## 5. Production Guardrail Checklist

- **Layer deterministic gates around probabilistic models:** Use schema validation, RBAC, taint tracking, and DLP scanners as hard stops; treat classifiers and LLM judges strictly as defense-in-depth risk-reduction layers rather than sole authorization gates.
- **Isolate the output judge:** Never pass raw untrusted user prompts into the output judge unless strictly required by the rubric—evaluate the candidate draft response cleanly against concise policy criteria.
- **Keep sensitive data out of model context:** Even with dual-LLM judges, retrieve only records authorized for the active user session and inject opaque capability handles rather than raw credentials or tokens.
- **Budget latency and alert on probes:** Track `p95` guardrail overhead across each stage and trigger SIEM alerts when a single session or API key accumulates repeated `input_classifier` or `output_judge` denials.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/suihi.gif)
