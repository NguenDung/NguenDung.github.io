import seriesJson from './series.json';

export interface SeriesMeta {
  id: string;
  name: string;
  platform: string;
  category: 'Web' | 'Pwn' | 'Reverse Engineering' | 'Crypto' | 'Forensics' | 'Linux';
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  tagline: string;
  officialUrl: string;
  accent: string;
  order: number;
}

export const SITE = {
  title: 'SuiiKawaii',
  handle: 'SuiiKawaii',
  author: 'Nguyen Tien Dung',
  url: 'https://nguendung.github.io',
  tagline: 'Cybersecurity notes, CTF write-ups & Hoshimachi Suisei starlight.',
  oshiQuote: '🌠 Still Still Stellar — Powered by Hoshimachi Suisei ☄️',
  avatar: '/assets/ringo.gif',
  favicon: '/assets/favicon.png',
  socials: [
    { name: 'GitHub', url: 'https://github.com/NguenDung', icon: 'github' },
    { name: 'TryHackMe', url: 'https://tryhackme.com/p/LiliaKawaii', icon: 'thm' },
    { name: 'Hack The Box', url: 'https://profile.hackthebox.com/profile/01a2bbfa-b13a-760c-942d-f93a41c479c3', icon: 'htb' },
    { name: 'X', url: 'https://x.com/suii_kawaii', icon: 'x' },
    { name: 'Instagram', url: 'https://www.instagram.com/suii_kawaii/', icon: 'instagram' },
    { name: 'Threads', url: 'https://www.threads.com/@suii_kawaii', icon: 'threads' },
    { name: 'Facebook', url: 'https://www.facebook.com/SuiiKawaii', icon: 'facebook' },
    { name: 'TikTok', url: 'https://www.tiktok.com/@suii_kawaii?lang=en', icon: 'tiktok' },
  ],
  oshiLinks: [
    { name: 'Suisei Channel', url: 'https://www.youtube.com/@HoshimachiSuisei', badge: 'YouTube' },
    { name: 'Holodex', url: 'https://holodex.net/channel/UC5CwaMl1eIgY8h02uZw7u8A', badge: 'Streams' },
    { name: 'Suisei Music', url: 'https://open.spotify.com/artist/726WiFmWkohzodUxK3XjHX', badge: 'Spotify' },
    { name: '@suisei_hosimati', url: 'https://x.com/suisei_hosimati', badge: 'X' },
  ],
  goatcounterId: 'suiikawaii',
  // Deployed workers/community-api Cloudflare Worker (global D1 comments, reactions, notifications & Resend alerts)
  communityApiUrl: 'https://suiikawaii-community-api.nguendung.workers.dev',
  followItAction:
    'https://api.follow.it/subscription-form/VzJyMFFvZkNQcFYwVk05cStKWDFkRDQvcEgwOGF6V0UwUmtZSmlBWHJnQXZxU1RWOHNYNWIvOEdpUWJsKzJWODRSelJEb29Rb2tYN0MvWElwL1VwQ2dtOEgwcDFTTHRVWCtPbk0vTjkyaUFpcTdOM0h4dTUvWUNHUmd3L3ovTzR8c09RUGNGRXV3WlF2aW9iZ05WNlJtbHdtTmovS3VYeEdiR0Z1NUNtWkFKND0=/8',
} as const;

// Tracks & Series are data-driven via src/data/series.json (visually editable in Pages CMS!)
export const SERIES_MAP: Record<string, SeriesMeta> = Object.fromEntries(
  (seriesJson.tracks as SeriesMeta[]).map((track) => [track.id, track]),
);

export const CATEGORIES = [
  { id: 'Playbooks', label: 'Playbooks', color: '#38bdf8', desc: 'In-depth cybersecurity guides, checklists & methodologies' },
  { id: 'Web', label: 'Web', color: '#a78bfa', desc: 'AppSec, PHP, SSTI, SQLi/NoSQLi, auth & web CTF write-ups' },
  { id: 'Pwn', label: 'Pwn', color: '#f472b6', desc: 'Binary exploitation, heap, format strings & mitigations' },
  { id: 'Reverse Engineering', label: 'Reverse', color: '#818cf8', desc: 'ELF analysis, UPX unpacking, GDB, Ghidra & anti-debugging' },
  { id: 'Crypto', label: 'Crypto', color: '#fbbf24', desc: 'Classical ciphers, Diffie-Hellman, XOR & modern crypto' },
  { id: 'Forensics', label: 'Forensics', color: '#34d399', desc: 'Polyglots, file signatures, EXIF metadata & packet analysis' },
  { id: 'Linux', label: 'Linux', color: '#22d3ee', desc: 'CLI mastery, SUID, permissions & privilege escalation' },
] as const;

export const TAG_LABELS: Record<string, string> = {
  // Binary Exploitation
  pwn: 'Binary Exploitation',
  'buffer-overflow': 'Buffer Overflow',
  heap: 'Heap Exploitation',
  shellcode: 'Shellcode',
  'format-string': 'Format String',
  'got-overwrite': 'GOT / Pointer Hijack',
  'memory-corruption': 'Memory Corruption',
  mitigations: 'NX / ASLR / Canary / RELRO',
  rop: 'Return-Oriented Programming',
  'race-condition': 'Race Condition & TOCTOU',
  'x86-64': 'x86-64 Assembly',
  pwntools: 'Pwntools Scripting',
  seccomp: 'Seccomp & Sandboxing',
  kernel: 'Linux Kernel Security',

  // Reverse Engineering
  'reverse-engineering': 'Reverse Engineering',
  gdb: 'GDB Debugging',
  ghidra: 'Ghidra Decompilation',
  'ltrace-strace': 'ltrace & strace',
  'elf-internals': 'ELF & POSIX Internals',
  'ld-preload': 'LD_PRELOAD Hooking',
  'anti-debugging': 'Anti-Debugging',
  'upx-unpacking': 'UPX Packing & Unpacking',
  'symbolic-execution': 'Symbolic Execution (angr / Z3)',
  frida: 'Frida Dynamic Instrumentation',
  wasm: 'WebAssembly (WASM) Security',
  firmware: 'Firmware & IoT Analysis',

  // Web & AppSec
  web: 'Web Security',
  php: 'PHP Security',
  'python-flask': 'Python / Flask & Jinja2',
  ssti: 'Server-Side Template Injection',
  'nosql-injection': 'NoSQL / MongoDB Injection',
  http: 'HTTP & Headers',
  'cookies-sessions': 'Cookies & Sessions',
  'sql-injection': 'SQL Injection',
  'command-injection': 'Command Injection',
  'lfi-rfi': 'LFI / Path Traversal',
  'file-upload': 'File Upload Bypass',
  'regex-bypass': 'Filter & Regex Bypass',
  'type-juggling': 'PHP Type Juggling',
  serialization: 'Insecure Deserialization',
  'auth-bypass': 'Auth Bypass',
  recon: 'Reconnaissance',
  xss: 'Cross-Site Scripting (XSS)',
  ssrf: 'Server-Side Request Forgery',
  xxe: 'XXE Injection',
  csrf: 'CSRF & SameSite',
  idor: 'IDOR & Access Control',
  jwt: 'JWT & Token Security',
  oauth2: 'OAuth 2.0 & OIDC',
  graphql: 'GraphQL Security',
  'request-smuggling': 'HTTP Request Smuggling',
  'prototype-pollution': 'Prototype Pollution',
  'cache-poisoning': 'Web Cache Poisoning',
  'burp-suite': 'Burp Suite & Proxy',
  'api-security': 'API Security',
  passkeys: 'Passkeys & WebAuthn',
  grpc: 'gRPC & HTTP/3 Security',

  // Cryptography & Forensics
  crypto: 'Cryptography',
  'classical-cipher': 'Classical Ciphers',
  'frequency-analysis': 'Frequency Analysis',
  'modular-arithmetic': 'Modular Arithmetic',
  rsa: 'RSA Cryptography',
  aes: 'AES & Block Ciphers',
  ecc: 'Elliptic Curve Cryptography',
  'padding-oracle': 'Padding Oracle Attacks',
  lattices: 'Lattices & LLL',
  'diffie-hellman': 'Diffie-Hellman Key Exchange',
  xor: 'XOR & Stream Ciphers',
  encoding: 'Encoding & Transforms',
  'prng-hashing': 'PRNG & Hashing',
  forensics: 'Digital Forensics',
  polyglot: 'Polyglot Files & Magic Bytes',
  steganography: 'Steganography & Metadata',
  wireshark: 'Wireshark & PCAP Analysis',
  'disk-memory': 'Disk & Memory Forensics',
  volatility: 'Volatility 3 Memory',
  yara: 'YARA & Malware Triage',
  sigma: 'Sigma Detection Rules',
  'threat-hunting': 'Threat Hunting & DFIR',
  phishing: 'Phishing & Email Forensics',
  'windows-logs': 'Windows Event Logs',

  // Linux, Networking, Cloud & Active Directory
  linux: 'Linux',
  'bash-cli': 'Bash & CLI',
  ssh: 'SSH & Keys',
  permissions: 'File Permissions',
  suid: 'SUID Binaries',
  'priv-esc': 'Privilege Escalation',
  cron: 'Cron Jobs',
  git: 'Git Internals',
  networking: 'Networking',
  nmap: 'Nmap & Enumeration',
  sockets: 'TCP/UDP Sockets',
  automation: 'Automation & Solvers',
  'active-directory': 'Active Directory & Kerberos',
  'cicd-security': 'CI/CD & Supply Chain',
  'mobile-security': 'Android & Mobile AppSec',

  // Playbooks, AI Security, Platforms & Meta
  playbook: 'Playbook & Guide',
  overthewire: 'OverTheWire Wargames',
  picoctf: 'picoCTF Challenges',
  cryptohack: 'CryptoHack Platform',
  tryhackme: 'TryHackMe Rooms',
  hackthebox: 'Hack The Box Machines',
  portswigger: 'PortSwigger Web Academy',
  pwncollege: 'pwn.college Dojos',
  cyberdefenders: 'CyberDefenders & SOC',
  'ctf-labs': 'CTF Field Labs',
  ctf: 'CTF Methodology',
  'red-team': 'Red Team Track',
  'blue-team': 'Blue Team & SOC Defense',
  'lab-setup': 'Lab & Tooling',
  docker: 'Docker & Containers',
  'cloud-security': 'Cloud & Kubernetes Security',
  kubernetes: 'Kubernetes & RBAC',
  aws: 'AWS IAM & Cloud',
  ebpf: 'eBPF & Linux Runtime',
  sigstore: 'Sigstore & Supply Chain',
  sysmon: 'Sysmon, Auditd & Sigma',
  'ai-security': 'AI Security',
  'ai-agents': 'AI Agents & Tool Use',
  mcp: 'Model Context Protocol (MCP)',
  'owasp-llm': 'OWASP LLM & Agentic Top 10',
  'local-ai': 'Local AI, Ollama & RAG',
  'llm-redteam': 'LLM Red Teaming',
  'prompt-injection': 'Prompt Injection & Guardrails',
  'rag-security': 'RAG & Vector Security',
  rootme: 'Root-Me Challenges',
  pwnable: 'pwnable.kr & .tw',
  dreamhack: 'Dreamhack Wargames',
  crackmes: 'Crackmes & RE Labs',
  cloudctf: 'Cloud & K8s CTF',
  airedteam: 'AI & LLM CTF',
  meta: 'Blog Meta',
  pinned: 'Pinned Post',
};

export const TAG_DOMAINS = [
  {
    id: 'pwn',
    label: 'Binary Exploitation',
    accent: '#f472b6',
    tags: ['pwn', 'buffer-overflow', 'heap', 'shellcode', 'format-string', 'got-overwrite', 'memory-corruption', 'mitigations', 'rop', 'race-condition', 'x86-64', 'pwntools', 'seccomp', 'kernel'],
  },
  {
    id: 're',
    label: 'Reverse Engineering',
    accent: '#818cf8',
    tags: ['reverse-engineering', 'gdb', 'ghidra', 'ltrace-strace', 'elf-internals', 'ld-preload', 'anti-debugging', 'upx-unpacking', 'mobile-security', 'symbolic-execution', 'frida', 'wasm', 'firmware'],
  },
  {
    id: 'web',
    label: 'Web & AppSec',
    accent: '#a78bfa',
    tags: ['web', 'php', 'python-flask', 'ssti', 'nosql-injection', 'http', 'cookies-sessions', 'sql-injection', 'command-injection', 'lfi-rfi', 'file-upload', 'regex-bypass', 'type-juggling', 'serialization', 'auth-bypass', 'recon', 'xss', 'ssrf', 'xxe', 'csrf', 'idor', 'jwt', 'oauth2', 'graphql', 'request-smuggling', 'prototype-pollution', 'cache-poisoning', 'burp-suite', 'api-security', 'passkeys', 'grpc'],
  },
  {
    id: 'crypto',
    label: 'Cryptography & Forensics',
    accent: '#fbbf24',
    tags: ['crypto', 'classical-cipher', 'frequency-analysis', 'modular-arithmetic', 'rsa', 'aes', 'ecc', 'padding-oracle', 'lattices', 'diffie-hellman', 'xor', 'encoding', 'prng-hashing', 'forensics', 'polyglot', 'steganography', 'wireshark', 'disk-memory', 'volatility', 'yara', 'sigma', 'threat-hunting', 'phishing', 'windows-logs'],
  },
  {
    id: 'linux',
    label: 'Linux, Cloud & Defense',
    accent: '#22d3ee',
    tags: ['linux', 'bash-cli', 'ssh', 'permissions', 'suid', 'priv-esc', 'cron', 'git', 'networking', 'nmap', 'sockets', 'automation', 'active-directory', 'docker', 'cloud-security', 'kubernetes', 'aws', 'ebpf', 'sigstore', 'cicd-security', 'sysmon', 'blue-team'],
  },
  {
    id: 'meta',
    label: 'AI Security, Playbooks & Platforms',
    accent: '#38bdf8',
    tags: ['ai-security', 'ai-agents', 'mcp', 'owasp-llm', 'local-ai', 'llm-redteam', 'prompt-injection', 'rag-security', 'playbook', 'overthewire', 'picoctf', 'cryptohack', 'tryhackme', 'hackthebox', 'portswigger', 'pwncollege', 'cyberdefenders', 'ctf-labs', 'rootme', 'pwnable', 'dreamhack', 'crackmes', 'cloudctf', 'airedteam', 'ctf', 'red-team', 'lab-setup', 'meta', 'pinned'],
  },
] as const;
