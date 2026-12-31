---
title: "Cloud CTF — AWS Cognito Unauthenticated Roles & Claim Verification"
description: "Auditing Cognito unauthenticated identities and enforcing strict IAM condition keys — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-04-02"
slug: "cloudctf-aws-cognito-identity-pool-misconfigs"
category: "Web"
series: "cloudctf"
seriesOrder: 4
difficulty: "Intermediate"
tags: ["cloudctf", "cloud-security", "aws", "auth-bypass"]
officialUrl: "https://flaws.cloud/"
featured: false
comments: true
readingTime: 4
---

Yahallo~ **SuiiKawaii** here! 💙☄️ When teams wire a single-page web app directly to AWS services using Cognito Identity Pools, a single unchecked checkbox or loose IAM trust policy can hand anonymous internet visitors temporary STS credentials. Let's dissect how Cognito unauthenticated identities work under the hood and how to lock down claim verification properly.

![Suisei Intro](/assets/images/picoctf/suisei-1.gif)

---

## Challenge Context: User Pools vs. Identity Pools

In AWS Cloud CTF scenarios, confusion between **Cognito User Pools** (authentication: who the user is, issuing OIDC JWTs) and **Cognito Identity Pools** (authorization federation: exchanging an identity or anonymous request for temporary AWS IAM STS credentials) is a classic source of unintended exposure.

Because a frontend JavaScript bundle must pass the `IdentityPoolId` (for example, `us-east-1:4a2b8c10-9e3f-4b11-a210-88c1e2f30099`) to the browser SDK, that UUID is public by design. An attacker or auditor inspecting minified client bundles or browser network logs immediately learns the pool ID and can query the `cognito-identity` regional endpoint directly without going through the application UI.

---

## Initial Recon & Identity Pool Enumeration

Once an `IdentityPoolId` is discovered in a client-side config (or audited internally during a configuration review), the first step is checking whether unauthenticated access is enabled and which IAM roles are attached to the pool.

```bash
# 1. Inspect pool settings (requires auditor IAM permissions)
aws cognito-identity describe-identity-pool \
  --identity-pool-id "us-east-1:4a2b8c10-9e3f-4b11-a210-88c1e2f30099" \
  --region us-east-1

# Example output:
# {
#     "IdentityPoolId": "us-east-1:4a2b8c10-9e3f-4b11-a210-88c1e2f30099",
#     "IdentityPoolName": "ctf_portal_prod_pool",
#     "AllowUnauthenticatedIdentities": true,
#     "AllowClassicFlow": true,
#     "CognitoIdentityProviders": [
#         {
#             "ProviderName": "cognito-idp.us-east-1.amazonaws.com/us-east-1_AbCdEf123",
#             "ClientId": "6exampleclientid1234567890",
#             "ServerSideTokenCheck": true
#         }
#     ]
# }

# 2. Check attached IAM roles and claim-based RoleMappings
aws cognito-identity get-identity-pool-roles \
  --identity-pool-id "us-east-1:4a2b8c10-9e3f-4b11-a210-88c1e2f30099" \
  --region us-east-1
```

Two red flags stand out in that output:

1. `AllowUnauthenticatedIdentities: true` lets anyone call `GetId` followed by `GetCredentialsForIdentity` with zero upstream login tokens.
2. `AllowClassicFlow: true` re-enables the legacy Basic flow (`GetOpenIdToken` + `sts:AssumeRoleWithWebIdentity`), bypassing the Enhanced flow's automatic session policy scoping that otherwise caps unauthenticated sessions.

---

## Root Cause: Loose Trust Policies & Unverified Claims

Even when a Cognito Identity Pool is configured with distinct `authenticated` and `unauthenticated` IAM roles, authorization fails when the **IAM Role Trust Policy** omits Cognito-specific condition keys or allows broad `cognito-identity.amazonaws.com:amr` values.

Consider a common misconfiguration on an **authenticated** role's trust policy:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": {
        "Federated": "cognito-identity.amazonaws.com"
      },
      "Action": "sts:AssumeRoleWithWebIdentity",
      "Condition": {
        "StringEquals": {
          "cognito-identity.amazonaws.com:aud": "us-east-1:4a2b8c10-9e3f-4b11-a210-88c1e2f30099"
        }
      }
    }
  ]
}
```

Notice what is missing: there is **no check on `cognito-identity.amazonaws.com:amr`**! If `AllowClassicFlow` is active—or if another identity pool in the same account is misconfigured, or an unauthenticated `GetOpenIdToken` response is passed directly to `sts:AssumeRoleWithWebIdentity`—STS sees a valid OIDC token whose `aud` matches the pool ID and grants the privileged authenticated role to an **unauthenticated** caller.

A second vulnerability class happens inside **RoleMappings** when `AmbiguousRoleResolution` is set to `AuthenticatedRole` instead of `Deny`. If a user's JWT lacks the mapped claim (such as `cognito:groups` or `custom:tenant_role`), Cognito silently falls back to the default authenticated role rather than rejecting the request.

---

## Verification in an Isolated Lab

In a controlled CTF or audit lab, you can reproduce unauthenticated credential issuance with two unauthenticated AWS CLI calls (`--no-sign-request`) against the discovered pool:

```bash
# Step 1: Request an anonymous IdentityId from the pool
IDENTITY_ID=$(aws cognito-identity get-id \
  --identity-pool-id "us-east-1:4a2b8c10-9e3f-4b11-a210-88c1e2f30099" \
  --region us-east-1 \
  --no-sign-request \
  --query 'IdentityId' --output text)

echo "Issued IdentityId: ${IDENTITY_ID}"

# Step 2: Exchange the IdentityId for temporary STS credentials
aws cognito-identity get-credentials-for-identity \
  --identity-id "${IDENTITY_ID}" \
  --region us-east-1 \
  --no-sign-request

# Output snippet (redacted):
# {
#     "IdentityId": "us-east-1:9c71e2a0-...",
#     "Credentials": {
#         "AccessKeyId": "ASIA...",
#         "SecretKey": "...",
#         "SessionToken": "IQoJb3JpZ2luX2VjE...",
#         "Expiration": "2025-04-02T14:22:10+00:00"
#     }
# }
```

Exporting those temporary keys and running `aws sts get-caller-identity` reveals the exact `AssumedRole` ARN granted to anonymous users. From there, auditors verify whether the role's inline or managed policies allow unintended `s3:ListBucket`, `dynamodb:Scan`, or `lambda:InvokeFunction` calls.

---

## Hardening Cognito Trust Boundaries

Locking down Cognito Identity Pools requires aligning both the pool settings and the IAM trust/permission policies:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": {
        "Federated": "cognito-identity.amazonaws.com"
      },
      "Action": [
        "sts:AssumeRoleWithWebIdentity",
        "sts:TagSession"
      ],
      "Condition": {
        "StringEquals": {
          "cognito-identity.amazonaws.com:aud": "us-east-1:4a2b8c10-9e3f-4b11-a210-88c1e2f30099"
        },
        "ForAnyValue:StringLike": {
          "cognito-identity.amazonaws.com:amr": "authenticated"
        }
      }
    }
  ]
}
```

Beyond tightening the trust policy, apply these structural controls:

- **Disable guest identities unless strictly required:** Set `AllowUnauthenticatedIdentities: false` and `AllowClassicFlow: false` so only the Enhanced flow issues scoped sessions.
- **Pin `AmbiguousRoleResolution` to `Deny`:** When using claim-based `RoleMappings`, never fall back to a default privileged role if a claim is absent or unmatched.
- **Isolate tenant objects via Principal Tags:** Map `sub` or `custom:tenant_id` into AWS STS session tags (`PrincipalTag`), then enforce `${aws:PrincipalTag/sub}` conditions on S3 prefixes (`arn:aws:s3:::app-uploads/${aws:PrincipalTag/sub}/*`) and DynamoDB leading keys (`dynamodb:LeadingKeys`).
- **Audit with CloudTrail:** Alert on `GetCredentialsForIdentity` spikes or `AssumeRoleWithWebIdentity` calls carrying `amr: ["unauthenticated"]` against production roles.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
