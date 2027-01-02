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
readingTime: 6
---

Watch a fresh CI build run `pip install` with `--extra-index-url` and you will see something alarming: even when your private package `acme-telemetry` sits at `1.4.2` in an internal Artifactory repo, `pip` still queries `pypi.org`, sees an attacker's newly uploaded `acme-telemetry==99.0.0`, and executes its `setup.py` before a single test starts. Supply-chain compromises rarely need a zero-day when package managers treat public and private namespaces as a single merged version pool.

Eliminating **dependency confusion** and **typosquatting** across **npm, PyPI, and Go** comes down to controlling resolver boundaries, pinning cryptographic digests, and verifying build provenance.

![Suisei Intro](/assets/images/picoctf/suisei-2.gif)

---

## How Resolvers Merge Public and Private Indexes

Dependency confusion triggers whenever a package manager is configured with **two** upstreams—an internal registry and a public registry—and resolves an unscoped or unreserved package name by picking the **highest semantic version** across both. If `acme-auth-utils` only exists internally and nobody claimed the name on `npmjs.org` or `pypi.org`, any external user can publish version `99.0.0` with a malicious `postinstall` hook or `cmdclass` installer.

```text
  VULNERABLE (merged resolution):
  pip / npm ──┬──▶ Private Registry (acme-utils 1.4.2) ──┐
              └──▶ Public Registry  (acme-utils 99.0.0) ─┴─▶ Highest semver wins (RCE!)

  HARDENED (namespace-isolated proxy):
  pip / npm ──▶ Internal Proxy ──[prefix match: acme-*]──▶ Private Repo ONLY (no public fallback)
                               └──[public pkg]───────────▶ Cached PyPI/npm + SHA check
```

**Typosquatting** and **slopsquatting** (registering package names frequently hallucinated by LLMs, such as `reqeusts` or `python3-dateutil`) skip namespace confusion altogether and target human or agent copy-paste mistakes. Once installed, payload hooks typically read `.env` files, `~/.ssh`, and CI environment variables (`AWS_SECRET_ACCESS_KEY`, `GITHUB_TOKEN`, `NPM_TOKEN`) during the install phase itself.

---

## Where npm, PyPI, and Go Diverge

| Ecosystem | Classic Footgun | Structural Defense |
|---|---|---|
| **npm / Yarn / pnpm** | Unscoped internal names without scope routing; `preinstall`/`postinstall` scripts running automatically. | Map `@acme:` scopes in `.npmrc`, claim `@acme` on npmjs, run `npm ci --ignore-scripts`. |
| **PyPI / pip / uv** | Mixing `--extra-index-url` with `pypi.org`; `pip` merges both indexes and prefers the highest PEP 440 version. | Route through a single caching proxy via `--index-url`, enforce `--require-hashes --no-deps`. |
| **Go Modules** | Bypassing `GOPROXY` or leaking internal module names to `proxy.golang.org` / `sum.golang.org`. | Set `GOPRIVATE` for internal prefixes, enforce `-mod=readonly`, verify `go.sum` hashes. |

### Subtle Edge Cases Teams Miss
- **Stale `resolved` URLs in `package-lock.json`:** Even with a locked `@acme` scope in `.npmrc`, `npm install` writes explicit tarball `resolved` URLs into `package-lock.json`. If a developer regenerates the lockfile on a misconfigured laptop, CI will happily fetch from the committed `resolved` URL unless audited.
- **Native addons under `--ignore-scripts`:** Disabling lifecycle scripts stops `postinstall` malware cold, but legitimate packages like `esbuild`, `sharp`, or `sqlite3` may fail if they rely on install hooks to unpack platform binaries. Pre-bake those packages in a custom base image or allow-list explicit rebuilds (`npm rebuild esbuild`) after checksum validation.
- **PyPI wheels vs. sdists (`--only-binary`):** An attacker uploading a source distribution (`.tar.gz`) can run arbitrary Python in `setup.py` during wheel building, whereas wheels (`.whl`) contain static metadata until imported. Pairing `--require-hashes` with `--only-binary :all:` (where supported) eliminates arbitrary build-time execution.
- **`uv` and `npm` lockfile overrides:** Tools like `uv` resolve dependencies dramatically faster than `pip`, and `uv.lock` records wheel hashes plus exact index URLs per package—making it harder to silently drift between registries unless someone manually adds an `allow-insecure-host` or unpinned override. Similarly, never pass `--legacy-peer-deps` alongside unscoped internal packages without verifying the resulting lockfile diff.

---

## Hardened Per-Ecosystem Configurations

### 1. npm: Scoped Registry Routing & Safe CI Installs

Bind all internal libraries to an organization scope (`@acme`), commit `.npmrc` without raw secrets, and keep `package-lock.json` SHA-512 integrity enforcement strict:

```bash
# 1. Commit .npmrc at repository root (token injected via CI environment only):
cat <<'EOF' > .npmrc
@acme:registry=https://artifacts.acme.internal/repository/npm-private/
//artifacts.acme.internal/repository/npm-private/:_authToken=${NPM_INTERNAL_TOKEN}
save-exact=true
audit-level=high
EOF

# 2. Deterministic CI install: aborts on lockfile drift and blocks lifecycle hooks
npm ci --ignore-scripts
npm audit signatures
```

### 2. PyPI: Single Proxy `--index-url` & Hash Pinning

Never pass `--extra-index-url` for private packages. Point `pip` to **one** virtual repository (`--index-url`) configured on your artifact server to block upstream fallback for internal package names, then enforce SHA-256 hashes on every transitive dependency:

```ini
# /etc/pip.conf or project pip.conf
[global]
index-url = https://artifacts.acme.internal/repository/pypi-group/simple
```

```bash
# Compile a fully pinned lockfile with SHA-256 hashes for every wheel/sdist
pip-compile --generate-hashes --output-file requirements.txt requirements.in

# Enforce strict hash verification; pip rejects any missing or mismatched digest
pip install --require-hashes --no-deps -r requirements.txt
```

### 3. Go: Locking `GOPRIVATE` and Verifying `go.sum`

Go embeds a transparent checksum database (`sum.golang.org`) backed by an append-only Merkle tree, stopping silent upstream tag tampering. Set `GOPRIVATE` (which automatically populates `GONOPROXY` and `GONOSUMDB`) using comma-separated glob patterns matching your internal Git hosts so Go never leaks private module paths externally:

```bash
export GOPRIVATE="git.acme.internal/*,github.com/acme-private/*"

# Verify cached zips/mods match go.sum and forbid go.mod edits during CI builds
go mod verify
go build -mod=readonly ./...
```

---

## Auditing Lockfiles, Provenance, and CI Gates

Lockfiles prevent silent version swaps, while **Sigstore / SLSA provenance attestations** verify that a public tarball was compiled by its stated GitHub/GitLab workflow rather than an attacker who phished a maintainer's laptop.

Wait—remember that `go mod verify` validates cached modules against `go.sum`, while `govulncheck ./...` traces reachable vulnerable symbols in your compiled call graph. Keep both in CI alongside your npm and Python gates so dependency confusion checks and vulnerability scanning share one enforcement boundary.

Before running a build in CI, you can inspect `package-lock.json` directly for unexpected registry origins or hidden install scripts:

```bash
# Flag any dependency in package-lock.json pointing outside approved registries or carrying install scripts
jq -r '.packages | to_entries[] | select(.value.hasInstallScript == true or (.value.resolved? and (.value.resolved | test("https://(registry\\.npmjs\\.org|artifacts\\.acme\\.internal)/") | not))) | "\(.key) -> \(.value.resolved // "local") (script=\(.value.hasInstallScript // false))"' package-lock.json
```

Pair that check with SHA-pinned GitHub Actions (avoiding mutable `@v4` tags) and automated signature validation:

```yaml
# .github/workflows/supply-chain-gate.yml
name: Supply Chain Verification
on: [pull_request]
jobs:
  verify-deps:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@b4ffde65f46336ab88eb53be808477a3936bae11 # v4.1.1 pinned by full SHA
      - name: Verify npm lockfile & registry provenance signatures
        run: |
          npm ci --ignore-scripts
          npm audit signatures
      - name: Check Python dependencies against OSV & enforce hashes
        run: |
          pipx run pip-audit -r requirements.txt --require-hashes --strict
```

---

## Production Hardening & Registry Telemetry

- **Reserve public namespaces defensively:** Register your `@scope` on npm and claim placeholder packages on PyPI for internal names that cannot be renamed immediately.
- **Enforce proxy isolation server-side:** Configure Artifactory, Nexus, or Artifact Registry routing rules so `acme-*` and `@acme/*` short-circuit locally and **never** fall through to public upstreams if a version isn't found.
- **Gate merges on lockfile invariants:** Require `npm ci --ignore-scripts`, `pip install --require-hashes --no-deps`, and `go build -mod=readonly` in CI, and block PRs that add dependencies less than 30 days old without security review.
- **Monitor runner egress & process trees:** Alert on outbound DNS/HTTPS connections or unexpected shell/curl invocations spawned by `node`, `npm`, or `python` during dependency installation inside ephemeral CI runners.

---

## Thanks for reading!

Until next time — **Otsumachi!! 💙☄️✨**

![Suihi](/assets/wink.gif)
