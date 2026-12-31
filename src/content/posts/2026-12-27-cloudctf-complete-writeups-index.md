---
title: "Cloud & K8s CTF — Complete Write-ups Index"
description: "Complete master index of all 34 Cloud & K8s CTF walkthroughs — organized cleanly with difficulty badges, categories, and direct links."
pubDate: "2026-12-27"
slug: "cloudctf-complete-writeups-index"
category: "Linux"
series: "cloudctf"
seriesOrder: -1
isSeriesIndex: true
difficulty: "Advanced"
tags: ["cloudctf", "cloud-security", "aws", "kubernetes", "auth-bypass", "docker", "cicd-security"]
officialUrl: "https://flaws.cloud/"
comments: true
readingTime: 4
---

Hello again — **SuiiKawaii** here! 👋✨ Welcome to the complete, up-to-date directory for all **34** Cloud & K8s CTF write-ups. Every entry below is linked directly and grouped cleanly for fast study and review.

![Suisei Hub](/assets/images/advice/linux.gif)

---

- **Total entries indexed:** **34** write-ups
- **Track archive page:** [Browse in Series View](/series/cloudctf/)
- **Updated:** Synced across the full **1,000-post** 2023–2026 blog archive

## Linux (25)

| # | Write-up | Difficulty | Key Tags |
|---|---|---|---|
| 1 | [Cloud CTF — flAWS Lv1: Public S3 Buckets & Account-Level Block Public Access](/posts/cloudctf-flaws-1-public-s3-bucket-and-block-public/) | Beginner | `#cloudctf` `#cloud-security` `#aws` `#recon` |
| 2 | [Cloud CTF — flAWS Lv2: Why AWS AuthenticatedUsers Means Anyone with AWS](/posts/cloudctf-flaws-2-authenticated-users-acl-pitfall/) | Beginner | `#cloudctf` `#cloud-security` `#aws` `#auth-bypass` |
| 3 | [Cloud CTF — flAWS Lv3: Secret Scanning, Key Rotation & Short-Lived STS](/posts/cloudctf-flaws-3-leaked-git-keys-and-secret-scanning/) | Beginner | `#cloudctf` `#cloud-security` `#aws` `#git` |
| 4 | [Cloud CTF — flAWS Lv4: Auditing Public EBS Snapshots & Default KMS Encryption](/posts/cloudctf-flaws-4-public-ebs-snapshots-and-encryption/) | Intermediate | `#cloudctf` `#cloud-security` `#aws` `#forensics` |
| 5 | [Cloud CTF — flAWS Lv6: Auditing ReadOnly IAM Scope & API Gateway Stages](/posts/cloudctf-flaws-6-readonly-iam-and-api-gateway-audit/) | Intermediate | `#cloudctf` `#cloud-security` `#aws` `#api-security` |
| 6 | [Cloud CTF — flAWS2: Public ECR Images & Least-Privilege ECS Task Roles](/posts/cloudctf-flaws2-attacker-ecr-and-ecs-task-roles/) | Intermediate | `#cloudctf` `#cloud-security` `#aws` `#docker` |
| 7 | [Cloud CTF — AWS IAM PassRole Scoping & Permission Boundaries](/posts/cloudctf-aws-iam-passrole-and-boundary-guards/) | Advanced | `#cloudctf` `#cloud-security` `#aws` `#priv-esc` |
| 8 | [Cloud CTF — AWS Lambda Security: Secrets Manager & Layer Provenance](/posts/cloudctf-aws-lambda-env-and-layer-supply-chain/) | Intermediate | `#cloudctf` `#cloud-security` `#aws` `#cicd-security` |
| 9 | [Cloud CTF — Cross-Account IAM Trust Policies & Confused Deputy Defense](/posts/cloudctf-aws-sts-external-id-and-confused-deputy/) | Advanced | `#cloudctf` `#cloud-security` `#aws` `#auth-bypass` |
| 10 | [Cloud CTF — AWS VPC Private Endpoints & Zero-Trust Egress Architecture](/posts/cloudctf-aws-vpc-endpoints-and-egress-filtering/) | Intermediate | `#cloudctf` `#cloud-security` `#aws` `#networking` |
| 11 | [Cloud CTF — AWS Organizations SCPs: Preventive Guardrails at Scale](/posts/cloudctf-aws-org-scps-and-guardrail-design/) | Advanced | `#cloudctf` `#cloud-security` `#aws` `#blue-team` |
| 12 | [Cloud CTF — Kubernetes Goat: Secret Hygiene vs ConfigMaps & External Secrets](/posts/cloudctf-k8s-goat-sensitive-keys-in-configmaps/) | Beginner | `#cloudctf` `#kubernetes` `#cloud-security` `#docker` |
| 13 | [Cloud CTF — Kubernetes Goat: Why Mounting /var/run/docker.sock Breaks Isolation](/posts/cloudctf-k8s-goat-dind-and-docker-socket-risks/) | Intermediate | `#cloudctf` `#kubernetes` `#docker` `#priv-esc` |
| 14 | [Cloud CTF — Kubernetes Goat: Pod Security Admission (Restricted Profile)](/posts/cloudctf-k8s-goat-privileged-pods-and-psa/) | Intermediate | `#cloudctf` `#kubernetes` `#docker` `#priv-esc` |
| 15 | [Cloud CTF — Kubernetes RBAC Auditing: Wildcards, Impersonate & Secret Reads](/posts/cloudctf-k8s-goat-rbac-least-privilege-audit/) | Advanced | `#cloudctf` `#kubernetes` `#cloud-security` `#priv-esc` |
| 16 | [Cloud CTF — Kubernetes ServiceAccount Tokens: automountServiceAccountToken=false](/posts/cloudctf-k8s-service-account-automount-hardening/) | Beginner | `#cloudctf` `#kubernetes` `#cloud-security` `#auth-bypass` |
| 17 | [Cloud CTF — Securing Kubernetes etcd: Peer mTLS & KMS v2 Envelope Encryption](/posts/cloudctf-k8s-etcd-encryption-and-mtls-isolation/) | Advanced | `#cloudctf` `#kubernetes` `#cloud-security` `#crypto` |
| 18 | [Cloud CTF — Policy-as-Code in Kubernetes with Kyverno & OPA Gatekeeper](/posts/cloudctf-k8s-admission-control-kyverno-and-opa/) | Intermediate | `#cloudctf` `#kubernetes` `#cloud-security` `#cicd-security` |
| 19 | [Cloud CTF — Container Supply Chain: Cosign Verification & CycloneDX SBOMs](/posts/cloudctf-k8s-image-signing-cosign-and-sbom/) | Intermediate | `#cloudctf` `#kubernetes` `#sigstore` `#cicd-security` |
| 20 | [Cloud CTF — Docker Hardening: User Namespaces, Cap-Drop & Seccomp Profiles](/posts/cloudctf-docker-capabilities-and-seccomp-defaults/) | Intermediate | `#cloudctf` `#docker` `#seccomp` `#linux` |
| 21 | [Cloud CTF — GCP Security: Metadata-Flavor Header & GKE Workload Identity](/posts/cloudctf-gcp-metadata-header-and-workload-identity/) | Intermediate | `#cloudctf` `#cloud-security` `#kubernetes` `#auth-bypass` |
| 22 | [Cloud CTF — Azure Cloud Auditing: Managed Identities, RBAC & Key Vault Policies](/posts/cloudctf-azure-managed-identity-and-key-vault/) | Intermediate | `#cloudctf` `#cloud-security` `#auth-bypass` `#blue-team` |
| 23 | [Cloud CTF — Securing Terraform State Files & Static IaC Scanning with Checkov](/posts/cloudctf-terraform-state-security-and-checkov/) | Beginner | `#cloudctf` `#cloud-security` `#cicd-security` `#aws` |
| 24 | [Cloud CTF — GitHub Actions Hardening: Pinning Full SHAs & Scoped OIDC](/posts/cloudctf-github-actions-oidc-and-pinning-shas/) | Intermediate | `#cloudctf` `#cicd-security` `#cloud-security` `#git` |
| 25 | [Cloud CTF — Multi-Tenant Service Mesh & Cilium eBPF L7 Identity Policies](/posts/cloudctf-multi-tenant-cilium-l7-zero-trust/) | Advanced | `#cloudctf` `#kubernetes` `#ebpf` `#networking` |

## Web (6)

| # | Write-up | Difficulty | Key Tags |
|---|---|---|---|
| 1 | [Cloud CTF — flAWS Lv5: EC2 IMDSv1 Risks & Mandatory IMDSv2 Hop Limits](/posts/cloudctf-flaws-5-ssrf-imds-and-imdsv2-enforcement/) | Intermediate | `#cloudctf` `#cloud-security` `#aws` `#ssrf` |
| 2 | [Cloud CTF — AWS Cognito Unauthenticated Roles & Claim Verification](/posts/cloudctf-aws-cognito-identity-pool-misconfigs/) | Intermediate | `#cloudctf` `#cloud-security` `#aws` `#auth-bypass` |
| 3 | [Cloud CTF — Kubernetes Goat: Stopping Pod-to-Metadata SSRF with NetworkPolicies](/posts/cloudctf-k8s-goat-ssrf-and-network-policies/) | Intermediate | `#cloudctf` `#kubernetes` `#ssrf` `#networking` |
| 4 | [Cloud CTF — Auditing NGINX Ingress Annotations & Snippet Isolation](/posts/cloudctf-k8s-ingress-annotations-and-cve-hardening/) | Advanced | `#cloudctf` `#kubernetes` `#web` `#cloud-security` |
| 5 | [Cloud CTF — Preventing Dangling DNS & Cloud Subdomain Takeovers](/posts/cloudctf-dns-subdomain-takeover-and-dangling-records/) | Beginner | `#cloudctf` `#web` `#networking` `#recon` |
| 6 | [Cloud CTF — Serverless Security: Validating S3/SQS/PubSub Event Payloads](/posts/cloudctf-serverless-event-injection-and-schemas/) | Intermediate | `#cloudctf` `#cloud-security` `#api-security` `#aws` |

## Forensics (3)

| # | Write-up | Difficulty | Key Tags |
|---|---|---|---|
| 1 | [Cloud CTF — flAWS2 Defender: CloudTrail Event Triage with jq & Athena](/posts/cloudctf-flaws2-defender-cloudtrail-json-hunting/) | Intermediate | `#cloudctf` `#forensics` `#aws` `#threat-hunting` |
| 2 | [Cloud CTF — Kubernetes Runtime Security with eBPF, Tetragon & Falco](/posts/cloudctf-k8s-runtime-detection-falco-and-ebpf/) | Advanced | `#cloudctf` `#kubernetes` `#ebpf` `#blue-team` |
| 3 | [Cloud CTF — Cloud Incident Response: Instance Isolation & Forensic Snapshots](/posts/cloudctf-cloud-ir-snapshotting-and-containment/) | Intermediate | `#cloudctf` `#forensics` `#aws` `#blue-team` |

---

## Thanks for reading!

Bookmark this index and check off challenges with **✓ Solved** as you work through the track — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
