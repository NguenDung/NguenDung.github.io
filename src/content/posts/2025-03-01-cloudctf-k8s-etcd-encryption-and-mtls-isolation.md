---
title: "Cloud CTF — Securing Kubernetes etcd: Peer mTLS & KMS v2 Envelope Encryption"
description: "Restricting etcd port 2379 strictly to API servers and enabling KMS encryption — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-04-23"
slug: "cloudctf-k8s-etcd-encryption-and-mtls-isolation"
category: "Linux"
series: "cloudctf"
seriesOrder: 7
difficulty: "Advanced"
tags: ["cloudctf", "kubernetes", "cloud-security", "crypto"]
officialUrl: "https://flaws.cloud/"
featured: false
comments: true
readingTime: 4
---

Yahallo~ **SuiiKawaii** here! 💙☄️ In Kubernetes, RBAC only guards the front door (`kube-apiserver`). Everything behind that door — Secrets, ServiceAccount tokens, ConfigMaps, and ClusterRoleBindings — lives inside **etcd**. If port `2379` is reachable without strict mTLS or if secrets sit in plaintext inside BoltDB (`member/snap/db`), cluster isolation collapses immediately. Let's harden etcd transport and storage encryption properly.

![Suisei Intro](/assets/images/advice/book.gif)

---

## Threat Model: Why etcd Owns the Cluster

`etcd` is the single source of truth for the Kubernetes control plane. Any principal capable of reading `/registry/secrets/` directly from etcd (over TCP `2379` or from an unencrypted snapshot/disk backup) bypasses Kubernetes RBAC, Admission Controllers, and API audit logs entirely.

Two distinct attack surfaces appear repeatedly in self-managed clusters and Cloud CTF labs:

1. **Unauthenticated or overly broad client/peer TLS:** Binding `--listen-client-urls` to `0.0.0.0:2379`, leaving `--client-cert-auth=false`, or sharing the general Kubernetes CA (`--trusted-ca-file=/etc/kubernetes/pki/ca.crt`) instead of a dedicated etcd CA allows compromised worker nodes or client certificates to query etcd directly.
2. **Base64-only Secrets at rest:** By default, Kubernetes stores `Secret` objects base64-encoded inside etcd's `db` file — trivial encoding, not encryption. Anyone with read access to backups or control-plane snapshots can extract every database password and TLS private key in seconds.

---

## Diagnosing Exposed Client Ports and Plaintext Secrets

On a control-plane node in an authorized lab, check the listening sockets and inspect the static pod flags in `/etc/kubernetes/manifests/etcd.yaml`:

```bash
# 1. Check which interface etcd binds to on ports 2379 (client) and 2380 (peer)
ss -tulpn | grep -E '2379|2380'

# 2. Verify whether plaintext secrets are readable in etcd storage
ETCDCTL_API=3 etcdctl \
  --endpoints=https://127.0.0.1:2379 \
  --cacert=/etc/kubernetes/pki/etcd/ca.crt \
  --cert=/etc/kubernetes/pki/etcd/server.crt \
  --key=/etc/kubernetes/pki/etcd/server.key \
  get /registry/secrets/default/app-db-secret | strings | head -n 8
```

If the `get` output prints `k8s` followed by readable field names (`Opaque`, `password`, or raw connection strings), **encryption at rest is not active** on `/registry/secrets`.

---

## Enforcing Strict Client & Peer mTLS on Ports 2379/2380

Hardening etcd transport requires both cryptographic authentication and host-level network isolation:

```yaml
# Excerpt from /etc/kubernetes/manifests/etcd.yaml
spec:
  containers:
    - name: etcd
      command:
        - etcd
        - --name=ctrl-01
        - --listen-client-urls=https://127.0.0.1:2379,https://10.20.0.10:2379
        - --advertise-client-urls=https://10.20.0.10:2379
        - --listen-peer-urls=https://10.20.0.10:2380
        - --initial-advertise-peer-urls=https://10.20.0.10:2380
        - --client-cert-auth=true
        - --trusted-ca-file=/etc/kubernetes/pki/etcd/ca.crt
        - --cert-file=/etc/kubernetes/pki/etcd/server.crt
        - --key-file=/etc/kubernetes/pki/etcd/server.key
        - --peer-client-cert-auth=true
        - --peer-trusted-ca-file=/etc/kubernetes/pki/etcd/ca.crt
        - --peer-cert-file=/etc/kubernetes/pki/etcd/peer.crt
        - --peer-key-file=/etc/kubernetes/pki/etcd/peer.key
        - --auto-tls=false
        - --peer-auto-tls=false
        - --cipher-suites=TLS_ECDHE_RSA_WITH_AES_128_GCM_SHA256,TLS_ECDHE_RSA_WITH_AES_256_GCM_SHA384
```

Equally important: restrict TCP `2379` at the host firewall / security group so **only** the `kube-apiserver` nodes (and `127.0.0.1` for local health checks) can initiate connections, and restrict `2380` exclusively to peer etcd members:

```bash
# Example nftables/iptables host rule isolating etcd client port 2379
iptables -A INPUT -p tcp --dport 2379 -s 127.0.0.1 -j ACCEPT
iptables -A INPUT -p tcp --dport 2379 -s 10.20.0.10/32 -j ACCEPT  # apiserver-01
iptables -A INPUT -p tcp --dport 2379 -s 10.20.0.11/32 -j ACCEPT  # apiserver-02
iptables -A INPUT -p tcp --dport 2379 -j DROP
```

Never enable `--auto-tls=true` in production; self-signed ephemeral certificates bypass CA validation. And keep the etcd CA (`/etc/kubernetes/pki/etcd/ca.crt`) strictly separate from the Kubernetes client CA so compromised kubelet or user certs cannot authenticate to etcd.

---

## Configuring KMS v2 Envelope Encryption

In older clusters, teams used `aescbc` inside `EncryptionConfiguration`, which stores the raw symmetric key in plaintext on disk next to the API server manifest. Kubernetes **KMS v2** (`apiVersion: v2`, stable since Kubernetes 1.29) solves this using envelope encryption:

- `kube-apiserver` generates a unique local **Data Encryption Key (DEK)** per secret using AES-GCM (or AES-CBC) and caches DEKs securely in memory.
- The external KMS plugin communicates over a local Unix domain socket (`unix:///var/run/kmsplugin/socket.sock`) to wrap the DEK using a cloud KMS or HSM **Key Encryption Key (KEK)** that never touches the node's filesystem.

Configure `/etc/kubernetes/enc/encryption-config.yaml` and pass `--encryption-provider-config=/etc/kubernetes/enc/encryption-config.yaml` to `kube-apiserver`:

```yaml
apiVersion: apiserver.config.k8s.io/v1
kind: EncryptionConfiguration
resources:
  - resources:
      - secrets
      - configmaps
    providers:
      - kms:
          apiVersion: v2
          name: aws-kms-provider
          endpoint: unix:///var/run/kmsplugin/socket.sock
          timeout: 3s
      - identity: {}
```

**Provider ordering is critical:** Kubernetes encrypts new writes using the **first** provider in the list (`kms`), while `identity: {}` sits second solely so the API server can still read legacy unencrypted records during migration. Once all existing secrets are rewritten, you can remove `identity: {}` if desired (keeping it only during phased upgrades).

---

## Re-Encrypting Existing Secrets & Audit Checks

Enabling `EncryptionConfiguration` only encrypts **newly created or updated** objects. To encrypt pre-existing Secrets in place, force a rewrite across all namespaces and verify the `k8s:enc:kms:v2:` header directly in etcd:

```bash
# 1. Re-encrypt all existing secrets through the updated kube-apiserver
kubectl get secrets --all-namespaces -o json | kubectl replace -f -

# 2. Confirm the stored payload now starts with the KMS v2 envelope prefix
ETCDCTL_API=3 etcdctl \
  --endpoints=https://127.0.0.1:2379 \
  --cacert=/etc/kubernetes/pki/etcd/ca.crt \
  --cert=/etc/kubernetes/pki/etcd/server.crt \
  --key=/etc/kubernetes/pki/etcd/server.key \
  get /registry/secrets/default/app-db-secret | head -c 120
# Output begins with: k8s:enc:kms:v2:aws-kms-provider:...
```

Always confirm all API servers share the identical `EncryptionConfiguration` before rotating keys, and encrypt automated etcd snapshots (`etcdctl snapshot save`) before shipping them to off-cluster object storage.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
