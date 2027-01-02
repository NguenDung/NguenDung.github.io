---
title: "Cloud CTF — flAWS Lv4: Auditing Public EBS Snapshots & Default KMS Encryption"
description: "Enabling account-wide EBS encryption by default and blocking public snapshot shares — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-03-20"
slug: "cloudctf-flaws-4-public-ebs-snapshots-and-encryption"
category: "Linux"
series: "cloudctf"
seriesOrder: 2
difficulty: "Intermediate"
tags: ["cloudctf", "cloud-security", "aws", "forensics"]
officialUrl: "https://flaws.cloud/"
featured: false
comments: true
readingTime: 6
---

Teams routinely lock down S3 buckets, yet leave unencrypted **EBS snapshots** marked public—effectively publishing a raw sector-by-sector copy of `/etc`, `~/.ssh`, and shell history to every AWS account on the planet without generating a single HTTP log on the original server. **flAWS Level 4** walks straight through that blind spot, and shows why enabling EBS encryption by default removes the failure mode entirely.

![Suisei Intro](/assets/images/maze/suipad.gif)

---

## Enumerating Unencrypted Snapshots and Mounting Safely

Once read-only credentials from earlier levels identify the target AWS Account ID via `aws sts get-caller-identity` (`975426262029` in the flAWS environment), querying `ec2 describe-snapshots` for snapshots owned by that account turns up an unencrypted snapshot. Under the hood, an EBS snapshot is an incremental, block-level backup stored inside AWS-managed S3 infrastructure; its `createVolumePermission` attribute controls which AWS accounts can call `ec2:CreateVolume` from those blocks. When `"Group": "all"` is present, *any* external AWS account in the same region can materialize a live block device from it:

```bash
# 1. Enumerate snapshots owned by the target account and inspect sharing attributes
$ aws ec2 describe-snapshots --owner-ids 975426262029 --region us-west-2 \
  --query 'Snapshots[*].[SnapshotId,Encrypted,VolumeSize,Description]' --output table

$ aws ec2 describe-snapshot-attribute \
  --snapshot-id snap-0b49342abd1bdcb89 \
  --attribute createVolumePermission \
  --region us-west-2
{
    "CreateVolumePermissions": [
        {
            "Group": "all"
        }
    ],
    "SnapshotId": "snap-0b49342abd1bdcb89"
}
```

From an isolated forensics VM in `us-west-2`, you create a volume from `snap-0b49342abd1bdcb89` in the **same Availability Zone** as your analysis instance (snapshots are regional, whereas EBS volumes are AZ-scoped), attach it as a secondary block device (for example `/dev/sdf`, which Nitro instances expose as `/dev/nvme1n1` or `/dev/xvdf`), and inspect the partition table with `lsblk` before mounting.

Always mount forensic volumes **read-only** with `noload` on ext4 filesystems—and add `nouuid` if you ever audit an XFS root snapshot whose filesystem UUID collides with your host:

```bash
# Inspect partition layout, then mount read-only without replaying the ext4 journal
$ lsblk -f /dev/xvdf
$ sudo mkdir -p /mnt/snap_audit
$ sudo mount -o ro,noload /dev/xvdf1 /mnt/snap_audit
$ ls -la /mnt/snap_audit/home/ubuntu/
$ sudo find /mnt/snap_audit -maxdepth 4 \( -name "*.env" -o -name "*credentials*" \) 2>/dev/null
```

Why does `noload` matter? Because an EBS snapshot taken from a running instance captures an unclean filesystem state with pending entries in the ext4 journal. A plain `-o ro` mount tries to replay that journal before mounting and fails on a read-only block device; `ro,noload` bypasses journal replay cleanly and keeps filesystem metadata untouched. In flAWS Level 4, `/home/ubuntu/setupNginx.sh` sits directly on disk containing plaintext HTTP basic-auth credentials—and in real incident reviews, `/root/.bash_history`, `/etc/shadow`, cloud-init user-data caches under `/var/lib/cloud/instance/`, and `~/.aws/credentials` are usually right next to it.

---

## How KMS Encryption Breaks the Public-Share Path

AWS enforces a hard control-plane boundary around encrypted block storage: **an EBS snapshot encrypted with a KMS key cannot be made public (`Group: all`)**. Restoring a KMS-encrypted snapshot requires clearing two separate authorization gates—EC2 must permit volume creation via `createVolumePermission`, and KMS must permit `kms:Decrypt` and `kms:CreateGrant` against the underlying key policy:

```text
  Unencrypted Snapshot
    └─► createVolumePermission: Group="all"  ──► ANY AWS account can CreateVolume / CopySnapshot

  KMS-Encrypted Snapshot
    ├─► AWS-managed key (alias/aws/ebs)      ──► Public AND cross-account sharing blocked
    └─► Customer-managed key (CMK)           ──► Public blocked; targeted share requires
                                                 BOTH CreateVolumePermission + KMS Key Policy
```

Three operational realities here catch engineers off guard:

1. **AWS-Managed vs. Customer-Managed Keys:** If a snapshot is encrypted with the default `alias/aws/ebs` key, you cannot edit its KMS key policy, so it cannot be shared even with a *trusted* partner or disaster-recovery account. If your workflows share AMIs or snapshots across accounts in your AWS Organization, configure a **Customer-Managed Key (CMK)** as your regional default.
2. **Making a Public Snapshot Private Does Not Claw Back Copies:** If an unencrypted snapshot was exposed as `Group: all` for even a few minutes, an external account could already have run `ec2 copy-snapshot` (even encrypting their own copy under their own KMS key). Removing `Group: all` afterward only stops *new* external restores—treat every credential on that disk as compromised and rotate immediately.
3. **Account-Level Encryption by Default:** Enabling `enable-ebs-encryption-by-default` per region forces every newly created EBS volume—and every snapshot taken from it—to be encrypted automatically, even if Terraform templates or developers omit `encrypted = true`:

```bash
# Enable EBS encryption by default across every opted-in region
for region in $(aws ec2 describe-regions --query 'Regions[*].RegionName' --output text); do
  aws ec2 enable-ebs-encryption-by-default --region "$region" >/dev/null
  echo "[+] EBS default encryption enabled in $region"
done

$ aws ec2 get-ebs-encryption-by-default --region us-west-2
{
    "EbsEncryptionByDefault": true
}
```

If your compliance baseline requires CMK rotation or cross-account KMS grants, bind the CMK explicitly with `aws ec2 modify-ebs-default-kms-key-id --kms-key-id <arn> --region <region>`.

---

## Hunting Legacy Exposure Across Regions

Turning on default encryption protects *future* volumes, but older unencrypted snapshots already sitting in your account stay shareable until you find and re-encrypt them. Use a paginated `boto3` sweep across all active regions—relying on a single unpaginated `describe_snapshots()` call will silently miss snapshots or time out in accounts with thousands of automated backups:

```python
import boto3

ec2_global = boto3.client("ec2")
regions = [r["RegionName"] for r in ec2_global.describe_regions()["Regions"]]

for region in regions:
    ec2 = boto3.client("ec2", region_name=region)
    paginator = ec2.get_paginator("describe_snapshots")
    for page in paginator.paginate(OwnerIds=["self"]):
        for snap in page["Snapshots"]:
            sid = snap["SnapshotId"]
            perms = ec2.describe_snapshot_attribute(
                SnapshotId=sid, Attribute="createVolumePermission"
            )["CreateVolumePermissions"]
            is_public = any(p.get("Group") == "all" for p in perms)
            if is_public or not snap["Encrypted"]:
                print(f"[{region}] {sid} encrypted={snap['Encrypted']} public={is_public}")
```

In parallel, enable **Block Public Access for EBS Snapshots** per region. Notice it supports two modes: `block-new-sharing` (prevents new `Group: all` grants while you audit legacy workloads) and `block-all-sharing` (immediately overrides all existing public shares, even on unencrypted snapshots):

```bash
aws ec2 enable-snapshot-block-public-access \
  --state block-all-sharing \
  --region us-west-2
```

Pair that with an AWS Organizations Service Control Policy denying `ec2:ModifySnapshotAttribute` whenever `ec2:Add/group` equals `all` (plus denying `ec2:DisableEbsEncryptionByDefault` and `ec2:DisableSnapshotBlockPublicAccess`) so no workload admin can weaken the regional baseline.

---

## Re-Encrypting Old Snapshots and Detecting Drift

- **Re-encrypt rather than patching in place:** EBS snapshots are immutable once written. To remediate an unencrypted snapshot, run `aws ec2 copy-snapshot --source-region <r> --source-snapshot-id <id> --encrypted --kms-key-id <cmk-arn>`. If `delete-snapshot` fails because an AMI still references it, locate dependent AMIs with `aws ec2 describe-images --owners self --filters "Name=block-device-mapping.snapshot-id,Values=<sid>"`, re-register against the encrypted snapshot, run `ec2 deregister-image`, and then delete the unencrypted original (remembering **Recycle Bin for EBS** retention rules if enabled).
- **Lock down EBS Direct APIs (`ebs:GetSnapshotBlock`):** Unlike traditional `CreateVolume` workflows, the EBS Direct APIs allow callers with `ebs:ListSnapshotBlocks` and `ebs:GetSnapshotBlock` to read raw 512 KiB snapshot blocks straight over HTTPS without creating an EC2 volume or mounting anything. Audit IAM roles for wildcard `ebs:*` grants and prefer explicit resource and KMS conditions.
- **Stop baking secrets onto AMI filesystems:** Replace static credentials inside bootstrap scripts like `setupNginx.sh` with boot-time IAM role lookups against AWS Secrets Manager or SSM Parameter Store (`SecureString`), or pass short-lived tokens via IMDSv2-protected instance roles.
- **Alert on sharing and downgrade events:** Enable AWS Config rules `ec2-ebs-encryption-by-default` and `ebs-snapshot-public-restorable-check`, and route CloudTrail `ModifySnapshotAttribute` (with `createVolumePermission.add.items[].group = "all"`), `DisableEbsEncryptionByDefault`, and `DisableSnapshotBlockPublicAccess` events directly to your SIEM.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/ringo.gif)
