export interface CheatSnippet {
  title: string;
  badge: string;
  cmd: string;
  note: string;
}

export interface CheatPack {
  id: string;
  icon: string;
  label: string;
  accent: string;
  items: CheatSnippet[];
}

export const CHEATSHEET_PACKS: CheatPack[] = [
  {
    id: 'linux',
    icon: '🐧',
    label: 'Linux & PrivEsc',
    accent: '#22d3ee',
    items: [
      {
        title: 'Audit SUID / SGID Binaries',
        badge: 'PERMS',
        cmd: 'find / -perm /6000 -type f 2>/dev/null | sort',
        note: 'Inspect privileged binaries on a host and compare against baseline distro packages.',
      },
      {
        title: 'Inspect Linux File Capabilities',
        badge: 'CAPS',
        cmd: 'getcap -r / 2>/dev/null',
        note: 'List binaries holding POSIX capabilities such as cap_net_raw or cap_dac_read_search.',
      },
      {
        title: 'Listening Sockets & Owning PIDs',
        badge: 'NET',
        cmd: 'ss -tulnp',
        note: 'Verify exposed TCP/UDP services and confirm internal daemons bind only to 127.0.0.1.',
      },
      {
        title: 'Systemd Service Sandbox Audit',
        badge: 'HARDEN',
        cmd: 'systemd-analyze security',
        note: 'Score every running systemd unit for sandboxing exposure (ProtectSystem, PrivateTmp, NoNewPrivileges).',
      },
      {
        title: 'Check Sudo Rules & User Groups',
        badge: 'IAM',
        cmd: 'id && sudo -l 2>/dev/null',
        note: 'Quick baseline check of group memberships (docker, lxd, adm) and explicit sudo policy.',
      },
    ],
  },
  {
    id: 'web',
    icon: '🌐',
    label: 'Web, API & JWT',
    accent: '#a78bfa',
    items: [
      {
        title: 'Decode JWT Header & Payload Locally',
        badge: 'JWT',
        cmd: 'jq -R \'split(".") | .[0:2] | map(@base64d | fromjson)\' <<< "$JWT"',
        note: 'Inspect alg, kid, iss, aud, and exp claims safely in terminal (or use the 🧰 CTF Toolbox).',
      },
      {
        title: 'Security Headers & CSP Audit',
        badge: 'HTTP',
        cmd: 'curl -sSI https://target.example | grep -iE "^(strict-transport|content-security|x-frame|x-content|set-cookie|access-control)"',
        note: 'Verify HSTS, CSP, frame-ancestors, cookie flags (HttpOnly, Secure, SameSite), and CORS headers.',
      },
      {
        title: 'CORS Origin Reflection Probe',
        badge: 'CORS',
        cmd: 'curl -sSI -H "Origin: https://untrusted.example" https://api.target.example/v1/me | grep -i "access-control"',
        note: 'Confirm APIs never reflect arbitrary Origin headers alongside Access-Control-Allow-Credentials: true.',
      },
      {
        title: 'TLS Version & Cipher Handshake Check',
        badge: 'TLS',
        cmd: 'curl -Iv --tlsv1.3 https://target.example 2>&1 | grep -E "SSL connection|subject:|expire date:"',
        note: 'Inspect negotiated TLS 1.3 cipher suite and certificate validity window.',
      },
      {
        title: 'Verify HTTP Verb & Method Policy',
        badge: 'REST',
        cmd: 'curl -sSI -X OPTIONS https://api.target.example/v1/health | grep -iE "^(http/|allow:)"',
        note: 'Confirm endpoints enforce strict allow-lists and reject unexpected verbs like TRACE or PUT.',
      },
    ],
  },
  {
    id: 'dfir',
    icon: '🔬',
    label: 'DFIR & Volatility',
    accent: '#34d399',
    items: [
      {
        title: 'Volatility 3 — Process Tree Triage',
        badge: 'MEM',
        cmd: 'vol -f memory.raw windows.pstree',
        note: 'Spot suspicious parent-child chains (e.g., Office spawning PowerShell or unexpected svchost parents).',
      },
      {
        title: 'Volatility 3 — Active Network Sockets',
        badge: 'MEM',
        cmd: 'vol -f memory.raw windows.netscan',
        note: 'Correlate outbound C2 connections and ephemeral listening sockets with PIDs.',
      },
      {
        title: 'Volatility 3 — Injected Memory Regions',
        badge: 'MALWARE',
        cmd: 'vol -f memory.raw windows.malfind',
        note: 'Surface PAGE_EXECUTE_READWRITE private VAD regions indicating shellcode or reflective DLLs.',
      },
      {
        title: 'Tshark — Extract HTTP Requests & DNS',
        badge: 'PCAP',
        cmd: 'tshark -r capture.pcapng -Y "http.request || dns.qry.name" -T fields -e frame.time_relative -e ip.src -e dns.qry.name -e http.host -e http.request.uri',
        note: 'Rapid timeline extraction of DNS queries and HTTP URIs from large packet captures.',
      },
      {
        title: 'Artifact Hashing & Metadata Triage',
        badge: 'TRIAGE',
        cmd: 'sha256sum sample.bin && file sample.bin && exiftool sample.bin',
        note: 'Record immutable IOC digest before static inspection or sandbox submission.',
      },
    ],
  },
  {
    id: 'cloud',
    icon: '☁️',
    label: 'Cloud & K8s',
    accent: '#38bdf8',
    items: [
      {
        title: 'Kubernetes — Check Effective RBAC',
        badge: 'K8S',
        cmd: 'kubectl auth can-i --list --namespace=default',
        note: 'Audit effective permissions bound to the current kubeconfig or ServiceAccount token.',
      },
      {
        title: 'Kubernetes — Find Privileged Containers',
        badge: 'PSS',
        cmd: 'kubectl get pods -A -o json | jq -r \'.items[] | select(.spec.containers[].securityContext.privileged == true) | "\\(.metadata.namespace)/\\(.metadata.name)"\'',
        note: 'Locate pods violating Pod Security Standards (Restricted) with privileged: true.',
      },
      {
        title: 'AWS — Verify Active Caller Identity',
        badge: 'AWS',
        cmd: 'aws sts get-caller-identity --output json',
        note: 'Confirm assumed IAM role ARN and account ID before running read-only audits.',
      },
      {
        title: 'Container Image Vulnerability Scan',
        badge: 'SUPPLY',
        cmd: 'trivy image --severity HIGH,CRITICAL --ignore-unfixed ghcr.io/org/app:latest',
        note: 'Gate container releases against fixable High/Critical CVEs before deployment.',
      },
      {
        title: 'Verify Sigstore Cosign Image Signature',
        badge: 'SLSA',
        cmd: 'cosign verify --certificate-identity-regexp "https://github.com/org/.*" --certificate-oidc-issuer "https://token.actions.githubusercontent.com" ghcr.io/org/app:latest',
        note: 'Cryptographically verify keyless OIDC provenance attestations on production artifacts.',
      },
    ],
  },
  {
    id: 'crypto',
    icon: '🔐',
    label: 'Crypto & OpenSSL',
    accent: '#fbbf24',
    items: [
      {
        title: 'Inspect X.509 Certificate Details',
        badge: 'PKI',
        cmd: 'openssl x509 -in cert.pem -text -noout | head -n 30',
        note: 'Review Subject, SANs, Issuer, signature algorithm, and key size.',
      },
      {
        title: 'Inspect Remote TLS Chain & SANs',
        badge: 'TLS',
        cmd: 'echo | openssl s_client -servername target.example -connect target.example:443 2>/dev/null | openssl x509 -noout -dates -subject -issuer',
        note: 'Verify live certificate chain expiration and SNI host matching.',
      },
      {
        title: 'Parse RSA Public Key Modulus & Exponent',
        badge: 'RSA',
        cmd: 'openssl rsa -pubin -in pubkey.pem -text -noout',
        note: 'Extract modulus bit-length (n) and public exponent (e) for CTF crypto & key-strength audits.',
      },
      {
        title: 'Generate High-Entropy Secret Key (256-bit)',
        badge: 'CSPRNG',
        cmd: 'openssl rand -hex 32',
        note: 'Generate cryptographically secure 256-bit API secrets, HMAC keys, or JWT signing tokens.',
      },
      {
        title: 'Verify File Integrity Against SHA-256 Manifest',
        badge: 'HASH',
        cmd: 'sha256sum -c SHA256SUMS --ignore-missing',
        note: 'Validate downloaded release binaries or CTF challenge files against published checksums.',
      },
    ],
  },
  {
    id: 'recon',
    icon: '📡',
    label: 'Recon & Binary',
    accent: '#f472b6',
    items: [
      {
        title: 'Nmap — Fast Service & Version Baseline',
        badge: 'NMAP',
        cmd: 'nmap -sC -sV -Pn --open -T4 -oA recon_scan <target-ip>',
        note: 'Standard authorized lab/CTF service enumeration saving normal, XML, and grepable logs.',
      },
      {
        title: 'FFUF — Content Discovery with Filter',
        badge: 'FUZZ',
        cmd: 'ffuf -u https://lab.target/FUZZ -w /usr/share/seclists/Discovery/Web-Content/common.txt -mc 200,204,301,302,401,403 -fs 0',
        note: 'Discover hidden routes in CTF web challenges while filtering noisy empty responses.',
      },
      {
        title: 'Inspect ELF Security Mitigations',
        badge: 'PWN',
        cmd: 'checksec --file=./challenge && readelf -h ./challenge',
        note: 'Check RELRO, Stack Canary, NX, PIE, and architecture before opening GDB or Ghidra.',
      },
      {
        title: 'Quick Disassembly of main() in Intel Syntax',
        badge: 'RE',
        cmd: 'objdump -d -M intel ./challenge | grep -A 35 "<main>:"',
        note: 'Fast command-line look at control flow and stack frame allocation.',
      },
      {
        title: 'DNS Email Auth Check (SPF & DMARC)',
        badge: 'DNS',
        cmd: 'dig +short TXT target.example && dig +short TXT _dmarc.target.example',
        note: 'Audit domain SPF and DMARC enforcement policies against spoofing.',
      },
    ],
  },
];
