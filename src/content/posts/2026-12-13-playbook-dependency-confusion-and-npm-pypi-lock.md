---
title: "Preventing Dependency Confusion & Typosquatting Across npm, PyPI & Go"
description: "Using scoped private registries, lockfile hashes, and automated provenance checks — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2026-11-03"
slug: "playbook-dependency-confusion-and-npm-pypi-lock"
category: "Playbooks"
difficulty: "Beginner"
tags: ["playbook", "cicd-security", "sigstore", "web"]
featured: false
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ Supply-chain compromises rarely start with a zero-day exploit; far more often, a CI runner or developer laptop silently pulls an attacker-controlled package from a public registry instead of an internal artifact store. In this playbook, we walk through how **dependency confusion** and **typosquatting** work across **npm, PyPI, and Go**, and how to eliminate both structurally.

![Suisei Intro](/assets/images/advice/linux.gif)

---

## Architecture & Threat Model: Why Package Managers Pick the Wrong Registry

Dependency confusion happens when a build system resolves an internal package name (such as `acme-auth-utils` or `@acme/telemetry`) against **both** a private registry and a public registry like `registry.npmjs.org` or `pypi.org`. If the package manager checks multiple sources and picks the **highest semantic version**—or if an unscoped internal name was never reserved publicly—anyone on the internet can publish `acme-auth-utils@99.0.0` with a malicious `postinstall` hook or `setup.py` script.

**Typosquatting** exploits human error and LLM hallucinations (`reqeusts`, `lodahs`, `python3-dateutil` vs `python-dateutil`). Once installed, malicious packages exfiltrate `.env` files, cloud credentials (`AWS_SECRET_ACCESS_KEY`, `GITHUB_TOKEN`), and SSH keys during build time before any unit test even runs.

---

## Ecosystem Failure Modes: npm, PyPI & Go

| Ecosystem | Classic Footgun | Structural Defense |
|---|---|---|
| **npm / Yarn / pnpm** | Unscoped private package names (`internal-logger`) without registry-scoped routing; executing lifecycle scripts by default. | Use `@org/` scopes mapped in `.npmrc`, reserve public scope on npmjs, run `npm ci --ignore-scripts`. |
| **PyPI / pip / uv** | Passing `--extra-index-url` alongside `pypi.org`; `pip` merges both indexes and prefers the highest version number regardless of origin. | Never mix `--extra-index-url` for private packages; route through a single caching proxy using `--index-url`, plus `--require-hashes`. |
| **Go Modules** | Direct VCS fetches bypassing `GOPROXY` or accidentally hitting typosquatted GitHub paths without `go.sum` enforcement. | Configure `GOPRIVATE` for internal repos, enforce `-mod=readonly`, and verify `go.sum` against `sum.golang.org`. |

---

## Concrete Reference Implementation

### 1. npm: Scoped Registry Routing & Safe CI Installs

Always bind internal packages to a registered organization scope (`@acme`) and pin every dependency SHA-512 integrity hash via `package-lock.json`. In CI, disable lifecycle scripts by default unless explicitly allow-listed.

```bash
# 1. Commit .npmrc at repository root with scoped registry routing (never hardcode tokens):
cat <<'EOF' > .npmrc
@acme:registry=https://artifacts.acme.internal/repository/npm-private/
//artifacts.acme.internal/repository/npm-private/:_authToken=${NPM_INTERNAL_TOKEN}
save-exact=true
audit-level=high
EOF

# 2. Deterministic CI install: fails if package-lock.json is out of sync, skips pre/postinstall hooks
npm ci --ignore-scripts
npm audit signatures
```

### 2. PyPI: Avoiding the `--extra-index-url` Trap with Hash Pinning

Passing `--extra-index-url` tells `pip` to query **both** `pypi.org` and your private index simultaneously—a textbook dependency confusion bug. Instead, point `pip` to a **single** private proxy (`--index-url`) that prioritizes internal namespaces upstream, and enforce SHA-256 verification on every wheel and sdist.

```ini
# /etc/pip.conf or project pip.conf
[global]
index-url = https://artifacts.acme.internal/repository/pypi-group/simple
no-cache-dir = false
```

```bash
# Generate lockfile with cryptographic hashes for every transitive dependency
pip-compile --generate-hashes --output-file requirements.txt requirements.in

# Enforce strict hash checking; pip refuses any unhashed or altered artifact
pip install --require-hashes --no-deps -r requirements.txt
```

### 3. Go: Locking `GOPRIVATE` and Verifying `go.sum`

Go modules verify cryptographic hashes via `go.sum` and the public checksum database (`sum.golang.org`). For private internal modules, set `GOPRIVATE` so Go does not leak internal module paths to the public proxy or checksum DB, while still enforcing immutable lockfiles in CI.

```bash
# Tell Go which module prefixes are private (sets GONOPROXY and GONOSUMDB automatically)
export GOPRIVATE="git.acme.internal/*,github.com/acme-private/*"

# Verify local module cache matches go.sum and fail on uncommitted go.mod/go.sum drift
go mod verify
go build -mod=readonly ./...
```

---

## Verification, Lockfiles & Sigstore Provenance

Lockfiles stop silent version swaps, while **provenance attestations** (SLSA / Sigstore) prove a public package was built by its stated source repository rather than a compromised maintainer laptop.

```yaml
# .github/workflows/supply-chain-gate.yml
name: Supply Chain Verification
on: [pull_request]
jobs:
  verify-deps:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@b4ffde65f46336ab88eb53be808477a3936bae11 # v4.1.1 pinned by SHA
      - name: Verify npm lockfile & registry provenance signatures
        run: |
          npm ci --ignore-scripts
          npm audit signatures
      - name: Check Python dependencies against OSV & enforce hashes
        run: |
          pipx run pip-audit -r requirements.txt --require-hashes --strict
```

Notice two subtle details above: GitHub Actions themselves are pinned by **full 40-character commit SHA** (preventing tag-hijacking attacks on third-party actions), and `npm audit signatures` cryptographically validates registry/Sigstore provenance attestations stored in `package-lock.json`.

---

## Production Hardening Checklist

- **Claim your public namespace:** Register your organization's `@scope` on npm and placeholder names on PyPI even if you never publish publicly.
- **Single-upstream proxy rule:** Configure Artifactory, Nexus, or Cloud Artifact Registry so private package names short-circuit locally and never fall back to public indexes.
- **Enforce lockfile-only CI builds:** Require `npm ci --ignore-scripts`, `pip install --require-hashes`, and `go build -mod=readonly` on every merge gate.
- **Audit new dependencies before merge:** Flag packages less than 30 days old, sudden maintainer transfers, or `postinstall` / `cmdclass` install hooks during PR review.

---

## Thanks for reading!

Until next time — **Otsumachi!! 💙☄️✨**

![Suihi](/assets/images/advice/suihi.gif)
