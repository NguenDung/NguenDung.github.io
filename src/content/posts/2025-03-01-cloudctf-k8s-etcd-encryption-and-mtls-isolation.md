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
readingTime: 7
---

Kubernetes RBAC, Admission Controllers, and API audit logs all share one blind spot: they only govern requests passing through `kube-apiserver` on port `6443`. Every `Secret`, `ConfigMap`, `ServiceAccount` token, and `ClusterRoleBinding` actually lives behind the API server inside **etcd**'s BoltDB file (`member/snap/db`). Reach port `2379` directly—or pull an unencrypted volume snapshot—and every cluster-wide RBAC guardrail vanishes.

![Suisei Intro](/assets/images/picoctf/suisei-4.gif)

---

## Inside BoltDB: Why Kubernetes Secrets Default to Plaintext

`etcd` stores cluster state using `bbolt`, an MVCC B+tree key-value engine backed by memory-mapped pages on disk. By default, when `kube-apiserver` writes a `Secret` to `/registry/secrets/<namespace>/<name>`, it serializes the object into Kubernetes' binary protobuf format (`k8s\x00...`) with the raw secret bytes stored unencrypted inside the value payload. Base64 encoding happens purely in the YAML/JSON API representation; at the storage layer, database passwords, private keys, and signed bootstrap tokens sit in readable memory and disk pages.

Two independent boundaries protect that store in a self-managed cluster:

```text
  [ Worker / External ] --X (blocked by firewall + dedicated etcd CA)
                               |
  [ kube-apiserver ] ----(mTLS :2379)----> [ etcd member 1 ] <---(Peer mTLS :2380)---> [ etcd member 2 ]
         |                                         |
         | (gRPC over Unix socket)                 v
         v                                 [ member/snap/db ]
  [ KMS v2 Plugin ] <---> [ Cloud KMS / HSM ]   (k8s:enc:kms:v2:...)
```

If either boundary fails—port `2379` accepts clients signed by the wrong CA, or objects lack envelope encryption—a single compromised host or snapshot exposes the entire cluster.

---

## Auditing Exposed Sockets, Shared CAs, and Unencrypted Keys

On a control-plane node in an authorized lab, check which interfaces `etcd` binds to, inspect the active PKI trust chain, and verify what the raw key value actually looks like in storage:

```bash
# 1. Inspect bound interfaces on client (2379) and peer (2380) ports
ss -tulpn | grep -E '2379|2380'

# 2. Verify etcd uses its own dedicated CA rather than the general kube client CA
openssl x509 -in /etc/kubernetes/pki/etcd/server.crt -noout -subject -issuer
openssl x509 -in /etc/kubernetes/pki/etcd/ca.crt -noout -subject -fingerprint -sha256
openssl x509 -in /etc/kubernetes/pki/ca.crt -noout -subject -fingerprint -sha256

# 3. Check raw stored bytes for a Secret in etcd (bypassing kube-apiserver)
ETCDCTL_API=3 etcdctl \
  --endpoints=https://127.0.0.1:2379 \
  --cacert=/etc/kubernetes/pki/etcd/ca.crt \
  --cert=/etc/kubernetes/pki/etcd/server.crt \
  --key=/etc/kubernetes/pki/etcd/server.key \
  get /registry/secrets/default/app-db-secret --print-value-only | head -c 160 | strings
```

Two common Cloud CTF misconfigurations show up immediately here:

- **Shared CA trust:** If `--trusted-ca-file` points to `/etc/kubernetes/pki/ca.crt` instead of `/etc/kubernetes/pki/etcd/ca.crt`, any certificate signed by the cluster CA (and when `--client-cert-auth=true` checks validity without strict CN/OU filtering, potentially even node or user client certs) can authenticate to etcd.
- **Plaintext protobuf prefix:** If the `etcdctl get` output begins with `k8s` followed by readable field names like `Opaque` or raw database strings instead of `k8s:enc:`, secrets are sitting unencrypted in BoltDB.

---

## Locking Down Client (`2379`) and Peer (`2380`) mTLS

Hardening `etcd` transport requires strict mutual TLS on both client and Raft peer channels, combined with host-level packet filtering so worker nodes never even complete a TCP handshake to `2379`:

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

Notice `--auto-tls=false` and `--peer-auto-tls=false`. Leaving either enabled lets etcd generate self-signed certificates when certs are missing, bypassing CA verification. Also avoid binding `--listen-client-urls` to `0.0.0.0:2379`; bind explicitly to loopback and the private control-plane IP, then enforce host firewall / security group rules allowing `2379` exclusively from `kube-apiserver` nodes and `2380` exclusively between etcd peers:

```bash
# Isolate etcd client port 2379 to loopback and API server nodes only
iptables -A INPUT -p tcp --dport 2379 -s 127.0.0.1 -j ACCEPT
iptables -A INPUT -p tcp --dport 2379 -s 10.20.0.10/32 -j ACCEPT  # apiserver-01
iptables -A INPUT -p tcp --dport 2379 -s 10.20.0.11/32 -j ACCEPT  # apiserver-02
iptables -A INPUT -p tcp --dport 2379 -j DROP

# Isolate Raft peer port 2380 strictly to peer etcd members
iptables -A INPUT -p tcp --dport 2380 -s 10.20.0.10/32 -j ACCEPT
iptables -A INPUT -p tcp --dport 2380 -s 10.20.0.11/32 -j ACCEPT
iptables -A INPUT -p tcp --dport 2380 -j DROP
```

And check file permissions on `/var/lib/etcd` (`chmod 700`) and `/etc/kubernetes/pki/etcd/*.key` (`chmod 600`) so unprivileged local accounts or read-only host mounts cannot copy the raw database or private keys.

---

## KMS v2 Envelope Encryption Mechanics

Earlier Kubernetes clusters relied on `aescbc` inside `EncryptionConfiguration`. While simple, `aescbc` stores the raw 256-bit symmetric key in plaintext right inside `/etc/kubernetes/enc/encryption-config.yaml` on the control-plane filesystem—meaning an attacker who steals a node disk snapshot gets both the ciphertext and the decryption key together.

Kubernetes **KMS v2** (`apiVersion: v2`, stable since Kubernetes v1.29) solves both key custody and the performance bottlenecks of KMS v1 using **envelope encryption** with local Data Encryption Key (DEK) generation:

1. On startup (and periodically when `KeyID` changes in the KMS plugin `Status` response), `kube-apiserver` generates a fresh random 256-bit **DEK** in memory.
2. `kube-apiserver` sends that DEK over a local Unix domain socket (`unix:///var/run/kmsplugin/socket.sock`) to the KMS v2 gRPC plugin, which calls Cloud KMS or an HSM to wrap the DEK with a remote **Key Encryption Key (KEK)** that never touches the node disk.
3. For individual `Secret` writes, `kube-apiserver` encrypts the serialized object locally using **AES-GCM** with the cached DEK and a random nonce, then stores the resulting `k8s:enc:kms:v2:<provider-name>:<protobuf>` envelope (containing the ciphertext, encrypted DEK, `key_id`, and `annotations`) in etcd.

Because `kube-apiserver` reuses the wrapped DEK locally across writes instead of invoking a remote Cloud KMS `Encrypt` RPC for every single Secret, KMS v2 eliminates KMS API throttling during cluster restarts and supports deterministic key rotation without re-encrypting every Secret synchronously at boot.

Inside etcd, the stored value begins with the ASCII header `k8s:enc:kms:v2:<provider-name>:`, followed by a serialized `EncryptedObject` protobuf containing four critical fields: `encryptedData` (the AES-GCM ciphertext of the Kubernetes object), `keyID` (the Cloud KMS key version identifier returned by the plugin), `encryptedDEK` (the wrapped 256-bit DEK), and `annotations` (optional authenticated metadata bound into the AES-GCM Additional Authenticated Data). Binding `keyID` and `annotations` into AEAD prevents an attacker who has partial etcd write access from swapping ciphertexts or tampering with key metadata without invalidating the GCM authentication tag.

Configure `/etc/kubernetes/enc/encryption-config.yaml` and pass `--encryption-provider-config=/etc/kubernetes/enc/encryption-config.yaml` (and optionally `--encryption-provider-config-automatic-reload=true`) to `kube-apiserver`:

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

Provider order dictates behavior: Kubernetes always encrypts **new writes** using the **first** provider (`kms`), while walking down the list (`identity: {}`) during reads so pre-existing unencrypted records remain readable during migration.

---

## Re-Encryption, BoltDB Freelist Leakage, and HA Gotchas

Enabling `EncryptionConfiguration` only encrypts objects written *after* the API server reloads. Old secrets remain plaintext until rewritten, and there is a subtle storage catch even after you rewrite them:

```bash
# 1. Force kube-apiserver to rewrite every Secret through the KMS v2 provider
kubectl get secrets --all-namespaces -o json | kubectl replace -f -

# 2. Verify the active key revision now starts with the KMS v2 envelope header
ETCDCTL_API=3 etcdctl \
  --endpoints=https://127.0.0.1:2379 \
  --cacert=/etc/kubernetes/pki/etcd/ca.crt \
  --cert=/etc/kubernetes/pki/etcd/server.crt \
  --key=/etc/kubernetes/pki/etcd/server.key \
  get /registry/secrets/default/app-db-secret --print-value-only | head -c 100
# Output begins with: k8s:enc:kms:v2:aws-kms-provider:...
```

Here is the trap many teams miss: **rewriting a Secret in etcd creates a new MVCC revision without immediately erasing the old plaintext revision from `member/snap/db`!** Until etcd compacts historical revisions and defragments BoltDB's freelist, `strings /var/lib/etcd/member/snap/db` can still leak old secret payloads. After confirming all objects are rewritten, compact and defragment one member at a time (watching cluster health carefully, as `defrag` blocks writes briefly on that member):

```bash
REV=$(ETCDCTL_API=3 etcdctl \
  --endpoints=https://127.0.0.1:2379 \
  --cacert=/etc/kubernetes/pki/etcd/ca.crt \
  --cert=/etc/kubernetes/pki/etcd/server.crt \
  --key=/etc/kubernetes/pki/etcd/server.key \
  endpoint status --write-out=json | jq '.[0].Status.header.revision')

ETCDCTL_API=3 etcdctl \
  --endpoints=https://127.0.0.1:2379 \
  --cacert=/etc/kubernetes/pki/etcd/ca.crt \
  --cert=/etc/kubernetes/pki/etcd/server.crt \
  --key=/etc/kubernetes/pki/etcd/server.key \
  compact "$REV"

ETCDCTL_API=3 etcdctl \
  --endpoints=https://127.0.0.1:2379 \
  --cacert=/etc/kubernetes/pki/etcd/ca.crt \
  --cert=/etc/kubernetes/pki/etcd/server.crt \
  --key=/etc/kubernetes/pki/etcd/server.key \
  defrag
```

Watch out for two HA failure modes as well:

- **Uneven multi-master rollout:** On a 3-node control plane, if `apiserver-01` starts encrypting with `kms: v2` before `apiserver-02` has the `kms` provider configured, `apiserver-02` fails to read those Secrets (`no matching key was found`). Always deploy the `kms` provider as a *second* entry (after `identity: {}`) across all API servers first, verify every node sees the KMS socket, and only then promote `kms` to position 1.
- **KMS socket outage on restart:** If the KMS daemon pod or systemd service is down when `kube-apiserver` boots, API server startup or Secret reads stall until `timeout: 3s` expires. Run the KMS v2 plugin as a systemd unit or static pod with strict health monitoring on every control-plane node.

---

## Snapshot Hygiene & Detection Signals

- **Encrypt off-cluster backups:** Even with KMS v2 active, `etcdctl snapshot save` captures cluster topology, `ConfigMaps`, and RBAC state—encrypt snapshots before shipping them to S3 or GCS, and lock down bucket policies to the backup role alone.
- **Monitor `etcd` client anomalies and KMS calls:** Alert on Cloud KMS `Decrypt` errors or sudden `Encrypt` spikes from unexpected IAM principals, and audit host firewall drops on TCP `2379`/`2380` to catch lateral port-scanning early.
- **Remove `identity: {}` only after verification:** Once every Secret and ConfigMap in etcd carries the `k8s:enc:kms:v2:` prefix and historical revisions are compacted, removing `identity: {}` prevents accidental unencrypted fallback writes.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/leviathan/sui.gif)
