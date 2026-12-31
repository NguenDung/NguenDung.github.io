---
title: "Cloud CTF — Cloud Incident Response: Instance Isolation & Forensic Snapshots"
description: "Containing compromised cloud workloads without destroying volatile forensic evidence — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-05-10"
slug: "cloudctf-cloud-ir-snapshotting-and-containment"
category: "Forensics"
series: "cloudctf"
seriesOrder: 10
difficulty: "Intermediate"
tags: ["cloudctf", "forensics", "aws", "blue-team"]
officialUrl: "https://flaws.cloud/"
featured: false
comments: true
readingTime: 4
---

Yahallo~ **SuiiKawaii** here! 💙☄️ When an EC2 instance triggers a GuardDuty cryptominer or credential-exfiltration alert, the worst instinct is hitting **Terminate** or **Reboot**. One click wipes RAM, active C2 sockets, and deleted-but-open binaries in `/proc`. Let's walk through a disciplined cloud Incident Response (IR) workflow that contains the blast radius while keeping forensic artifacts intact.

![Suisei Intro](/assets/images/picoctf/suisei-6.gif)

---

## Incident Scenario & Order of Volatility in the Cloud

In cloud forensics, **Order of Volatility** dictates what disappears fastest:

1. **Network flow metadata & active sockets** (VPC Flow Logs, `conntrack`, established TCP sessions)
2. **Volatile RAM & `/proc` descriptors** (in-memory payloads, decrypted SSH keys, unlinked executables)
3. **IAM temporary STS sessions** (valid until `Expiration`, even after an instance is isolated)
4. **EBS block storage** (filesystem metadata, journal, unallocated blocks)

Notice an important AWS nuance: **stopping** an EC2 instance does not release the attached EBS volume, **but it wipes physical RAM** and clears **Instance Store (ephemeral NVMe)** volumes permanently. If you need memory forensics, capture RAM *before* stopping or snapshotting.

---

## Step 1: Network & IAM Containment Without Rebooting

First, cut C2 egress and lateral movement by swapping the instance's Security Group to an empty **IR Quarantine Security Group** (zero inbound rules, zero outbound rules), and simultaneously invalidate any active IAM Role sessions issued prior to containment:

```bash
INSTANCE_ID="i-0a1b2c3d4e5f67890"
VPC_ID=$(aws ec2 describe-instances --instance-ids "$INSTANCE_ID" \
  --query 'Reservations[0].Instances[0].VpcId' --output text)

# 1. Create a zero-ingress, zero-egress containment Security Group
QUARANTINE_SG=$(aws ec2 create-security-group \
  --group-name "ir-quarantine-${INSTANCE_ID}" \
  --description "IR containment SG - drop all traffic" \
  --vpc-id "$VPC_ID" --query 'GroupId' --output text)

# Remove default outbound allow-all rule from the new SG
aws ec2 revoke-security-group-egress \
  --group-id "$QUARANTINE_SG" \
  --ip-permissions '[{"IpProtocol":"-1","IpRanges":[{"CidrIp":"0.0.0.0/0"}]}]'

# 2. Isolate the compromised instance immediately without rebooting
aws ec2 modify-instance-attribute \
  --instance-id "$INSTANCE_ID" \
  --groups "$QUARANTINE_SG"

# 3. Disassociate the IAM instance profile AND revoke prior STS tokens via inline policy
aws ec2 describe-iam-instance-profile-associations \
  --filters "Name=instance-id,Values=${INSTANCE_ID}" \
  --query 'IamInstanceProfileAssociations[].AssociationId' --output text
```

Why do **both** disassociation and `aws:TokenIssueTime` revocation? Disassociating the profile stops *new* IMDS requests, while attaching an `AWSRevokeOlderSessions` inline policy to the underlying IAM role invalidates stolen STS credentials already exfiltrated off the host.

---

## Step 2: Capturing Volatile Memory and Chain-of-Custody Hashes

If SSM Session Manager or an out-of-band forensic jump host has pre-authorized local access (or before removing a dedicated IR bastion rule), acquire memory using Microsoft's **AVML** (Acquire Volatile Memory for Linux) and record volatile process indicators:

```bash
# Run on target via authorized IR tooling, writing to a dedicated forensic mount
mkdir -p /mnt/ir-capture
avml --compress /mnt/ir-capture/mem-${HOSTNAME}-$(date -u +%Y%m%dT%H%M%SZ).lime.compressed

# Preserve volatile network and deleted-binary process artifacts
ss -tunap > /mnt/ir-capture/sockets.txt
ls -la /proc/*/exe 2>/dev/null | grep '(deleted)' > /mnt/ir-capture/deleted_exes.txt

# Generate cryptographic integrity manifest immediately
sha256sum /mnt/ir-capture/* > /mnt/ir-capture/SHA256SUMS
```

Recording SHA-256 hashes at acquisition time establishes chain of custody before any analyst runs `volatility3` or `strings` against the image.

---

## Step 3: Cross-Account EBS Snapshots & Read-Only Forensic Mounting

Never analyze an original evidence disk. Snapshot every attached EBS volume, copy the encrypted snapshot into a **dedicated Security/IR Forensics AWS Account** (protecting it from tampering in the compromised account), and spawn a clean analysis volume in the IR account:

```bash
# Enumerate all EBS volumes attached to the compromised instance
VOL_IDS=$(aws ec2 describe-instances --instance-ids "$INSTANCE_ID" \
  --query 'Reservations[0].Instances[0].BlockDeviceMappings[].Ebs.VolumeId' --output text)

for VOL in $VOL_IDS; do
  aws ec2 create-snapshot \
    --volume-id "$VOL" \
    --description "IR Evidence ${INSTANCE_ID} (${VOL})" \
    --tag-specifications "ResourceType=snapshot,Tags=[{Key=IncidentID,Value=INC-2025-0510},{Key=SourceInstance,Value=${INSTANCE_ID}}]"
done
```

On the isolated forensic workstation inside the IR account, attach the cloned volume and mount it **strictly read-only without replaying the filesystem journal** (`noload` for ext4, `norecovery` for XFS), preventing the kernel from modifying metadata on dirty blocks:

```bash
# Inspect partition layout and filesystem type first
lsblk -f /dev/nvme1n1

# Mount ext4 evidence strictly read-only without journal replay
mkdir -p /mnt/evidence
mount -t ext4 -o ro,noexec,nodev,nosuid,noload /dev/nvme1n1p1 /mnt/evidence

# (For XFS filesystems, use: mount -t xfs -o ro,noexec,nodev,nosuid,norecovery /dev/nvme1n1p1 /mnt/evidence)
```

---

## Post-Containment Telemetry & IR Readiness

While disk timelines (`fls`/`mactime`) run in the IR account, pivot to CloudTrail using `aws:SourceIp` or the compromised role session name to trace every API call made before containment:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "RevokeCompromisedRoleSessionsBeforeCutoff",
      "Effect": "Deny",
      "Action": "*",
      "Resource": "*",
      "Condition": {
        "DateLessThan": {
          "aws:TokenIssueTime": "2025-05-10T08:45:00Z"
        }
      }
    }
  ]
}
```

Pre-building the IR Forensics account, cross-account KMS snapshot sharing keys, and automated containment Lambda/SSM runbooks ahead of an incident turns a chaotic panic into a repeatable 5-minute capture workflow.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
