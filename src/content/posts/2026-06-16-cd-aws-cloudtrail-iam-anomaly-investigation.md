---
title: "CyberDefenders — Cloud SOC: Triaging Suspicious AWS CloudTrail Activity"
description: "Spotting unusual regions, CreateAccessKey spikes, and GuardDuty findings — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2026-07-07"
slug: "cd-aws-cloudtrail-iam-anomaly-investigation"
category: "Forensics"
series: "blueteam"
seriesOrder: 18
difficulty: "Intermediate"
tags: ["cyberdefenders", "forensics", "aws", "cloud-security"]
officialUrl: "https://cyberdefenders.org/"
featured: false
comments: true
readingTime: 4
---

Yahallo — **SuiiKawaii** here! 👋✨ In a live Cloud SOC environment, downloading gigabytes of raw CloudTrail archives to a laptop doesn't scale when an incident is actively unfolding. In **CyberDefenders — Cloud SOC: Triaging Suspicious AWS CloudTrail Activity**, the winning workflow starts by triaging an incoming **Amazon GuardDuty** finding, scoping the blast radius across regions with **Amazon Athena**, and verifying CloudTrail log integrity before containment.

![Suisei Intro](/assets/images/picoctf/suisei-5.gif)

---

## 1. Starting from the GuardDuty Signal

GuardDuty correlates VPC Flow Logs, DNS logs, and CloudTrail management events continuously. Two findings frequently mark the start of an IAM compromise:
- **`UnauthorizedAccess:IAMUser/InstanceCredentialExfiltration.OutsideAWS`**: EC2 Instance Metadata Service (IMDS) temporary credentials (`ASIA...`) were used from an IP outside AWS IP ranges.
- **`Persistence:IAMUser/AnomalousBehavior`** or **`Recon:IAMUser/UserPermissions`**: A principal suddenly invokes `CreateAccessKey`, `CreateLoginProfile`, or sweeps `List*`/`Describe*` APIs from an unfamiliar ASN or `userAgent`.

Inspecting the finding JSON gives you the exact `principalId`, `accessKeyId`, and `remoteIpDetails` to pivot on:

```json
{
  "type": "UnauthorizedAccess:IAMUser/InstanceCredentialExfiltration.OutsideAWS",
  "severity": 8.0,
  "region": "us-east-1",
  "service": {
    "action": {
      "awsApiCallAction": {
        "api": "GetSecretValue",
        "serviceName": "secretsmanager.amazonaws.com",
        "callerType": "Remote IP",
        "remoteIpDetails": {
          "ipAddressV4": "45.155.205.91",
          "organization": { "asnOrg": "Hosting-Provider-Example" }
        }
      }
    },
    "resourceRole": "TARGET"
  },
  "resource": {
    "accessKeyDetails": {
      "accessKeyId": "ASIAEXAMPLEIMDS99",
      "principalId": "AROAFEXAMPLE:i-08c412f9b3a10d7e2",
      "userType": "AssumedRole"
    }
  }
}
```

That single `principalId` (`AROAFEXAMPLE:i-08c412f9b3a10d7e2`) tells you *which EC2 instance* leaked its role token—meaning the investigation must branch into host/SSRF triage on `i-08c412f9b3a10d7e2` alongside cloud API hunting. Also inspect `userIdentity.sessionContext.attributes.mfaAuthenticated` on any human `ConsoleLogin` or `AssumeRole` event; `false` on a privileged role points directly to missing MFA enforcement in the role trust policy.

---

## 2. Scoping Blast Radius with Amazon Athena SQL

Once you have the compromised `accessKeyId`, `principalId`, or attacker `sourceIPAddress`, query your partitioned CloudTrail table in Amazon Athena. Always constrain partition columns (`region`, `year`, `month`, `day`) so scans stay fast and inexpensive:

```sql
-- Hunt CreateAccessKey spikes, console backdoors, and high-risk IAM mutations
SELECT
    eventtime,
    awsregion,
    sourceipaddress,
    useridentity.arn AS actor_arn,
    eventname,
    errorcode,
    useragent,
    requestparameters
FROM cloudtrail_logs
WHERE year = '2026' AND month = '06'
  AND (
       eventname IN ('CreateAccessKey', 'CreateLoginProfile', 'UpdateAssumeRolePolicy', 'AttachRolePolicy', 'PutRolePolicy')
    OR sourceipaddress = '45.155.205.91'
    OR useridentity.accesskeyid = 'ASIAEXAMPLEIMDS99'
  )
ORDER BY eventtime ASC;
```

Next, check whether the attacker pivoted laterally across regions or enumerated sensitive data stores (`secretsmanager`, `ssm`, `s3`, `ec2:RunInstances`) using that stolen session or any newly minted access keys:

```sql
-- Group activity by region, service, and outcome to spot dormant-region abuse
SELECT
    awsregion,
    eventsource,
    eventname,
    COALESCE(errorcode, 'SUCCESS') AS status,
    COUNT(*) AS call_count
FROM cloudtrail_logs
WHERE year = '2026' AND month = '06'
  AND useridentity.principalid LIKE 'AROAFEXAMPLE%'
GROUP BY awsregion, eventsource, eventname, COALESCE(errorcode, 'SUCCESS')
ORDER BY call_count DESC;
```

Watching `status = 'AccessDenied'` alongside `SUCCESS` calls reveals the attacker's exact discovery script—often starting with `sts:GetCallerIdentity`, probing `iam:ListUsers`, testing `ec2:DescribeInstances` across unused regions, and then zeroing in on `secretsmanager:ListSecrets` and `GetSecretValue`. Remember that CloudTrail S3 *data events* (`s3:GetObject`) are only logged when explicitly enabled on a trail, so if object exfiltration is suspected, correlate `GetSecretValue` and `ListBuckets` management calls with S3 server access logs.

---

## 3. Automated Alerting & Log Integrity Verification

In a production Cloud SOC, high-risk IAM actions shouldn't wait for a periodic Athena hunt. Route CloudTrail management events through **Amazon EventBridge** to notify responders—or trigger automated Lambda quarantine—within seconds of an unexpected `CreateAccessKey` or root `ConsoleLogin`:

```json
{
  "source": ["aws.iam", "aws.signin"],
  "detail-type": ["AWS API Call via CloudTrail", "AWS Console Sign In via CloudTrail"],
  "detail": {
    "eventName": [
      "CreateAccessKey",
      "CreateLoginProfile",
      "AttachUserPolicy",
      "PutUserPolicy",
      "ConsoleLogin"
    ]
  }
}
```

During formal forensic handoff or CyberDefenders chain-of-custody verification, always validate that nobody tampered with or purged CloudTrail S3 objects using AWS's built-in SHA-256 digest chain:

```bash
# Cryptographically verify CloudTrail log files against signed digest files
aws cloudtrail validate-logs \
  --trail-arn arn:aws:cloudtrail:us-east-1:112233445566:trail/org-security-trail \
  --start-time 2026-06-14T00:00:00Z \
  --end-time 2026-06-15T00:00:00Z \
  --verbose
```

---

## 4. Cloud SOC Remediation & Hardening Checklist

- **Enforce IMDSv2 (`HttpTokens = required`) everywhere:** Requiring session-oriented `PUT` tokens with a `HopLimit = 1` blocks SSRF and container-escape attacks from stealing `ASIA...` EC2 role credentials.
- **Quarantine before deleting:** Attach an explicit `Deny` inline policy (or revoke STS sessions via `aws:TokenIssueTime` condition) rather than deleting IAM users immediately, preserving `principalId` attribution during triage.
- **Lock down CloudTrail S3 buckets:** Enable Object Lock (WORM), SSE-KMS encryption, and MFA Delete in a dedicated Log Archive account inaccessible from workload accounts.

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/leviathan/sui.gif)
