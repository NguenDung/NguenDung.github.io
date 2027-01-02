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
readingTime: 7
---

Once an attacker acquires `AdministratorAccess` inside a member AWS account, account-local IAM policies stop being a security boundary: nothing inside that account prevents them from disabling CloudTrail, deleting GuardDuty detectors, or launching GPU instances in an unmonitored region. **Service Control Policies (SCPs)** sit one layer higher at the AWS Organizations plane, acting as an outer ceiling that even account administrators cannot override.

![Suisei Intro](/assets/images/picoctf/suisei-9.gif)

---

## How AWS Evaluates SCPs Across the Organization Tree

An SCP never grants permissions on its own. Instead, it constrains the maximum allowed API surface for IAM users, roles, and root accounts inside member accounts. Every API call must clear an intersection across the organization hierarchy and the account's own IAM stack:

```text
  Organization Root  ──► [SCP_root]
         │                    │ (AND: must allow at every level)
         ▼                    ▼
  Production OU      ──► [SCP_prod_a] OR [SCP_prod_b]
         │                    │
         ▼                    ▼
  Workload Account   ──► (Inherited SCPs) ∩ (IAM Policies ∩ Boundary ∩ Session Policy)
                                          ∩ (Resource Control Policies / RCPs)
```

Three evaluation rules govern every guardrail you write:

1. **Every ancestor level must explicitly allow the action:** By default, AWS attaches `FullAWSAccess` (`*:*`) at the Root, every Organizational Unit (OU), and every account. If you switch to an allow-list strategy by detaching `FullAWSAccess` at an OU and forget an action at *any* level along the path, child accounts hit an implicit deny.
2. **An explicit `Deny` anywhere wins unconditionally:** Even `AdministratorAccess` inside a member account cannot bypass a matching `Deny` statement in an inherited SCP.
3. **Structural exemptions apply by design:** SCPs **never** restrict principals inside the **Management Account**, **AWS Service-Linked Roles** (`AWSServiceRoleFor*`), or AWS service principals invoking resource policies directly (for instance, CloudFront reading an origin or AWS Config writing to an S3 bucket). Treat the Management Account strictly as a billing/governance plane with zero workload compute.

Also keep the boundary between **SCPs** and **Resource Control Policies (RCPs)** clear: SCPs restrict what *principals inside your accounts* can do, whereas RCPs restrict *who can access resources inside your accounts* (including external cross-account callers trying to read your S3 buckets, KMS keys, SQS queues, or Secrets Manager secrets). When you pair an SCP enforcing outbound data-perimeter rules on your IAM roles with an RCP enforcing `aws:PrincipalOrgID` on your storage buckets, neither a compromised member role nor an external attacker holding leaked bucket URLs can bridge the organization boundary.

One more nuance worth keeping in mind during incident response: attaching a new `Deny` SCP takes effect on *new* API authorization checks immediately, even for existing STS role sessions, because STS tokens evaluate policies dynamically on each request. That makes SCPs a practical emergency containment lever—unlike modifying an IAM role policy when an attacker has already added a backdoor inline policy to another role.

---

## Real-World Outages Caused by Naive SCPs

Blue teams frequently lock out legitimate automation when copying SCP examples without accounting for AWS control-plane quirks:

- **Breaking global services with `aws:RequestedRegion`:** IAM, STS, Organizations, Route 53, CloudFront, AWS Budgets, Support, and `wafv2` scopes for CloudFront route through `us-east-1` regardless of where your servers run. A naive `Deny *` when `aws:RequestedRegion != eu-central-1` breaks IAM role assumption and CloudFront deploys across the account. Note that `sts:AssumeRole` can be called via either the global `sts.amazonaws.com` endpoint (`us-east-1`) or regional endpoints (`sts.eu-west-1.amazonaws.com`), so keeping `sts:*` in `NotAction` prevents subtle SDK fallback failures—and remember that AWS continues adding new global/control-plane services (such as `health:*`, `ce:*`, or `account:*`), so test regional SCPs against your full Terraform and billing toolchain before enforcing them.
- **Forgetting `aws:PrincipalIsAWSService`:** Broad network or region conditions (`aws:SourceIp`, `aws:SourceVpc`, or `aws:RequestedRegion`) on `Deny` statements can break AWS services acting asynchronously on your behalf—such as CloudFormation stack operations, AWS Config snapshots, or Auto Scaling launches—unless exempted via `"BoolIfExists": {"aws:PrincipalIsAWSService": "false"}` (or checking `aws:PrincipalServiceName` for specific services).
- **The `ec2:RunInstances` volume ARN quirk:** The `ec2:Encrypted` condition key only exists on the `volume` sub-resource of `RunInstances` (`arn:aws:ec2:*:*:volume/*`), not on the `instance`, `subnet`, `security-group`, or `network-interface` resources evaluated during the same API call. Writing `"Resource": "*"` with `"Bool": {"ec2:Encrypted": "false"}` fails unpredictably depending on evaluation context; scope that statement specifically to `arn:aws:ec2:*:*:volume/*`—and pair it with account-level `enable-ebs-encryption-by-default` so unencrypted AMI block-device mappings don't surprise developers at launch time.
- **Hitting the 5,120-byte policy cap:** Each SCP is capped at **5,120 bytes** (whitespace included), and each Root, OU, or account accepts at most **5 attached SCPs**. You cannot stretch that budget with policy variables beyond standard condition keys. Compact JSON (`jq -c`) and modular grouping by risk domain (identity/audit protection, regional containment, data perimeter) are mandatory once an organization grows.

---

## Composing Modular Baseline and Regional SCPs

Notice one common operational surprise: `aws organizations describe-effective-policy` only supports declarative policies such as Tag, Backup, and AI Opt-out policies—it does **not** compute effective SCPs. To inspect what actually applies to an account, walk its OU ancestry with `list-parents` and `list-policies-for-target` (or validate candidate policies with `aws iam simulate-principal-policy` by passing `--permissions-boundary` or testing in a Canary account):

```bash
# Inspect OUs and check currently attached SCPs (max 5 per target)
aws organizations list-organizational-units-for-parent --parent-id r-ab12

aws organizations list-parents --child-id 111122223333
aws organizations list-policies-for-target \
  --target-id ou-ab12-prod9999 \
  --filter SERVICE_CONTROL_POLICY
```

Below is a compact **Core Security & Telemetry Guardrail SCP** that locks out root account usage, blocks CloudTrail/GuardDuty/Organization tampering (with an explicit security-automation exception), and blocks unencrypted EBS launches:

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
      "Sid": "RequireEbsVolumeEncryption",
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

Pair that with a dedicated **Regional Containment SCP** using `NotAction` for global control-plane services and `aws:PrincipalIsAWSService` so AWS-managed integrations keep working inside approved regions (`us-east-1` and `eu-west-1` here):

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
        },
        "BoolIfExists": {
          "aws:PrincipalIsAWSService": "false"
        }
      }
    }
  ]
}
```

---

## Safe Canary Rollouts, CI Packing, and SOC Telemetry

Before attaching any new SCP to Production OUs, stage it on a **Sandbox / Canary OU** and verify both expected denies and normal deployment flows in CloudTrail:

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

Operationalize four checks around your SCP lifecycle:

- **Alert on SCP denials in SIEM:** Stream Organization CloudTrail events matching `"with an explicit deny in a service control policy"` to EventBridge or your SIEM—those denials signal either post-exploitation probing against security controls or a CI/CD pipeline drifting out of compliance. Pair that with alerts on `organizations:DetachPolicy`, `organizations:UpdatePolicy`, and `organizations:DisablePolicyType` so nobody can silently unhook guardrails from an OU.
- **Enforce byte-budget checks in CI:** Compact policy JSON via `jq -c` in Terraform or CDK and fail pull requests whenever any SCP approaches 5,120 bytes or exceeds the 5-policy attachment quota.
- **Harden the Management Account separately:** Because SCPs never govern the Management Account, enforce hardware MFA on root, minimize IAM roles, and move any delegated administration (GuardDuty, Security Hub, CloudTrail, and even SCP management via **delegated administrator** registration where supported) to a dedicated Security Tooling member account.
- **Never rely on `NotPrincipal` inside an SCP:** Unlike resource-based policies, SCPs do not support the `NotPrincipal` element at all—AWS rejects the policy syntax on creation. Always express break-glass exceptions using `"Condition": {"ArnNotLike": {"aws:PrincipalArn": [...]}}` (and keep role names predictable and protected by IAM permission boundaries so a member-account admin cannot simply create a new role matching your exemption pattern!).
- **Run Canary OUs for 48 hours:** Exercise Terraform plans, STS assumptions, and CloudFormation stacks inside a Sandbox OU before promoting any guardrail up the OU tree.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/automation/sui.gif)
