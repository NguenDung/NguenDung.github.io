---
title: "pwnable.kr — shellshock: Environment Variable Parsing & Patch History"
description: "How CVE-2014-6271 arose in Bash function exports and how modern shells isolate them — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2023-06-24"
slug: "pwnable-shellshock-bash-env-parsing-lesson"
category: "Linux"
series: "pwnable"
seriesOrder: 4
difficulty: "Beginner"
tags: ["pwnable", "linux", "bash-cli", "mitigations"]
officialUrl: "https://pwnable.kr/"
featured: false
comments: true
readingTime: 4
---

Konmachi! **SuiiKawaii** here — today we are diving into **pwnable.kr — shellshock**, a challenge built around one of the most infamous parsing bugs in Linux history: **CVE-2014-6271**. Beyond solving a single CTF binary, understanding Shellshock teaches an unforgettable lesson about why mixing data and executable code inside environment variables breaks privilege boundaries.

![Suisei Intro](/assets/images/picoctf/suisei-2.gif)

---

## Challenge Context: The `shellshock` Setuid Wrapper

In the `pwnable.kr` setup, a small `setuid`-privileged wrapper invokes an unpatched legacy copy of `/bin/bash` (or a bundled vulnerable `bash` binary) via `system("/home/shellshock/bash -c 'echo shock_me'")`. At first glance, the command string passed to `-c` is completely hardcoded—there is no user-controlled command-line argument or shell interpolation inside the C source.

So where does untrusted input enter the picture? **Through `envp`.** Whenever a parent process spawns Bash, Bash iterates over every string in `environ` at startup to populate its internal shell variables.

---

## Root Cause: How Bash Imported Exported Functions

To support `export -f myfunc` across subshells, GNU Bash (versions 1.14 through 4.3 prior to September 2014) encoded exported functions as ordinary environment variables whose values began with the magic 4-character prefix `() {`:

```c
/* Simplified flow inside GNU Bash variables.c (pre-patch initialize_shell_variables) */
if (privmode == 0 && read_but_dont_execute == 0 && STREQN("() {", string, 4)) {
    /* Concatenated "name () { body }" and passed it straight to the parser! */
    temp_string = xmalloc(3 + string_length + strlen(name));
    sprintf(temp_string, "%s %s", name, string);
    parse_and_execute(temp_string, name, SEVAL_NONINT | SEVAL_NOHIST);
}
```

The fatal flaw was in `parse_and_execute()`: Bash did **not** stop parsing after the closing brace `}` of the function definition. If an environment variable held `() { :;}; <trailing_command>`, Bash parsed the function definition, saw the semicolon `;`, and immediately executed `<trailing_command>` during shell startup—long before running the intended `-c` script.

### Why That Hit CGI, DHCP, and SSH So Hard

In 2014, thousands of services blindly copied untrusted network strings into child environment variables before invoking `/bin/sh` (which on many distributions symlinked to `/bin/bash`):

- **Apache `mod_cgi`:** Mapped HTTP request headers (`User-Agent`, `Referer`, `Cookie`) directly into `HTTP_USER_AGENT`, `HTTP_REFERER`, etc.
- **OpenSSH `ForceCommand`:** Populated `SSH_ORIGINAL_COMMAND` from the client's requested command before launching the user's login shell.
- **DHCP clients (`dhclient`):** Passed server-supplied options into hook scripts via environment variables.

---

## Lab Inspection & Patch Evolution Verification

You can safely observe the difference between pre-patch and post-patch Bash behavior by checking how modern Bash serializes exported functions compared to historical versions. On any modern Linux system, run a read-only check with `env`:

```bash
# Modern Bash prefixes exported functions with BASH_FUNC_ and suffixes %%
bash -c 'demo() { echo "hello"; }; export -f demo; env | grep -A1 BASH_FUNC'
```

Expected output on a patched modern Bash (`4.3.30+` / `5.x`):

```text
BASH_FUNC_demo%%=() {  echo "hello"
}
```

Why did the patch go through multiple iterations (CVE-2014-6271, CVE-2014-7169, CVE-2014-6277, CVE-2014-6278, CVE-2014-7186, CVE-2014-7187)?

1. **First attempt (CVE-2014-6271 -> CVE-2014-7169):** Patching `parse_and_execute()` to reject trailing commands still left parser edge cases (like file redirections after function bodies) in `y.tab.c`.
2. **Structural fix (`BASH_FUNC_<name>%%`):** Florian Weimer proposed namespacing exported functions behind `BASH_FUNC_` + `%%`. Because HTTP CGI headers use `HTTP_*` and normal identifiers cannot contain `%`, untrusted external inputs can no longer masquerade as Bash function imports—even if a parser bug remained inside the function parser itself.
3. **Hardening `privmode`:** Ensure privileged invocations (`euid != uid`) ignore function imports completely unless explicitly requested.

You can verify that your local Bash rejects legacy `() {` imports cleanly in a non-destructive test:

```bash
# Safe regression check: patched Bash treats this as a plain string variable, not code
env -i TESTVAR='() { :;}; echo VULNERABLE' bash -c 'echo "Safe check complete"'
```

On any patched system, `VULNERABLE` is never printed and only `Safe check complete` appears.

---

## Defensive Engineering Takeaways

- **Separate code namespaces from data namespaces:** The structural fix for Shellshock wasn't another parser regex—it was moving function exports into a dedicated `BASH_FUNC_*%%` namespace unreachable from `HTTP_*` CGI variables.
- **Avoid `/bin/sh` -> `bash` for non-interactive scripts:** Use minimal POSIX shells such as `dash` for `/bin/sh` and `system()` calls; `dash` never implemented Bash's `() {` function-export feature in the first place.
- **Pass sanitized environments to subprocesses:** Whenever spawning child commands from C, Go, or Python services, build an explicit minimal `env` allowlist (e.g., `PATH`, `LANG`) instead of forwarding the full parent `environ`.
- **Replace shell wrappers with `execve` argument arrays:** Calling `execve("/usr/bin/tool", argv, envp)` directly eliminates shell startup parsing entirely.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/suihi.gif)
