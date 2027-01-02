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
readingTime: 7
---

An HTTP filter inspecting raw JSON bytes and an ASP.NET controller deserializing `application/json` do not parse the same language. That single gap—a textbook parser differential—is enough to defeat regex-based SQL injection filters before the query even reaches Microsoft SQL Server.

**HTB — Multimaster** pairs that exact web-tier flaw with a realistic Active Directory workstation risk: developer Visual Studio Code processes launched with exposed debugging ports or permissive workspace trust. Examining both layers side by side shows why perimeter filtering fails and how local developer tooling becomes a lateral-movement bridge.

![Suisei Intro](/assets/images/picoctf/suisei-5.gif)

## Stack Breakdown & Parser-Differential Path

Multimaster runs an IIS / ASP.NET web application backed by **MSSQL** alongside internal developer workstations using **Visual Studio Code (`Code.exe`)**. When we trace data from an external HTTP POST all the way to the developer endpoint, two distinct boundary failures appear:

```text
+--------------------+     \u0027 / \u0055     +---------------------------+
|  HTTP WAF / Filter | ----------------------> |  ASP.NET JSON Deserializer|
|  scans raw bytes   |   no literal ' or UNION |  decodes to ' and UNION   |
+--------------------+                         +-------------+-------------+
                                                             |
                                               string concat | into T-SQL
                                                             v
+--------------------+     CDP /json/list      +---------------------------+
|  VS Code Renderer  | <---------------------- |  MSSQL Server             |
|  --remote-debug    |   local WS attach       |  ad-hoc LIKE interpolation|
+--------------------+                         +---------------------------+
```

Every layer makes a dangerous assumption about the layer next to it: the filter assumes raw HTTP bytes match what C# will pass to SQL Server, the controller assumes the filter already scrubbed quotes, and the developer workstation assumes `127.0.0.1` debug sockets are private.

---

## JSON Unicode Escapes & MSSQL Collation Quirks

Under RFC 8259, any character inside a JSON string can be written as a `\uXXXX` four-hex-digit Unicode escape sequence. Both `Newtonsoft.Json` and `System.Text.Json` decode those escapes transparently when hydrating a request DTO. If an HTTP module or WAF regex inspects the raw request stream *before* JSON deserialization, `\u0027` looks like six harmless ASCII characters (`\`, `u`, `0`, `0`, `2`, `7`) rather than `'`:

```http
POST /api/getColleagues HTTP/1.1
Host: multimaster.htb
Content-Type: application/json

{"name":"a\u0027 \u0055NION \u0053ELECT 1,2,3,SUSER_SNAME(),5--"}
```

By the time ASP.NET hands `req.Name` to the data-access method, the string already reads `a' UNION SELECT 1,2,3,SUSER_SNAME(),5--`.

Even teams that reject `\u` escapes at the edge often get tripped up by a second quirk inside SQL Server itself: **non-Unicode `VARCHAR` best-fit mapping**. When a column or variable is typed `VARCHAR` instead of `NVARCHAR` under common Windows collations (such as `SQL_Latin1_General_CP1_CI_AS`), SQL Server converts incoming Unicode strings via `WideCharToMultiByte` best-fit rules. Certain visually similar Unicode code points (for example fullwidth apostrophe `U+FF07`) can collapse down to ASCII `0x27` (`'`) during implicit conversion if concatenation occurs *after* an early validation pass. Attempting to outsmart character encodings with blocklists is a losing battle; SQL grammar and untrusted data must never share the same string buffer.

Another overlooked parser mismatch lives at the IIS / ASP.NET request-filtering boundary. IIS Request Filtering (`<requestFiltering>`) inspects URLs, query strings, and headers—not arbitrary JSON payloads—and even custom `ActionFilterAttribute` regex guards frequently read `HttpContext.Request.Body` as UTF-8 text before model binding runs. If an API accepts both `UTF-8` and `UTF-16` encodings via `Content-Type: application/json; charset=utf-16`, a naive ASCII byte scanner misses the entire body while `StreamReader` decodes it seamlessly for the controller. The only reliable choke point is after full deserialization, right where the typed C# value enters the TDS driver.

---

## Fixing MSSQL Lookups: `SqlParameter`, `LIKE` Escaping & DB Least Privilege

In Multimaster, the backend constructs a `LIKE` filter through direct string interpolation. Replacing that concatenation with `SqlParameter` instructs the TDS (Tabular Data Stream) protocol driver to transmit the query via `sp_executesql` with typed parameter slots—SQL Server parses the query plan once and binds `@Pattern` strictly as data:

```csharp
// VULNERABLE: interpolating deserialized JSON directly into T-SQL
// var sql = $"SELECT Id, Name, Position, Email, Src FROM Colleagues WHERE Name LIKE '%{req.Name}%'";

// HARDENED: explicit typed SqlParameter + escaped LIKE wildcards
using Microsoft.Data.SqlClient;
using System.Data;

public async Task<List<ColleagueDto>> SearchColleaguesAsync(SqlConnection conn, string rawName)
{
    // Escape LIKE metacharacters so user input cannot force full-table wildcard scans
    var escaped = rawName
        .Replace(@"\", @"\\")
        .Replace("[", @"\[")
        .Replace("%", @"\%")
        .Replace("_", @"\_");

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
        results.Add(new ColleagueDto(
            reader.GetInt32(0),
            reader.GetString(1),
            reader.GetString(2),
            reader.GetString(3),
            reader.GetString(4)
        ));
    }
    return results;
}
```

Two practical details matter in production C# code here:
1. **Use `.Add(..., SqlDbType.NVarChar, 128).Value` instead of `AddWithValue`:** `AddWithValue` infers parameter length from the string's runtime length, causing plan-cache bloat, and can infer `NVARCHAR` against `VARCHAR` columns—triggering implicit conversions that disable index seeks.
2. **Escape the escape character itself (`\`):** Notice `.Replace(@"\", @"\\")` comes *first*. Without escaping backslashes before `[`, `%`, and `_`, a user-supplied trailing backslash breaks `ESCAPE '\'` syntax or escapes the closing wildcard.

On the database engine side, confirm the web application's SQL login holds only `SELECT` (or `EXECUTE` on specific stored procedures) in its target schema—never `sysadmin`, `db_owner`, or permissions on extended stored procedures like `xp_cmdshell` and `xp_dirtree` (which otherwise turn SQL injection into outbound SMB/NTLM credential coercion).

---

## Electron DevTools Ports (`CDP`) & VS Code Workspace Trust

Moving from the server tier to the workstation tier, Multimaster highlights how modern Electron-based IDEs create unexpected local privilege and lateral-movement surfaces. When Visual Studio Code or an internal Electron helper runs with `--remote-debugging-port=9222` or Node's `--inspect=9229`, it opens a local **Chrome DevTools Protocol (CDP)** HTTP and WebSocket endpoint.

Any process running in the user's network namespace (or another compromised local service able to reach loopback) can query `GET http://127.0.0.1:9222/json/list` without authentication, retrieve the active `webSocketDebuggerUrl`, and execute `Runtime.evaluate` inside the IDE's renderer or extension host context. Because the extension host runs with full access to the developer's filesystem, SSH agent sockets, and Git credentials, an open debug port turns a low-impact foothold into full developer session compromise.

In Electron-based tooling, there are two distinct failure modes to audit separately:
- **Chromium Renderer Debugging (`--remote-debugging-port`):** Exposes the CDP JSON/WebSocket interface on loopback. Even when Node integration is disabled in the browser window, any extension host or IPC preload bridge exposed to that renderer becomes callable, and recent Chromium versions also enforce `--remote-allow-origins` restrictions that legacy pinned Electron runtimes may lack.
- **Extension Host / Node V8 Inspector (`--inspect` / `--inspect-brk`):** Connects straight into the Node.js event loop, giving a local WebSocket caller direct access to `process.mainModule.require('child_process')` with zero sandbox isolation. Worse, if someone binds `--inspect=0.0.0.0:9229` inside a dev VM or WSL bridge, the inspector becomes reachable from neighboring hosts on the subnet.

You can audit active workstations quickly using PowerShell or `curl` against loopback:

```powershell
# 1. Inspect running Code/Electron/Node processes for debugging flags
Get-CimInstance Win32_Process -Filter "Name LIKE 'Code%' OR Name LIKE 'node%'" |
    Where-Object { $_.CommandLine -match '--remote-debugging|--inspect' } |
    Select-Object ProcessId, Name, CommandLine

# 2. Check listening DevTools / V8 inspector sockets on loopback
Get-NetTCPConnection -State Listen |
    Where-Object { $_.LocalPort -in 9222, 9229, 5858 } |
    Select-Object LocalAddress, LocalPort, OwningProcess
```

A second, closely related vector in shared engineering environments is opening untrusted repositories with **Workspace Trust** disabled or bypassed. A malicious `.vscode/tasks.json` configured with `"runOptions": { "runOn": "folderOpen" }` executes arbitrary shell commands the instant a developer opens the folder—or when a victim inspects an attacker-staged workspace. Harden managed developer images with enterprise `settings.json` policies:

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

## Hardening & Detection Playbook

To catch both halves of this chain in production telemetry:

```yaml
title: Suspicious Electron or VS Code Remote Debugging Launch
status: experimental
logsource:
  category: process_creation
  product: windows
detection:
  selection_img:
    Image|endswith:
      - '\Code.exe'
      - '\msedge.exe'
  selection_flags:
    CommandLine|contains:
      - '--remote-debugging-port'
      - '--remote-debugging-pipe'
      - '--inspect='
      - '--inspect-brk'
  condition: selection_img and selection_flags
level: medium
```

- **Parameterize every query at the driver boundary:** Ban string interpolation in `SqlCommand` via Roslyn analyzers (`CA2100` / `SCS0002`) in CI, and treat WAF regex rules strictly as alerting telemetry rather than security controls.
- **Normalize before allowlist validation:** Whenever business logic requires character allowlists (such as alphanumeric colleague lookups), validate *after* JSON deserialization and Unicode normalization (`string.Normalize(NormalizationForm.FormC)`).
- **Restrict MSSQL outbound surface:** Disable `xp_cmdshell`, block outbound SMB (`445/tcp`) from database hosts at the host firewall to stop `xp_dirtree` NTLM relays, and run web pools under least-privilege SQL logins.
- **Audit developer endpoints:** Alert on `--remote-debugging-port` process launches outside dedicated QA containers, enforce VS Code Workspace Trust globally, and restrict extension installation to vetted internal publishers.

Until next time — **Otsumachi!! 💙☄️✨**

![Otsumachi](/assets/images/automation/sui.gif)
