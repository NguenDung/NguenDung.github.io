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
readingTime: 6
---

A GuardDuty `UnauthorizedAccess:IAMUser/InstanceCredentialExfiltration.OutsideAWS` or `CryptoCurrency:EC2/BitcoinTool.B!DNS` alert lands in Slack, and the first instinct is often hitting **Stop** or **Terminate** in the EC2 console. One click later, `/proc` descriptors, unlinked ELF payloads, `conntrack` tables, and decrypted keys sitting in page cache are gone forever. Effective cloud Incident Response isolates the blast radius *first* and preserves volatile artifacts before touching disk state.

![Suisei Intro](/assets/images/markdown/suii.gif)

---

## Cloud Order of Volatility and EC2 State Traps

In cloud forensics, **Order of Volatility** dictates the sequence of your first five minutes:

1. **VPC network flows & kernel socket tables:** Active C2 sessions, DNS queries, and `conntrack` entries disappear as soon as sockets time out or the kernel halts.
2. **Volatile RAM & `/proc` file descriptors:** In-memory payloads (`memfd_create`), environment variables, and unlinked executables (`/proc/<pid>/exe (deleted)`) vanish on reboot or stop.
3. **Ephemeral Instance Store NVMe disks:** Any `/dev/nvme*` instance-store volume is **wiped permanently** on `StopInstances` or `TerminateInstances`—only EBS volumes survive a stop.
4. **IAM STS temporary credentials:** Even after you detach an instance profile, previously issued IMDS credentials stay valid until their `Expiration` timestamp unless explicitly revoked via `aws:TokenIssueTime`.
5. **EBS block storage:** Persistent filesystem blocks, journals, and unallocated space.

```text
  [ Compromised Account ]                              [ Isolated IR Forensics Account ]
  EC2 Instance ---> Swap to Quarantine SG (0/0 drop)
       |-------> Disassociate Profile + Revoke STS
       |-------> AVML RAM + /proc capture (pre-stop)
       +-------> EBS CreateSnapshot ---> Share/Re-encrypt CMK ---> Clone Vol ---> mount (ro,noload)
```

---

## Live Containment Without Dropping Volatile State

Isolate the instance at the VPC Security Group boundary without rebooting the guest OS. Notice one subtle operational catch: `modify-instance-attribute --groups` replaces all attached Security Groups atomically. If your responders rely on **AWS Systems Manager (SSM) Session Manager** over VPC Interface Endpoints (`ssm`, `ssmmessages`, `ec2messages`) to pull RAM, dropping *every* egress rule immediately cuts off SSM too. Either capture via SSM before stripping the last `443` VPC-endpoint egress rule, or scope the quarantine SG solely to the internal IR endpoint ENIs until acquisition finishes:

```bash
INSTANCE_ID="i-0a1b2c3d4e5f67890"
VPC_ID=$(aws ec2 describe-instances --instance-ids "$INSTANCE_ID" \
  --query 'Reservations[0].Instances[0].VpcId' --output text)

# 1. Create an empty quarantine Security Group (no inbound, revoke default 0.0.0.0/0 egress)
QUARANTINE_SG=$(aws ec2 create-security-group \
  --group-name "ir-quarantine-${INSTANCE_ID}" \
  --description "IR containment SG - drop all traffic" \
  --vpc-id "$VPC_ID" --query 'GroupId' --output text)

aws ec2 revoke-security-group-egress \
  --group-id "$QUARANTINE_SG" \
  --ip-permissions '[{"IpProtocol":"-1","IpRanges":[{"CidrIp":"0.0.0.0/0"}]}]'

# 2. Swap Security Groups in place without stopping or rebooting the instance
aws ec2 modify-instance-attribute \
  --instance-id "$INSTANCE_ID" \
  --groups "$QUARANTINE_SG"

# 3. Look up and disassociate the IAM instance profile to stop new IMDS minting
ASSOC_ID=$(aws ec2 describe-iam-instance-profile-associations \
  --filters "Name=instance-id,Values=${INSTANCE_ID}" \
  --query 'IamInstanceProfileAssociations[0].AssociationId' --output text)
aws ec2 disassociate-iam-instance-profile --association-id "$ASSOC_ID"
```

Note that `modify-instance-attribute` cuts *new* flows immediately, while stateful Security Groups still track established flows briefly in some scenarios—and if the instance runs inside an **Auto Scaling Group (ASG)**, suspend `Launch`, `Terminate`, and `HealthCheck` processes (`aws autoscaling suspend-processes`) first, or the ASG will terminate the "unhealthy" quarantined box out from under you!

---

## Acquiring RAM and Volatile `/proc` Artifacts

Before stopping the instance, capture physical memory with Microsoft's **AVML** (Acquire Volatile Memory for Linux) and preserve live process/socket artifacts. Never write a 16 GB RAM dump onto the compromised root EBS volume if you still intend to run disk carving later—doing so overwrites unallocated deleted blocks. Instead, attach a clean temporary scratch EBS volume or stream directly to an isolated IR S3 bucket over a VPC Gateway Endpoint.

If a suspect process shows up in `/proc/<pid>/exe` marked `(deleted)`—or runs from an anonymous `memfd:` descriptor where the attacker deleted the ELF binary immediately after `execve`—you can still recover the exact in-memory executable directly from `/proc/<pid>/exe` (`cp /proc/<pid>/exe /mnt/ir-capture/pid_<pid>.bin`) before stopping the instance:

```bash
# Run on target via pre-staged IR tooling onto an attached clean scratch volume
mkdir -p /mnt/ir-capture
avml --compress /mnt/ir-capture/mem-${HOSTNAME}-$(date -u +%Y%m%dT%H%M%SZ).lime.compressed

# Capture volatile sockets, deleted-but-open binaries, and memory maps
ss -tunap > /mnt/ir-capture/sockets.txt
ls -la /proc/*/exe 2>/dev/null | grep '(deleted)' > /mnt/ir-capture/deleted_exes.txt
ps auxwwwf > /mnt/ir-capture/ps_tree.txt

# Seal evidence hashes immediately for chain of custody
sha256sum /mnt/ir-capture/* > /mnt/ir-capture/SHA256SUMS
```

Recording SHA-256 digests at acquisition time lets analysts verify integrity before loading the compressed LiME dump into `volatility3` or scanning `/proc` strings.

---

## Cross-Account Snapshots and Forensically Sound Mounting

Next, snapshot every attached EBS volume. Because AWS EBS snapshots are incremental and point-in-time at creation, you can snapshot a live volume cleanly, then copy it into a **dedicated Security/IR Forensics AWS Account** so an attacker with lingering credentials in the compromised account cannot delete or alter evidence:

```bash
VOL_IDS=$(aws ec2 describe-instances --instance-ids "$INSTANCE_ID" \
  --query 'Reservations[0].Instances[0].BlockDeviceMappings[].Ebs.VolumeId' --output text)

for VOL in $VOL_IDS; do
  aws ec2 create-snapshot \
    --volume-id "$VOL" \
    --description "IR Evidence ${INSTANCE_ID} (${VOL})" \
    --tag-specifications "ResourceType=snapshot,Tags=[{Key=IncidentID,Value=INC-2025-0510},{Key=SourceInstance,Value=${INSTANCE_ID}}]"
done
```

Two practical AWS nuances matter when moving snapshots cross-account:

1. **KMS-encrypted volumes cannot use default `aws/ebs` keys cross-account:** Snapshots encrypted with the AWS-managed `aws/ebs` key cannot be shared directly. Copy the snapshot inside the source account first while re-encrypting with a **customer-managed KMS key (CMK)** whose key policy grants `kms:CreateGrant` and `kms:Decrypt` to the IR Forensics account.
2. **Never mount an evidence clone with normal `mount -o ro`:** On a dirty filesystem snapshot taken from a live running VM, even `-o ro` replays the ext4 or XFS journal in memory/disk and alters inode state unless explicitly suppressed.
3. **EBS lazy-loading latency on fresh clones:** Volumes created from snapshots hydrate blocks asynchronously from S3 on first read. Running `fls`, `strings`, or full-disk antivirus scans immediately on a newly restored volume hits noticeable I/O latency unless you enable **EBS Fast Snapshot Restore (FSR)** or budget extra time for sequential block hydration.

On your isolated forensic workstation inside the IR account, verify the partition layout and mount with `noload` (ext4) or `norecovery` (XFS):

```bash
lsblk -f /dev/nvme1n1
mkdir -p /mnt/evidence

# ext4: strictly read-only, no execution, no journal replay
mount -t ext4 -o ro,noexec,nodev,nosuid,noload /dev/nvme1n1p1 /mnt/evidence

# XFS equivalent:
# mount -t xfs -o ro,noexec,nodev,nosuid,norecovery /dev/nvme1n1p1 /mnt/evidence
```

---

## Pivoting Into CloudTrail & Revoking Chained Sessions

Disassociating the instance profile blocks *future* IMDS calls, but any STS token exfiltrated before containment remains valid until expiration. Attach an inline `AWSRevokeOlderSessions` policy to the compromised IAM Role using `aws:TokenIssueTime`:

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

Watch the subtle IAM edge case here: **`aws:TokenIssueTime` evaluates the timestamp of the *current* session token.** If the attacker already used the instance's Role A credentials to call `sts:AssumeRole` into Role B before containment, Role B holds a *newer* session chain—so your CloudTrail pivot must inspect `LookupEvents` / Athena for `AssumeRole`, `GetFederationToken`, and `CreateAccessKey` initiated by Role A (`userIdentity.sessionContext.sessionIssuer.arn`), and apply the same cutoff policy to any downstream pivoted roles. Pair those CloudTrail queries with **VPC Flow Logs** filtered on the compromised ENI (`eni-...`) around the containment timestamp to confirm zero outbound bytes remain after the quarantine Security Group swap.

---

## Pre-Incident Readiness Checklist

- **Enforce IMDSv2 (`HttpTokens=required`, `HttpPutResponseHopLimit=1`):** Stops unauthenticated SSRF and container-hop metadata theft before an incident starts.
- **Pre-provision the IR Forensics account & CMK sharing:** Waiting until 2 AM to create cross-account KMS keys and forensic EC2 AMIs adds avoidable delay.
- **Automate ASG suspension + Quarantine SG via EventBridge:** Keep a tested SSM Automation or Lambda runbook ready so containment executes in seconds while preserving RAM and EBS state.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wink.gif)
