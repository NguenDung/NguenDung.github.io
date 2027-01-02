---
title: "Zero-Trust Service Mesh: mTLS, SPIFFE/SPIRE & Short-Lived Certificates"
description: "Replacing static east-west API keys with cryptographically attested workload identities and automated short-lived X.509 SVID rotation."
pubDate: "2026-08-23"
slug: "zero-trust-mtls-spiffe-service-identity"
category: "Playbooks"
difficulty: "Advanced"
tags: ["playbook","cloud-security","networking","crypto","blue-team"]
featured: false
comments: true
readingTime: 7
---

In a busy Kubernetes cluster, a pod IP assigned to `checkout-svc` at 10:00 UTC can belong to an unrelated log-shipping daemon by 10:04 UTC. Meanwhile, a single SSRF or path-traversal read against `/proc/self/environ` is enough to extract a static `INTERNAL_API_KEY` and replay it across namespaces for weeks. Flat network trust and long-lived environment secrets break down the moment workloads become ephemeral. Moving to **cryptographic workload identity** with **mTLS**, **SPIFFE/SPIRE**, and short-lived **X.509 SVIDs** ties every east-west connection to a kernel-attested principal instead of an IP address or static bearer string.

![Suisei Intro](/assets/images/picoctf/suisei-8.gif)

---

## How SPIFFE & SPIRE Attest a Workload Without Pre-Shared Secrets

SPIFFE (Secure Production Identity Framework for Everyone) separates identity naming from infrastructure plumbing. Every workload receives a URI identity—such as `spiffe://prod.mesh/ns/payments/sa/ledger-api`—encoded inside the Subject Alternative Name (SAN) extension of a short-lived X.509 certificate (**X.509 SVID**).

SPIRE implements that standard through a two-phase attestation chain so neither a rogue pod nor an unverified VM can mint someone else's certificate:

```text
                       ┌──────────────────────────────────┐
                       │          SPIRE Server            │
                       │  (Issues Intermediate CA / SVIDs)│
                       └────────────────▲─────────────────┘
                                        │ 1. Node Attestation (AWS IID / GCP OIDC / PSAT)
                                        │    + Batched SVID Signing
                       ┌────────────────┴─────────────────┐
                       │       SPIRE Agent (DaemonSet)    │
                       │  Queries Kubelet + Kernel cgroup │
                       └────────────────▲─────────────────┘
                                        │ 2. Workload API (/run/spire/sockets/agent.sock)
                                        │    SO_PEERCRED (PID/UID) + Envoy SDS Stream
                       ┌────────────────┴─────────────────┐
                       │   Pod (App + Envoy Sidecar)      │
                       │   Memory-only ECDSA P-256 SVID   │
                       └────────────────┬─────────────────┘
                                        │ 3. TLS 1.3 mTLS (SAN URI verification)
                                        ▼
                               Peer Envoy Sidecar
```

1. **Node Attestation:** When a SPIRE Agent boots on a worker node, it proves the node itself belongs to the cluster using platform evidence—such as an AWS Instance Identity Document signed by EC2 metadata, a GCP shielded VM OIDC token, a hardware TPM quote, or a projected Kubernetes ServiceAccount Token (`k8s_psat`). Once verified, the Agent receives its own node SVID and authority to request workload certificates scoped to that node.
2. **Workload Attestation:** When an Envoy sidecar (or SPIFFE-native app) connects to `/run/spire/sockets/agent.sock` over a Unix domain socket, the SPIRE Agent inspects `SO_PEERCRED` to obtain the caller's real kernel PID and UID—something a containerized process cannot spoof across the socket boundary. The Agent maps that PID through `/proc/<pid>/cgroup` and the local Kubelet API to extract exact selectors (`k8s:ns:payments`, `k8s:sa:checkout-svc`, pod UID, container image digest), generates an ECDSA P-256 keypair in memory, gets the CSR signed by SPIRE Server, and pushes the SVID over Envoy's **Secret Discovery Service (SDS)** without ever writing private keys to disk.

By default, SPIRE Agents begin renewing each SVID at roughly **50% of its TTL** (for example, at 30 minutes on a 1-hour certificate) and stream updated `TlsCertificate` and `CertificateValidationContext` bundles atomically over the SDS gRPC channel. Envoy swaps active TLS contexts in memory without tearing down established HTTP/2 connections, giving operators a 30-minute runway to catch a control-plane or database outage before any workload certificate actually expires.

Note the boundary between **X.509 SVIDs** and **JWT SVIDs** as well: use X.509 SVIDs for all direct service-to-service mTLS because the TLS handshake proves live possession of the private key. Reserve JWT SVIDs for Layer-7 HTTP hops through non-mTLS intermediaries or federated cloud IAM exchanges (such as AWS `AssumeRoleWithWebIdentity`), and keep JWT `aud` (audience) claims narrowly scoped since bearer JWTs lack proof-of-possession if leaked from a downstream header.

---

## Mesh Misconfigurations That Quietly Break Zero Trust

Even clusters running SPIRE and Istio frequently leave gaps that allow lateral movement:

- **Leaving `PeerAuthentication` in `PERMISSIVE` mode:** Teams enable `PERMISSIVE` during rollout so legacy callers don't break, then forget to flip to `STRICT`. Any compromised pod outside the mesh simply connects directly to the target container port in plaintext and bypasses mTLS altogether.
- **Over-broad `ClusterSPIFFEID` selectors:** Matching only `namespaceSelector` lets *any* pod in that namespace—including debug shells or cronjobs—obtain the same privileged SVID. Bind both `podSelector` and `workloadSelectorTemplates` (`k8s:ns`, `k8s:sa`).
- **Multi-day SVID TTLs:** Certificate revocation lists (CRLs) and OCSP responders add fragile latency inside high-churn clusters. Keep X.509 SVID lifetimes between **15 and 60 minutes** so stolen keys self-expire rapidly without revocation infrastructure.
- **Authorizing on HTTP headers instead of `source.principal`:** Checking `X-Service-Name` or trusting `X-Forwarded-Client-Cert` (XFCC) from untrusted edges lets callers forge service identities. Configure ingress Envoy listeners with `SANITIZE_SET` (never `APPEND_FORWARD` from untrusted networks) so external clients cannot inject synthetic XFCC headers, and bind mesh policy strictly to the authenticated TLS peer URI.
- **Unscoped trust-domain federation and CA rotation gaps:** When federating staging and production SPIRE trust bundles, explicitly restrict which remote SPIFFE IDs an `AuthorizationPolicy` accepts—otherwise trusting a staging CA bundle lets staging workloads impersonate prod services if principal rules omit the trust domain. During root CA rotation, always publish the new CA into every workload's `TrustBundle` for at least one full SVID TTL *before* activating it for signing, and verify NTP clock synchronization across nodes so `notBefore` skew never breaks fresh handshakes.

---

## Production Pattern: Scoped SVIDs & Strict Istio Policy

The manifests below pair a tightly scoped **SPIRE `ClusterSPIFFEID`** with namespace-wide **`STRICT` mTLS** and a principal-bound **`AuthorizationPolicy`** for a billing service. Every authorization decision reads the cryptographic SAN URI negotiated during the TLS 1.3 handshake:

```yaml
# 1. Mint a workload-specific SPIFFE ID via SPIRE Controller Manager
apiVersion: spire.spiffe.io/v1alpha1
kind: ClusterSPIFFEID
metadata:
  name: checkout-to-ledger-svid
spec:
  spiffeIDTemplate: "spiffe://prod.mesh/ns/{{ .PodMeta.Namespace }}/sa/{{ .PodSpec.ServiceAccountName }}"
  podSelector:
    matchLabels:
      app.kubernetes.io/part-of: payments-core
  namespaceSelector:
    matchLabels:
      mesh-enrolled: "true"
  workloadSelectorTemplates:
    - "k8s:ns:{{ .PodMeta.Namespace }}"
    - "k8s:sa:{{ .PodSpec.ServiceAccountName }}"
  x509SVIDTTL: "1h"
---
# 2. Enforce strict mutual TLS across the payments namespace (zero plaintext fallback)
apiVersion: security.istio.io/v1
kind: PeerAuthentication
metadata:
  name: payments-strict-mtls
  namespace: payments
spec:
  mtls:
    mode: STRICT
---
# 3. Allow ONLY the cryptographically attested checkout SVID to invoke /v1/charges
apiVersion: security.istio.io/v1
kind: AuthorizationPolicy
metadata:
  name: ledger-allow-checkout-only
  namespace: payments
spec:
  selector:
    matchLabels:
      app: ledger-api
  action: ALLOW
  rules:
    - from:
        - source:
            principals: ["prod.mesh/ns/payments/sa/checkout-svc"]
      to:
        - operation:
            methods: ["POST"]
            paths: ["/v1/charges"]
```

Notice that Istio's `principals` field omits the `spiffe://` scheme prefix (`<trust-domain>/ns/<ns>/sa/<sa>`). Including the scheme silently fails to match in Envoy RBAC filters—a common gotcha when migrating policies from raw Envoy configs.

---

## Verifying Handshakes, Rotation & Control-Plane Telemetry

YAML applying cleanly proves nothing about live enforcement. Always verify three layers on a running cluster: the Workload API socket output, a negative TLS handshake test, and Envoy's active SDS certificate store.

First, inspect the issued SVID directly through the SPIRE Agent socket (never leave exported keys on disk after testing):

```bash
# Query the SPIRE Agent Workload API inside a debug-authorized pod shell
spire-agent api fetch x509 -socketPath /run/spire/sockets/agent.sock -write /tmp/svid-check
openssl x509 -in /tmp/svid-check/svid.0.pem -noout -subject -issuer -dates -ext subjectAltName
rm -rf /tmp/svid-check

# Output:
# subject=O = SPIRE, C = US
# issuer=CN = prod.mesh-intermediate-ca
# notBefore=Aug 23 08:15:00 2026 GMT
# notAfter=Aug 23 09:15:00 2026 GMT
# X509v3 Subject Alternative Name:
#     URI:spiffe://prod.mesh/ns/payments/sa/checkout-svc
```

Next, dial the target sidecar listener *without* a client certificate to prove `STRICT` mode terminates unauthenticated TLS clients immediately, and inspect Envoy's live secret state with `istioctl`:

```bash
# 1. Confirm STRICT mTLS rejects clients lacking a trusted SVID
openssl s_client -connect ledger-api.payments.svc.cluster.local:8443 -servername ledger-api </dev/null 2>&1 | grep -E "Verify return|Acceptable client|alert"

# Output:
# Acceptable client certificate CA names
# O = SPIRE, C = US
# SSL3 alert read:fatal:bad certificate

# 2. Verify Envoy received the fresh SDS certificate in memory
istioctl proxy-config secret deploy/ledger-api -n payments
```

Because short-lived SVIDs expire quickly by design, rotation outages become cluster-wide outages if unmonitored. Alert at 50% TTL on Envoy certificate expiry, and also monitor SPIRE Server/Agent metrics for bursts of failed node or workload attestations (`spire_server_node_attest_errors_total`) that signal either broken cluster join tokens or an attacker probing the attestation endpoint:

```yaml
groups:
  - name: spiffe-svid-rotation
    rules:
      - alert: EnvoySvidExpiringSoon
        expr: (envoy_server_days_until_first_cert_expiring * 86400) < 1800
        for: 5m
        labels:
          severity: critical
        annotations:
          summary: "Workload SVID on {{ $labels.pod }} has <30m TTL remaining; check SPIRE Agent SDS stream."
```

---

## Hardening & Rollout Checklist

- **Enforce `STRICT` mTLS namespace-wide:** Burn down `PERMISSIVE` exceptions on a fixed schedule and verify rejection with `openssl s_client` from an unenrolled pod.
- **Keep private keys off persistent disk:** Stream SVIDs over SDS Unix sockets backed by memory-only buffers (`tmpfs` if any wrapper file is required).
- **Hold SVID TTLs at 15–60 minutes:** Short lifetimes contain credential theft without maintaining brittle CRL distribution.
- **Sanitize `X-Forwarded-Client-Cert` at ingress:** Strip client-supplied XFCC headers at the edge so external callers cannot spoof internal mesh identities.
- **Scope `AuthorizationPolicy` tightly:** Deny wildcard principals (`*`) and pair exact `trust-domain/ns/sa` principals with explicit HTTP methods and paths.

**Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/behemoth/sui.gif)
