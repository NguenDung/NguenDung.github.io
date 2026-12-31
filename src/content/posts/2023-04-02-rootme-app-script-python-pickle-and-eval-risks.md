---
title: "Root-Me — App-Script: Python input/eval & Safe Literal Parsing"
description: "Replacing eval/pickle with ast.literal_eval and JSON in privileged scripts — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2023-04-10"
slug: "rootme-app-script-python-pickle-and-eval-risks"
category: "Linux"
series: "rootme"
seriesOrder: 11
difficulty: "Beginner"
tags: ["rootme", "linux", "serialization", "automation"]
officialUrl: "https://www.root-me.org/"
featured: false
comments: true
readingTime: 4
---

Konbanwa, Hoshiyomis — **SuiiKawaii** here! ☄️✨ Today we are looking at **Root-Me — App-Script: Python input/eval & Safe Literal Parsing**. In Linux privilege-escalation and automation challenges, a seemingly tiny helper script running under `sudo` or a privileged wrapper often becomes the weakest link simply because it evaluates user input as Python code or deserializes untrusted bytes with `pickle`.

![Suisei Intro](/assets/images/advice/linux.gif)

---

## Why Dynamic Evaluation Breaks Privilege Boundaries

In Root-Me App-Script tasks, a privileged wrapper invokes a Python script that parses configuration snippets, math expressions, or structured records from standard input or a local file. Two historical Python traps turn data parsing into arbitrary code execution:

1. **Legacy Python 2 `input()` and `eval()`:** In Python 2, `input()` was equivalent to `eval(raw_input())`, meaning any string typed on `stdin` executed inside the interpreter's scope. Even in Python 3, explicit calls to `eval(expr, {"__builtins__": {}})` are notoriously fragile because callers can walk Python's object hierarchy (`().__class__.__base__.__subclasses__()`) to reach privileged modules.
2. **`pickle.loads()` on untrusted streams:** Python's `pickle` protocol is a stack-based virtual machine, not a passive data format. Its `GLOBAL` and `REDUCE` opcodes instruct the unpickler to import arbitrary callables and invoke them during deserialization—before your application even inspects the returned object.

---

## Inspecting Pickle Opcodes Without Executing Them

You can inspect what a serialized `pickle` blob would instantiate *without* running `pickle.loads()` by disassembling its bytecode stream with the built-in `pickletools` module:

```python
import io
import pickle
import pickletools

sample_payload = pickle.dumps({"service": "worker", "retries": 3})

buf = io.BytesIO()
pickletools.dis(sample_payload, out=buf)
print(buf.getvalue().decode("utf-8"))
```

```text
    0: \x80 PROTO      4
    2: \x95 FRAME      31
   11: }    EMPTY_DICT
   12: \x94 MEMOIZE    (as 0)
   13: (    MARK
   14: \x8c     SHORT_BINUNICODE 'service'
   23: \x94     MEMOIZE    (as 1)
   24: \x8c     SHORT_BINUNICODE 'worker'
   32: \x94     MEMOIZE    (as 2)
   33: \x8c     SHORT_BINUNICODE 'retries'
   42: \x94     MEMOIZE    (as 3)
   43: K        BININT1    3
   45: u        SETITEMS   (MARK at 13)
   46: .    STOP
```

Safe data-only blobs contain primitives (`EMPTY_DICT`, `SHORT_BINUNICODE`, `BININT1`), whereas unexpected `GLOBAL`, `STACK_GLOBAL`, or `REDUCE` opcodes signal executable constructor calls embedded in the stream.

---

## Replacing `eval()` and `pickle` with Safe Parsers

If a Python CLI needs to parse Python-style literals (numbers, strings, tuples, lists, dicts, booleans) from untrusted input, `ast.literal_eval()` parses the syntax tree and rejects function calls, attribute lookups, and imports at AST inspection time. Even better, standardize inter-process data exchange on `json.loads()` with explicit type and range checks:

```python
import ast
import json
from typing import Any

def parse_safe_literal(raw: str) -> Any:
    """Accept only basic Python literal structures; reject calls & attributes."""
    value = ast.literal_eval(raw.strip())
    if not isinstance(value, (dict, list, tuple, str, int, float, bool)):
        raise ValueError("Unsupported literal type")
    return value

def parse_job_config(raw_json: str) -> dict[str, Any]:
    data = json.loads(raw_json)
    if not isinstance(data, dict):
        raise ValueError("Config root must be a JSON object")

    retries = data.get("retries", 1)
    if not isinstance(retries, int) or not (0 <= retries <= 10):
        raise ValueError("retries must be an integer between 0 and 10")

    return {"service": str(data["service"]), "retries": retries}
```

When an input genuinely requires arithmetic evaluation (for example, a restricted expression evaluator), parse with `ast.parse(expr, mode="eval")` and recursively evaluate only whitelisted `ast.BinOp` (`ast.Add`, `ast.Sub`, `ast.Mult`) and `ast.Constant` numeric nodes.

---

## Linux Wrapper & Environment Hardening

Even when the Python parser itself is fixed, Linux App-Script environments often fail due to unsafe invocation boundaries (`PYTHONPATH` hijacking, writable directories, or inherited environment variables). Audit privileged Python entrypoints with:

```bash
# 1. Inspect sudo rules and SUID wrappers in an audit environment
sudo -l
find /usr/local/bin /opt -perm -4000 -type f 2>/dev/null

# 2. Invoke privileged Python scripts in isolated mode (-I implies -E and -s):
# ignores PYTHONPATH, PYTHONUSERBASE, user site-packages, and current directory
/usr/bin/python3 -I /opt/admin/parse_config.py --input /etc/app/job.json
```

Running with `python3 -I` (or setting `env_reset` and `secure_path` in `/etc/sudoers`) closes module-shadowing paths where an unprivileged user drops a rogue `json.py` or `os.py` in the current working directory.

---

## Defensive Checklist

- **Ban `eval()`, `exec()`, and `pickle` on untrusted data:** Use `json.loads()` for structured payloads and `ast.literal_eval()` only when Python literal syntax is strictly required.
- **Validate schemas after parsing:** Check exact types (`isinstance`), string lengths, and numeric bounds before passing parsed values to file or OS APIs.
- **Isolate privileged Python executions:** Use `#!/usr/bin/python3 -I` in shebangs or explicit `-I` flags in `sudoers` wrappers so `PYTHONPATH` and `.` cannot shadow standard-library imports.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
