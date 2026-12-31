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
readingTime: 4
---

Konmachi — **SuiiKawaii** here! 👋✨ Storage leaks in AWS aren't limited to S3 buckets. **flAWS Level 4** shifts focus to EC2 block storage, showing how a single unencrypted **public EBS snapshot** exposes an entire server filesystem—config files, shell histories, and hardcoded credentials—to anyone holding an AWS account, and why **default KMS encryption** prevents that mistake from ever happening.

![Suisei Intro](/assets/images/advice/linux.gif)

---

## 1. Challenge Context & Forensic Enumeration

After obtaining read credentials for an AWS account during earlier reconnaissance, `sts get-caller-identity` reveals the target AWS Account ID (`975426262029` in the original flAWS lab). Querying `ec2 describe-snapshots` for snapshots owned by that account turns up an unencrypted snapshot, and inspecting its `createVolumePermission` attribute shows `"Group": "all"`.

Because the snapshot is unencrypted and shared publicly, any external AWS account can instantiate a volume from it, attach it to a disposable lab EC2 instance in the same Availability Zone, and mount the filesystem read-only for forensic review:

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

Once attached as a secondary block device inside an isolated analysis VM, mount it **read-only** (`ro,noload` for ext4 journals) so forensic timestamps remain intact:

```bash
# Create volume in lab AZ, attach to /dev/sdf, then mount read-only inside the lab VM
sudo mkdir -p /mnt/snap_audit
sudo mount -o ro,noload /dev/xvdf1 /mnt/snap_audit
ls -la /mnt/snap_audit/home/ubuntu/
```

In flAWS Level 4, `/home/ubuntu/setupNginx.sh` sits right on disk containing plaintext HTTP basic-auth credentials for the level's web service.

---

## 2. Why Default EBS Encryption Stops Public Snapshot Exposure

AWS enforces a crucial architectural boundary on EBS encryption: **snapshots encrypted with a KMS key cannot be marked public (`Group: all`)**. Even the AWS-managed key (`alias/aws/ebs`) blocks public sharing, and customer-managed keys (CMKs) require explicit cross-account KMS key policy grants in addition to snapshot sharing.

That means enabling **EBS Encryption by Default** per region both encrypts data at rest and structurally eliminates accidental public snapshot exposure for every new volume and snapshot going forward:

```bash
# Enable EBS encryption by default across every active region
for region in $(aws ec2 describe-regions --query 'Regions[*].RegionName' --output text); do
  aws ec2 enable-ebs-encryption-by-default --region "$region" >/dev/null
  echo "[+] EBS default encryption enabled in $region"
done

$ aws ec2 get-ebs-encryption-by-default --region us-west-2
{
    "EbsEncryptionByDefault": true
}
```

You can also bind a dedicated customer-managed KMS key via `aws ec2 modify-ebs-default-kms-key-id` if your compliance baseline requires key rotation or cross-account sharing control.

---

## 3. Auditing Existing Snapshots & Enforcing Org-Wide SCPs

Default encryption protects *new* volumes, but legacy unencrypted snapshots already sitting in an account remain shareable until remediated. Run an automated cross-region audit to locate both unencrypted snapshots and any public `createVolumePermission` entries:

```python
import boto3

ec2_global = boto3.client("ec2")
regions = [r["RegionName"] for r in ec2_global.describe_regions()["Regions"]]

for region in regions:
    ec2 = boto3.client("ec2", region_name=region)
    snaps = ec2.describe_snapshots(OwnerIds=["self"])["Snapshots"]
    for s in snaps:
        sid = s["SnapshotId"]
        perms = ec2.describe_snapshot_attribute(
            SnapshotId=sid, Attribute="createVolumePermission"
        )["CreateVolumePermissions"]
        is_public = any(p.get("Group") == "all" for p in perms)
        if is_public or not s["Encrypted"]:
            print(f"[{region}] {sid} encrypted={s['Encrypted']} public={is_public}")
```

To prevent any developer or CI role from ever sharing snapshots publicly in the first place, attach an AWS Organizations **Service Control Policy (SCP)**—and pair it with AWS EC2's **Block Public Access for EBS Snapshots** (`enable-snapshot-block-public-access`):

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "DenyPublicEBSSnapshotSharing",
      "Effect": "Deny",
      "Action": "ec2:ModifySnapshotAttribute",
      "Resource": "*",
      "Condition": {
        "StringEquals": {
          "ec2:Add/group": "all"
        }
      }
    }
  ]
}
```

---

## 4. Production Hardening Checklist

- **Enable Snapshot Block Public Access:** Turn on `aws ec2 enable-snapshot-block-public-access --state block-all-sharing` across every region in your accounts.
- **Re-encrypt legacy snapshots:** Copy unencrypted snapshots with `--encrypted` using your KMS CMK, update AMI references, and delete the unencrypted originals.
- **Never bake credentials into AMI disks:** Replace static files like `setupNginx.sh` secrets with runtime fetches from AWS Secrets Manager or SSM Parameter Store (`SecureString`).
- **Monitor with AWS Config:** Enable `ec2-ebs-encryption-by-default` and `ebs-snapshot-public-restorable-check` for continuous compliance alerts.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/wah.gif)
