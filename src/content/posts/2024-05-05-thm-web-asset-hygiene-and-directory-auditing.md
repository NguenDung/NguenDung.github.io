---
title: "TryHackMe — Web Asset Hygiene: Auditing Exposed Routes, Backups & Configs"
description: "Identifying forgotten admin panels, staging routes, robots.txt disclosures, and backup files during defensive attack-surface reviews."
pubDate: "2024-06-29"
slug: "thm-web-asset-hygiene-and-directory-auditing"
category: "Web"
series: "tryhackme"
seriesOrder: 10
difficulty: "Beginner"
tags: ["tryhackme", "web", "recon", "http", "nmap"]
featured: false
comments: true
readingTime: 5
---

Running `curl -i https://staging.example.internal/.env` against a modern single-page app and getting `200 OK` back can trigger a brief panic—until you read the body and realize Nginx's `try_files` fallback just served `index.html` for a nonexistent path. That "soft 404" behavior hides the inverse problem just as well: naive status-code checks drown in noise while a real `/backup-2024.sql` or `/.git/HEAD` five routes over quietly returns `200 OK` with actual sensitive content.

![Suisei Intro](/assets/images/formulaone/suipad.gif)

## Soft 404s, `robots.txt`, and Forgotten Routes

Treating frontend navigation or `robots.txt` as an access control boundary is a classic deployment mistake. Removing a link from the React sidebar or writing `Disallow: /admin-legacy` in `robots.txt` tells search engines not to index the page—while giving automated scanners a literal checklist of hidden paths to probe directly against the origin server. In TryHackMe's web recon labs, `robots.txt`, HTML comments inside static templates, and JavaScript bundle sourcemaps (`app.js.map`) routinely disclose staging API hosts, internal route prefixes, and forgotten endpoints before a brute-force wordlist even starts.

Four asset classes account for the vast majority of accidental web exposures:

- **VCS & Environment Artifacts:** `/.git/HEAD`, `/.git/index`, `/.svn/entries`, `/.env`, `/.env.production`, `.DS_Store`
- **Backup & Editor Remnants:** `index.php.bak`, `config.yml~`, `.config.php.swp`, `site-backup.tar.gz`, `dump.sql`
- **Operational Telemetry:** `/metrics`, `/server-status`, `/actuator/env`, `/actuator/heapdump`, `/phpinfo.php`
- **Unauthenticated Admin, Sourcemap & Debug Routes:** `/admin`, `/staging`, `/swagger-ui/`, `/graphql`, `/assets/main.js.map`

## Anatomy of `.git` Exposure and Content-Aware Auditing

When a deploy script syncs an entire repository directory into `/var/www` instead of a clean build folder, HTTP clients can read `/.git/` directly. Even with directory listing disabled, `.git` internals follow deterministic paths: `/.git/HEAD` points to the active branch (`ref: refs/heads/main`), `/.git/logs/HEAD` reveals recent commit SHAs and developer email addresses, `/.git/index` lists every tracked file path in binary format, and `/.git/objects/<2-hex>/<38-hex>` stores zlib-compressed blobs. An attacker does not need `autoindex on`—by parsing the `index` and walking commit and tree objects sequentially, automated tools reconstruct the entire source repository, including API keys or database passwords that were committed once and "deleted" in a later commit.

```http
GET /.git/HEAD HTTP/1.1
Host: staging.example.internal

HTTP/1.1 200 OK
Content-Type: application/octet-stream
Content-Length: 21

ref: refs/heads/main
```

Because SPAs often return `200 OK` (`text/html`) for missing paths, staging audits must inspect response sizes, word counts, and `Content-Type` rather than status codes alone. Also watch for HTTP method discrepancies: misconfigured WAFs or custom auth middleware occasionally enforce checks on `GET` while forwarding `HEAD` or `OPTIONS` unchecked, or return `200` on `GET` via the SPA fallback while `HEAD` exposes the missing file's real `Content-Length` or `404` status.

```bash
# 1. Quick path check for dotfiles, backups, and telemetry (inspect status, size, and MIME type)
HOST="https://staging.example.internal"
for path in /.git/HEAD /.env /robots.txt /server-status /metrics /backup.zip /wp-config.php.bak; do
  resp=$(curl -sS -o /tmp/probe_body -w "%{http_code}:%{size_download}:%{content_type}" "$HOST$path")
  printf "%-20s -> %s\n" "$path" "$resp"
done

# 2. Content-aware directory audit with ffuf (filtering out SPA soft-404 size 1482)
ffuf -u "$HOST/FUZZ" \
  -w /usr/share/seclists/Discovery/Web-Content/raft-small-files.txt \
  -mc 200,206,301,302,401,403 \
  -fs 1482 \
  -t 20
```

If an origin ever serves `autoindex on`, even empty-looking directories leak exact backup timestamps and filenames (`backup-2024-06-15.sql.gz`) that turn blind wordlist guessing into targeted downloads. macOS `.DS_Store` files pushed from a developer laptop have a similar effect even when directory listing is turned off: parsing a single exposed `.DS_Store` binary file reveals every sibling filename and subdirectory inside that folder.

Likewise, pay attention to framework-specific operational routes during staging sweeps. Spring Boot Actuator endpoints like `/actuator/env` or `/actuator/heapdump` can leak live environment variables and in-memory session tokens, while unauthenticated `/metrics` endpoints often disclose internal service hostnames, database pool counts, and version strings useful for targeted exploits.

## Nginx Location Precedence and the `alias` Traversal Trap

Hardening belongs at the reverse-proxy layer, yet subtle Nginx `location` evaluation rules regularly defeat copy-pasted deny blocks. Nginx does **not** pick the "most specific" regex—it follows a strict phase order:

```text
Incoming URI
   │
   ├── 1. Exact match: `location = /path`             ──▶ Immediate match (stops)
   ├── 2. Preferential prefix: `location ^~ /assets/` ──▶ Stops! Skips ALL regex rules!
   ├── 3. Regex match (`~` / `~*`) in CONFIG ORDER    ──▶ First matching regex wins!
   └── 4. Longest standard prefix (`location /`)
```

Watch what breaks because of step 2 and step 3: if an engineer puts `location ^~ /static/` to speed up static caching, Nginx **skips** `location ~ /\.` for anything under `/static/`—so `/static/.env` gets served if it sits in that folder! Likewise, if a broad regex appears earlier in the file, it shadows deny rules placed below it. Another classic trap is omitting a trailing slash on `alias` prefixes (`location /static { alias /var/www/static/; }`), which allows `/static../.env` to traverse one level above `/var/www/static/` into `/var/www/.env`.

Here is a clean Nginx baseline that avoids those traps while returning `404` rather than `403` on blocked dotfiles and backup extensions. Returning `403 Forbidden` acts as an existence oracle for directory scanners—confirming that `/backup.sql` or `/.env` actually exists on disk—whereas `404 Not Found` collapses denied files into the same response as nonexistent paths:

```nginx
server {
    listen 443 ssl http2;
    server_name app.example.com;
    root /var/www/app/public;

    autoindex off;

    # Block dotfiles (e.g. .git, .env, .htaccess) except ACME challenges
    location ~ /\.(?!well-known/) {
        deny all;
        return 404;
    }

    # Block backup, database dump, lock, and editor swap extensions
    location ~* \.(bak|old|orig|save|swp|sql|tar\.gz|zip|log)$ {
        deny all;
        return 404;
    }

    # Restrict operational endpoints to internal monitoring CIDR or VPN
    location ~ ^/(metrics|server-status|admin) {
        allow 10.20.0.0/16;
        deny all;
        proxy_pass http://app_backend;
    }

    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

## Shifting Hygiene Left: CI Gates & Staging Checks

Proxy rules are a safety net, not an excuse to package secrets or backups into build images. In containerized deployments, the single most common root cause of `.git` and `.env` exposure is a bare `COPY . .` inside a `Dockerfile` paired with a missing `.dockerignore` file: even if the application binary only reads `dist/`, the image filesystem still carries `.git/` and local `.env` secrets onto production nodes or into static-serving layers. Mount only `public/` or `dist/` into the runtime container—never the repository root—disable production source-map emission (`sourcemap: false`) unless hosted in a private symbol server, and enforce a lightweight artifact check in CI before deployment:

```yaml
# .github/workflows/asset-hygiene.yml
name: Webroot Artifact Hygiene Check
on: [pull_request]

jobs:
  check-dist:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Build static bundle
        run: npm ci && npm run build
      - name: Fail if secrets, VCS, or backup artifacts exist in dist/
        run: |
          BAD_FILES=$(find dist -maxdepth 4 \( \
            -name ".env*" -o -name ".git*" -o -name "*.bak" -o -name "*.sql" -o -name "*.swp" \
          \))
          if [ -n "$BAD_FILES" ]; then
            echo "Blocked artifacts found in build output:"
            echo "$BAD_FILES"
            exit 1
          fi
```

Pair that CI gate with a post-deploy staging check (`nmap -sV --script=http-enum,http-git staging.example.internal`) whenever Ingress or Nginx templates change so a future config refactor never re-exposes an internal path silently.

Until next time — **Otsumachi!! 💙☄️✨**

![Suihi](/assets/images/automation/sui.gif)
