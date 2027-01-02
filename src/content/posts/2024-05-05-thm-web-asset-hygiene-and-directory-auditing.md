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
readingTime: 4
---

Hello again — **SuiiKawaii** here! ✨ Every production web app collects digital clutter over time: forgotten staging routes, editor swap files, database dumps left in `/var/www`, or unauthenticated Prometheus metrics. In this field note, we look at how attackers discover unlinked web assets and how engineering teams can audit and lock them down systematically.

![Suisei Intro](/assets/images/formulaone/suipad.gif)

## Threat Model: Unlinked Does Not Mean Private

A frequent misconception in beginner web deployments is treating UI navigation as an access control boundary. Removing a button from the frontend navbar—or adding `Disallow: /admin-panel` inside `robots.txt`—hides nothing from an HTTP client. Scanners and crawlers routinely test predictable directories, framework conventions, and backup extensions directly against the origin server.

Four asset classes cause the vast majority of accidental exposures:

- **VCS & Environment Artifacts:** `/.git/HEAD`, `/.svn/entries`, `/.env`, `/.env.production`
- **Backup & Editor Remnants:** `index.php.bak`, `config.yml~`, `.config.php.swp`, `site-backup.tar.gz`, `dump.sql`
- **Operational Telemetry:** `/metrics`, `/server-status`, `/actuator/env`, `/phpinfo.php`
- **Unauthenticated Admin & Debug Routes:** `/admin`, `/staging`, `/swagger-ui/`, `/graphql`

## Auditing Your Surface in Staging

Before deploying an application or reverse proxy change, run a deterministic probe against your staging host to verify both status codes and response bodies. Notice that checking only HTTP `200` vs `404` is often misleading: single-page applications (SPAs) commonly return `200 OK` with `index.html` for unknown routes (a "soft 404"). Filtering by response size or line count catches real files cleanly.

```bash
# 1. Quick path check for sensitive dotfiles, backups, and telemetry endpoints
HOST="https://staging.example.internal"
for path in /.git/HEAD /.env /robots.txt /server-status /metrics /backup.zip /wp-config.php.bak; do
  resp=$(curl -sS -o /tmp/probe_body -w "%{http_code}:%{size_download}" "$HOST$path")
  printf "%-20s -> %s bytes\n" "$path" "$resp"
done

# 2. Content-aware directory audit with ffuf (filtering out SPA soft-404 size 1482)
ffuf -u "$HOST/FUZZ" \
  -w /usr/share/seclists/Discovery/Web-Content/raft-small-files.txt \
  -mc 200,206,301,302,401,403 \
  -fs 1482 \
  -t 20
```

When a server leaves directory indexing enabled or serves dotfiles from the webroot, an HTTP probe immediately exposes internal structure:

```http
GET /.git/HEAD HTTP/1.1
Host: staging.example.internal

HTTP/1.1 200 OK
Content-Type: application/octet-stream
Content-Length: 21

ref: refs/heads/main
```

Even without `.git`, a directory with `autoindex on` leaks timestamps and filenames (`backup-2024-06-15.sql.gz`, `notes.txt`) that turn blind guessing into targeted retrieval.

## Hardening Nginx & Origin Routing

Fixing web asset hygiene belongs at both the build pipeline and the reverse-proxy layer. Rather than trying to delete individual `.bak` files manually after the fact, configure the web server to deny hidden files, backup suffixes, and internal telemetry paths by default:

```nginx
server {
    listen 443 ssl http2;
    server_name app.example.com;
    root /var/www/app/public;

    # Never list directory contents when an index file is absent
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
}
```

Returning `404` instead of `403` on blocked dotfiles and backup extensions also avoids confirming whether a path exists on disk.

## CI/CD Build Hygiene Gate

Reverse-proxy rules are an essential safety net, yet sensitive artifacts should never reach the container image or webroot in the first place. Add a lightweight verification gate in CI right before packaging static assets:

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

## Production Hygiene Checklist

- **Separate source from public webroot:** Mount only `public/` or `dist/` into the HTTP server root—never the project root containing `.git/`, `.env`, or `package.json`.
- **Audit `robots.txt` before release:** Treat every path listed under `Disallow:` as publicly advertised; enforce real authentication (`401`/`403` after session verification) on every admin or staging route.
- **Verify `nmap` & proxy behavior regularly:** Run `nmap -sV --script=http-enum,http-git` against staging environments to catch regressions after Nginx or Ingress updates.

Clean asset boundaries keep reconnaissance noisy, slow, and fruitless for scanners while giving your team deterministic confidence at deploy time.

Until next time — **Otsumachi!! 💙☄️✨**

![Suihi](/assets/images/automation/sui.gif)
