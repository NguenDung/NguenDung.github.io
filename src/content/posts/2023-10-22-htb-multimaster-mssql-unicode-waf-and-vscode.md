---
title: "HTB — Multimaster: Auditing MSSQL Parameterization & Dev-Tool Extensions"
description: "Parameterizing database lookups and restricting IDE remote-debugging ports — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2023-11-05"
slug: "htb-multimaster-mssql-unicode-waf-and-vscode"
category: "Web"
series: "hackthebox"
seriesOrder: 22
difficulty: "Advanced"
tags: ["hackthebox", "web", "sql-injection", "active-directory"]
officialUrl: "https://profile.hackthebox.com/profile/01a2bbfa-b13a-760c-942d-f93a41c479c3"
featured: false
comments: true
readingTime: 4
---

Yahallo, **SuiiKawaii** here! ✨ **HTB — Multimaster** is an advanced Active Directory and web assessment lab that teaches two critical lessons for modern engineering teams: why WAF regex filters crumble when JSON Unicode decoding happens *after* inspection, and why leaving developer IDE debugging sockets or untrusted extension hooks active on workstations creates an immediate lateral-movement risk. Let's analyze both mechanisms and how to engineer them out permanently.

![Suisei Intro](/assets/images/picoctf/suisei-5.gif)

## Architecture & Attack Surface Overview

Multimaster pairs an IIS / ASP.NET web portal backed by Microsoft SQL Server (`MSSQL`) with an internal developer environment running Visual Studio Code (`Code.exe`). During security review, two architectural flaws stand out:

1. **Parser differential at the API gateway:** A JSON search endpoint (`/api/getColleagues`) relies on an input filter scanning raw request bodies for SQL characters (`'`, `--`, `UNION`), while the downstream ASP.NET JSON deserializer decodes `\uXXXX` Unicode escape sequences before concatenating the string into T-SQL.
2. **Developer-tool exposure:** Local VS Code processes launched with remote-debugging flags or unverified workspace trust expose Chromium DevTools / Node inspector ports to local users or extensions.

---

## Why JSON Unicode Escapes Bypass Naive WAF Filters

Whenever two parsers interpret the same HTTP body differently—one before validation and one after—an attacker can smuggle characters past the first layer. In a JSON API, `\u0027` is completely valid JSON syntax representing the ASCII apostrophe `'`, yet a naive string-matching WAF checking for literal `'` or `UNION` in raw HTTP bytes sees only harmless alphanumeric escape tokens.

```http
POST /api/getColleagues HTTP/1.1
Host: multimaster.htb
Content-Type: application/json

{"name":"a\u0027 \u0055NION \u0053ELECT 1,2,3,SUSER_SNAME(),5--"}
```

Once `Newtonsoft.Json` or `System.Text.Json` deserializes that JSON object into a C# `string`, `req.Name` becomes `a' UNION SELECT 1,2,3,SUSER_SNAME(),5--`. Even worse, SQL Server `VARCHAR` / `NVARCHAR` collations perform "best-fit" Unicode mapping on certain fullwidth characters, meaning a filter that only checks ASCII byte ranges fails twice. Relying on blocklists in middleware is fundamentally fragile because the database query builder—not the HTTP gateway—is where SQL grammar is constructed.

---

## Parameterizing MSSQL Queries Properly

In Multimaster, the underlying ASP.NET controller builds a `LIKE` query via direct string interpolation. Replacing that concatenation with explicit `SqlParameter` bindings ensures SQL Server treats the deserialized string strictly as literal data, regardless of quotes, Unicode escapes, or comments:

```csharp
// VULNERABLE: string interpolation after JSON deserialization
// var sql = $"SELECT Id, Name, Position, Email, Src FROM Colleagues WHERE Name LIKE '%{req.Name}%'";

// HARDENED: explicit SqlParameter binding + escaped LIKE wildcards
using Microsoft.Data.SqlClient;
using System.Data;

public async Task<List<ColleagueDto>> SearchColleaguesAsync(SqlConnection conn, string rawName)
{
    var escaped = rawName.Replace("[", "[[]").Replace("%", "[%]").Replace("_", "[_]");
    const string sql = @"
        SELECT Id, Name, Position, Email, Src
        FROM dbo.Colleagues
        WHERE Name LIKE @Pattern ESCAPE '\';";

    using var cmd = new SqlCommand(sql, conn);
    cmd.Parameters.Add("@Pattern", SqlDbType.NVarChar, 128).Value = $"%{escaped}%";

    var results = new List<ColleagueDto>();
    using var reader = await cmd.ExecuteReaderAsync();
    while (await reader.ReadAsync())
    {
        results.Add(new ColleagueDto(reader.GetInt32(0), reader.GetString(1)));
    }
    return results;
}
```

Notice the secondary hardening step: escaping `[`, `%`, and `_` prevents wildcard-flooding queries (which can otherwise cause expensive table scans and CPU spikes even in parameterized `LIKE` clauses).

---

## Auditing Exposed VS Code Remote Debugging & Extension Trust

On the workstation side, Multimaster highlights how developer tooling blurs local privilege boundaries. When VS Code or an Electron helper runs with `--remote-debugging-port` or `--inspect`, any local process (or compromised service account) able to reach `127.0.0.1:<port>` can query `/json/list`, attach over WebSocket, and evaluate JavaScript inside the IDE's renderer or extension host context—inheriting the developer's filesystem and SSH/AD session access.

Auditing endpoints and developer VMs with PowerShell surfaces both exposed Electron debug sockets and risky launch flags:

```powershell
# Audit Electron / VS Code processes for remote-debugging or inspector flags
Get-CimInstance Win32_Process -Filter "Name LIKE 'Code%' OR Name LIKE 'node%'" |
    Where-Object { $_.CommandLine -match '--remote-debugging|--inspect' } |
    Select-Object ProcessId, Name, CommandLine

# Inspect local listening debug ports (common DevTools range: 9222, 9229)
Get-NetTCPConnection -State Listen |
    Where-Object { $_.LocalPort -in 9222, 9229, 5858 } |
    Select-Object LocalAddress, LocalPort, OwningProcess
```

In addition, opening shared or untrusted repositories without **Workspace Trust** enabled allows malicious `.vscode/tasks.json` or workspace extensions to run automatically. Enforce strict IDE policies in managed developer environments:

```json
{
  "security.workspace.trust.enabled": true,
  "security.workspace.trust.startupPrompt": "always",
  "security.workspace.trust.untrustedFiles": "prompt",
  "extensions.autoUpdate": false,
  "task.allowAutomaticTasks": "off"
}
```

---

## Hardening & Detection Checklist

- **Eliminate SQL concatenation everywhere:** Treat WAF rules strictly as noisy telemetry, never as a substitute for `SqlCommand` parameterization and least-privilege DB logins (never run web apps as `sysadmin` or with `xp_cmdshell` enabled).
- **Normalize before validating:** If application-level allowlists are used (e.g., alphanumeric names), run validation *after* JSON deserialization and Unicode normalization (`NormalizationForm.FormC`), never on raw HTTP bytes.
- **Lock down IDE debug sockets:** Remove `--remote-debugging-port` / `--inspect` from persistent shortcuts, enable VS Code Workspace Trust globally, and restrict extension installation to vetted internal publishers.

Until next time — **Otsumachi!! 💙☄️✨**

![Otsumachi](/assets/images/automation/sui.gif)
