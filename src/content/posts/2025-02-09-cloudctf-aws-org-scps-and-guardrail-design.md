---
title: "Cloud CTF — AWS Organizations SCPs: Preventive Guardrails at Scale"
description: "Designing SCPs that prevent CloudTrail tampering, root usage, and unencrypted storage — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-04-06"
slug: "cloudctf-aws-org-scps-and-guardrail-design"
category: "Linux"
series: "cloudctf"
seriesOrder: 5
difficulty: "Advanced"
tags: ["cloudctf", "cloud-security", "aws", "blue-team"]
officialUrl: "https://flaws.cloud/"
featured: false
comments: true
readingTime: 5
---

Hello everyone — **SuiiKawaii** checking in! 💙☄️ Once an attacker lands an `AdministratorAccess` credential inside an AWS workload account, IAM permission policies alone won't stop them from blinding CloudTrail or spinning up GPUs in unused regions. That is where **Service Control Policies (SCPs)** act as your outer perimeter. Let's design preventive guardrails that hold up under pressure without breaking legitimate automation.

![Suisei Intro](/assets/images/advice/linux.gif)

---

## Architecture & SCP Evaluation Semantics

An SCP does not grant permissions by itself; it defines the **maximum available permission boundary** for IAM principals inside member accounts of an AWS Organization. Effective permissions equal the intersection of:

`Organization SCPs (every level from Root down to Target Account) ∩ IAM Identity/Resource Policies ∩ Permission Boundaries ∩ Session Policies`

Three critical rules govern how AWS evaluates SCPs:

1. **Every level in the path must allow the action:** By default, AWS attaches `FullAWSAccess` (`*:*`) at the Root, every Organizational Unit (OU), and every account. If you detach `FullAWSAccess` at an OU and forget an explicit allow, every call in child accounts fails with an implicit deny.
2. **Explicit `Deny` always wins:** Even if a member account user holds `AdministratorAccess`, a single matching `Deny` statement in any inherited SCP immediately blocks the API call.
3. **Exemptions exist by design:** SCPs **never** restrict principals in the **Management Account**, nor do they restrict **AWS Service-Linked Roles** (`AWSServiceRoleFor*`) or resource-based policies invoked by external AWS services. Never run daily workloads inside the Management Account.

---

## Failure Modes in Naive Guardrail Design

Blue teams often deploy overly broad SCPs that cause outages in production:

- **Blocking global control-plane services with `aws:RequestedRegion`:** Services like IAM, STS, CloudFront, Route 53, AWS Organizations, and Support route through `us-east-1` regardless of where your workloads live. A naive `Deny *` when `aws:RequestedRegion != eu-central-1` locks out IAM role assumption across the entire account.
- **Forgetting `NotPrincipal` or break-glass exclusions:** Locking down security-tooling roles (like Security Hub or Terraform pipelines) without an explicit ARN exemption blocks your own remediation workflows.
- **Ignoring the 5,120-character SCP limit:** Each SCP document is capped at **5,120 bytes** (including whitespace) and each OU/account allows up to **5 attached SCPs**. Minified JSON and modular policy grouping by risk domain are mandatory at scale.

---

## Concrete Reference Implementation

First, inspect your existing OU attachment hierarchy to verify `FullAWSAccess` and current policy slots:

```bash
# List OUs and inspect attached SCPs for the Production OU
aws organizations list-organizational-units-for-parent \
  --parent-id r-ab12

aws organizations list-policies-for-target \
  --target-id ou-ab12-prod9999 \
  --filter SERVICE_CONTROL_POLICY
```

Below is a production-ready **Core Security & Telemetry Guardrail SCP** that blocks CloudTrail tampering, Organization detachment, and root user actions while preserving an emergency break-glass ARN pattern:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "DenyRootAccountUsage",
      "Effect": "Deny",
      "Action": "*",
      "Resource": "*",
      "Condition": {
        "StringLike": {
          "aws:PrincipalArn": "arn:aws:iam::*:root"
        }
      }
    },
    {
      "Sid": "ProtectAuditAndOrgBaseline",
      "Effect": "Deny",
      "Action": [
        "cloudtrail:DeleteTrail",
        "cloudtrail:StopLogging",
        "cloudtrail:UpdateTrail",
        "cloudtrail:PutEventSelectors",
        "guardduty:DeleteDetector",
        "guardduty:DisassociateFromMasterAccount",
        "organizations:LeaveOrganization"
      ],
      "Resource": "*",
      "Condition": {
        "ArnNotLike": {
          "aws:PrincipalArn": [
            "arn:aws:iam::*:role/OrgSecurityAutomationRole"
          ]
        }
      }
    },
    {
      "Sid": "RequireEbsAndS3Encryption",
      "Effect": "Deny",
      "Action": [
        "ec2:RunInstances"
      ],
      "Resource": "arn:aws:ec2:*:*:volume/*",
      "Condition": {
        "Bool": {
          "ec2:Encrypted": "false"
        }
      }
    }
  ]
}
```

For **regional containment** (`eu-west-1` and `us-east-1` only), always use `NotAction` so global control-plane APIs remain functional:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "RestrictNonGlobalRegions",
      "Effect": "Deny",
      "NotAction": [
        "iam:*",
        "sts:*",
        "organizations:*",
        "route53:*",
        "cloudfront:*",
        "waf:*",
        "wafv2:*",
        "budgets:*",
        "support:*",
        "globalaccelerator:*"
      ],
      "Resource": "*",
      "Condition": {
        "StringNotEquals": {
          "aws:RequestedRegion": [
            "us-east-1",
            "eu-west-1"
          ]
        }
      }
    }
  ]
}
```

Note that `wafv2:*` for CloudFront requires `us-east-1`, and `sts:AssumeRole` can also be invoked regionally via `sts.eu-west-1.amazonaws.com` — keeping `sts:*` in `NotAction` avoids subtle cross-region token failures.

---

## Verification & Telemetry

Before promoting an SCP from a **Sandbox OU** to **Production**, verify both positive blocks and benign pass-throughs using CloudTrail logs and simulated checks:

```bash
# Confirm an explicit SCP deny appears in CloudTrail Event History
aws cloudtrail lookup-events \
  --lookup-attributes AttributeKey=EventName,AttributeValue=StopLogging \
  --max-results 5 \
  --query 'Events[].CloudTrailEvent' --output text | \
  jq -r '. | fromjson | {eventTime, errorCode, errorMessage, userArn: .userIdentity.arn}'

# Expected errorMessage when blocked by an SCP:
# {
#   "eventTime": "2025-04-06T09:14:22Z",
#   "errorCode": "AccessDenied",
#   "errorMessage": "User: arn:aws:sts::111122223333:assumed-role/Admin/test is not authorized to perform: cloudtrail:StopLogging on resource: * with an explicit deny in a service control policy",
#   "userArn": "arn:aws:sts::111122223333:assumed-role/Admin/test"
# }
```

Notice the exact string `"with an explicit deny in a service control policy"`. Streaming CloudTrail events containing that phrase to EventBridge / SIEM gives your SOC immediate visibility into either attacker probing or misconfigured CI/CD pipelines.

---

## Production Rollout Checklist

- **Stage through a Canary OU:** Always attach new SCPs to a non-production Sandbox OU and run integration tests for 48 hours before moving up the OU tree.
- **Protect the Management Account:** Enforce hardware MFA, strict IAM access, and zero application workloads in the Management Account because SCPs do not apply there.
- **Pair with Resource Control Policies (RCPs):** Use SCPs to govern principals inside your accounts and RCPs to restrict external principals accessing your S3 buckets, KMS keys, or SQS queues.
- **Automate byte-budget checks in CI:** Strip unnecessary whitespace from policy JSON in Terraform/CDK and fail builds if any SCP approaches 5,120 bytes.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/suihi.gif)
