---
title: "CyberDefenders — AWS CloudTrail & IAM Anomaly Investigation"
description: "Investigating unexpected AssumeRole calls, CreateAccessKey events, public S3 policy modifications, and impossible-region API activity in CloudTrail JSON."
pubDate: "2026-06-28"
slug: "blueteam-cloudtrail-iam-anomaly-triage"
category: "Forensics"
series: "blueteam"
seriesOrder: 6
difficulty: "Intermediate"
tags: ["cyberdefenders", "blue-team", "cloud-security", "threat-hunting", "automation", "forensics", "sql-injection"]
featured: false
comments: true
readingTime: 4
---

Yahallo — **SuiiKawaii** here! 👋✨ When a long-lived AWS IAM access key leaks into a public repository or build log, the cloud control plane turns into an adversary's playground within minutes. In this field walkthrough for **CyberDefenders — AWS CloudTrail & IAM Anomaly Investigation**, we'll dissect raw CloudTrail JSON records locally to reconstruct an intruder's enumeration, privilege escalation, and data-exposure timeline.

![Suisei Intro](/assets/images/picoctf/suisei-2.gif)

---

## 1. Control-Plane Forensics: Reading `userIdentity` & Context

Unlike host-based logs, CloudTrail captures every signed AWS API request at the control plane—even failed ones (`AccessDenied`, `Client.UnauthorizedOperation`). The single most important block in any CloudTrail record is `userIdentity`:

- **`IAMUser` (`AKIA...`)**: Static long-lived credentials. Look closely at `userIdentity.accessKeyId` and `userName`.
- **`AssumedRole` (`ASIA...`)**: Short-lived STS credentials. Check `sessionContext.sessionIssuer.arn` and `userIdentity.arn` to see which role and session name were assumed.
- **`Root`**: Any non-maintenance `Root` API call outside billing/account closure is a P1 incident.

Here is a sanitized CloudTrail event showing an attacker pivoting from a compromised developer key into a secondary persistence key inside an unused region:

```json
{
  "eventVersion": "1.09",
  "userIdentity": {
    "type": "IAMUser",
    "principalId": "AIDAEXAMPLE7721",
    "arn": "arn:aws:iam::112233445566:user/ci-artifact-bot",
    "accessKeyId": "AKIAEXAMPLEOLDKEY1",
    "userName": "ci-artifact-bot"
  },
  "eventTime": "2026-06-14T03:41:09Z",
  "eventSource": "iam.amazonaws.com",
  "eventName": "CreateAccessKey",
  "awsRegion": "us-east-1",
  "sourceIPAddress": "185.220.101.44",
  "userAgent": "Boto3/1.34.88 md/Botocore#1.34.88 ua/2.0 os/linux#6.1.0",
  "requestParameters": {
    "userName": "backup-sync-admin"
  },
  "responseElements": {
    "accessKey": {
      "userName": "backup-sync-admin",
      "accessKeyId": "AKIAEXAMPLENEWKEY2",
      "status": "Active"
    }
  }
}
```

Notice two immediate red flags: `ci-artifact-bot` is minting an access key for a *different* user (`backup-sync-admin`), and the request originates from an external residential/Tor exit IP using `Boto3` rather than a corporate CI runner.

---

## 2. Fast JSON Triage with `jq`

When handed an archive of `.json` or `.json.gz` CloudTrail files in a lab, start by flattening the high-signal fields—timestamp, region, source IP, identity, `eventName`, and `errorCode`—and hunting for reconnaissance bursts and IAM mutations:

```bash
# 1. Summarize unique principals, source IPs, and regions in the dataset
jq -r '.Records[] | [.awsRegion, .sourceIPAddress, .userIdentity.type, (.userIdentity.arn // "unknown")] | @tsv' cloudtrail.json | sort -u

# 2. Hunt IAM persistence, STS pivots, and S3 exposure changes with request parameters
jq -c '.Records[] | select(.eventName | test("^(CreateAccessKey|CreateLoginProfile|AttachUserPolicy|PutUserPolicy|AssumeRole|PutBucketPolicy|PutBucketPublicAccessBlock)$")) | {
  time: .eventTime,
  region: .awsRegion,
  ip: .sourceIPAddress,
  actor: .userIdentity.arn,
  event: .eventName,
  error: (.errorCode // "OK"),
  params: .requestParameters
}' cloudtrail.json
```

Pay close attention to `AccessDenied` bursts right *before* a successful `AssumeRole` or `GetSecretValue`—automated enumeration frameworks (like `enumerate-iam`) sweep dozens of read APIs in seconds, leaving a noisy `errorCode` trail before finding the over-privileged permission.

---

## 3. Correlating Impossible Regions & Public S3 Policies in Python

When logs span thousands of records, a small Python script makes it trivial to flag:
1. Principals suddenly calling APIs in dormant regions (e.g., `ap-southeast-2` or `eu-north-1`).
2. `PutBucketPolicy` calls containing `"Principal": "*"` or `"Effect": "Allow"` without restrictive conditions.
3. Newly minted `accessKeyId` values appearing later in the timeline.

```python
import json
from collections import defaultdict

with open("cloudtrail.json", "r", encoding="utf-8") as fh:
    records = json.load(fh).get("Records", [])

regions_by_actor = defaultdict(set)
minted_keys = {}
findings = []

for ev in sorted(records, key=lambda r: r["eventTime"]):
    actor = ev.get("userIdentity", {}).get("arn", "unknown")
    regions_by_actor[actor].add(ev.get("awsRegion"))

    if ev.get("eventName") == "CreateAccessKey" and not ev.get("errorCode"):
        new_key = ev.get("responseElements", {}).get("accessKey", {}).get("accessKeyId")
        if new_key:
            minted_keys[new_key] = (ev["eventTime"], actor, ev["sourceIPAddress"])

    if ev.get("eventName") == "PutBucketPolicy":
        policy_str = ev.get("requestParameters", {}).get("bucketPolicy", "")
        if '"Principal":"*"' in policy_str.replace(" ", ""):
            findings.append(f"[PUBLIC_S3] {ev['eventTime']} {actor} -> {ev['requestParameters'].get('bucketName')}")

    used_key = ev.get("userIdentity", {}).get("accessKeyId")
    if used_key in minted_keys:
        findings.append(f"[NEW_KEY_USED] {ev['eventTime']} key={used_key} event={ev['eventName']} ip={ev['sourceIPAddress']}")

for actor, regs in regions_by_actor.items():
    if len(regs) > 2:
        print(f"[MULTI_REGION] {actor}: {sorted(regs)}")
for f in findings:
    print(f)
```

Running this across the investigation bundle immediately links the initial key leak to any newly created backdoor key and pinpoints the exact timestamp an S3 bucket policy was opened to the public.

---

## 4. Containment & Durable IAM Guardrails

Once the compromised principal and backdoor keys are confirmed, contain first and remediate architecture second:

```bash
# Disable (do not immediately delete, to preserve forensic metadata) the compromised keys
aws iam update-access-key --user-name ci-artifact-bot --access-key-id AKIAEXAMPLEOLDKEY1 --status Inactive
aws iam update-access-key --user-name backup-sync-admin --access-key-id AKIAEXAMPLENEWKEY2 --status Inactive

# Force-expire any active STS sessions created before the current timestamp
aws iam put-user-policy --user-name ci-artifact-bot --policy-name EmergencyRevoke \
  --policy-document '{"Version":"2012-10-17","Statement":[{"Effect":"Deny","Action":"*","Resource":"*"}]}'
```

Long-term prevention comes from eliminating static `AKIA` keys altogether:
- **Migrate CI/CD to OIDC federation:** GitHub Actions and GitLab runners should call `sts:AssumeRoleWithWebIdentity` with strict `sub` claim conditions instead of storing IAM keys as secrets.
- **Enforce an SCP region allow-list:** Block API calls outside approved regions (exempting global control-plane services like `iam`, `sts`, `cloudfront`, and `route53`) so leaked keys cannot hide cryptominers or shadow VPCs in unused regions.
- **Lock S3 Block Public Access at the account level:** Prevent `PutBucketPolicy` from ever exposing buckets externally even if an IAM role is over-scoped.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
