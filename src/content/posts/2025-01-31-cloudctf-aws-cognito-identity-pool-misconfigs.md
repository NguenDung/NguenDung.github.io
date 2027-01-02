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
readingTime: 6
---

Finding an `IdentityPoolId` like `us-east-1:4a2b8c10-9e3f-4b11-a210-88c1e2f30099` inside a minified React or Vue bundle is not a vulnerability by itself—the browser SDK needs that UUID to talk to Cognito. The real failure happens behind the scenes when an unauthenticated `GetId` request quietly resolves to an overly permissive IAM role, or when a missing `amr` condition lets an unauthenticated OpenID token assume the *authenticated* role directly.

![Suisei Intro](/assets/images/advice/suihi.gif)

---

## User Pools vs. Identity Pools: Two Separate Flows

Much of the confusion around AWS Cognito comes from mixing up **Cognito User Pools** (an OIDC identity provider that authenticates users and issues ID/access JWTs) with **Cognito Identity Pools** (federated authorization that trades either a login token or an anonymous request for temporary AWS STS credentials).

Inside an Identity Pool, AWS supports two credential-exchange protocols that carry very different security properties:

```text
  Enhanced Flow (Recommended):
    Client ──► GetId ──► GetCredentialsForIdentity ──► Cognito calls STS internally
                                                       (Applies AmazonCognitoUnAuthedIdentitiesSessionPolicy
                                                        + inline scope-down policy for unauth callers)

  Classic / Basic Flow (Legacy):
    Client ──► GetId ──► GetOpenIdToken (JWT) ──► Client calls sts:AssumeRoleWithWebIdentity
                                                  (Bypasses Cognito's scope-down session policy!)
```

Look closely at what happens under the hood in each path. In **Enhanced Flow**, the browser sends an upstream `IdToken` inside the `Logins` map (`{"cognito-idp.<region>.amazonaws.com/<userPoolId>": "<jwt>"}`)—or omits `Logins` for a guest session—to `GetCredentialsForIdentity`. Cognito validates the upstream JWT signature, resolves the `IdentityId`, selects the target IAM role, and assumes it on the caller's behalf. Critically, for **unauthenticated** sessions in Enhanced Flow, Cognito automatically attaches `AmazonCognitoUnAuthedIdentitiesSessionPolicy` plus an inline scope-down session policy to the STS session; effective permissions become the intersection of the unauthenticated role's policies and that AWS-managed whitelist (covering Cognito Sync and Mobile Analytics/Pinpoint, while blocking IAM, STS, and arbitrary S3/DynamoDB mutations).

In **Classic (Basic) Flow** (`AllowClassicFlow: true`), Cognito hands a signed OIDC JWT (`GetOpenIdToken`) directly back to the client, and the client invokes `sts:AssumeRoleWithWebIdentity` itself. Because the client speaks to STS directly rather than letting Cognito broker the session, **it completely bypasses Cognito's automatic unauthenticated scope-down policy**—leaving only the IAM role's trust and permission policies between an anonymous caller and your AWS resources.

---

## Auditing Pool Flags and Role Resolution Fallbacks

When auditing an environment internally (or inspecting a client config in a Cloud CTF), examine both the Identity Pool configuration and its `RoleMappings` rules:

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

Three settings deserve immediate scrutiny here:

1. `AllowUnauthenticatedIdentities: true` lets anyone on the internet invoke `GetId` and `GetCredentialsForIdentity` with no upstream User Pool or social login. Because `GetId` creates persistent identity records inside your pool, unrestricted calls can also inflate identity counts or pollute Cognito Sync datasets.
2. `AllowClassicFlow: true` unlocks `GetOpenIdToken`, letting callers swap an unauthenticated token directly with STS if trust policies are sloppy or if a developer attached broad policies expecting Enhanced Flow's scope-down protection to save them.
3. `RoleMappings` with `AmbiguousRoleResolution: AuthenticatedRole` silently falls back to the default authenticated role whenever a user's JWT lacks the expected claim (for instance `cognito:groups` or `custom:role`) or fails a string-matching rule, rather than failing closed with `Deny`. Note also that if an Identity Pool only trusts a User Pool with `ServerSideTokenCheck: false`, Cognito verifies the JWT signature offline without checking whether the user's refresh/access session was revoked or the user was disabled in the User Pool until the token naturally expires.

---

## Why Missing the amr Condition Breaks Trust Policies

Look closely at the OIDC JWT returned by Cognito `GetOpenIdToken`. Its `aud` claim holds the `IdentityPoolId`, while its `amr` (Authentication Methods References) claim records whether the caller actually authenticated—for example `["unauthenticated"]` versus `["authenticated", "cognito-idp.us-east-1.amazonaws.com/us-east-1_AbCdEf123"]`.

Compare that against a common trust policy mistake on the pool's **authenticated** IAM role:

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

Because `cognito-identity.amazonaws.com:amr` is missing, STS only checks that the token came from Cognito (`iss: https://cognito-identity.amazonaws.com`) and carries the expected `aud`. If `AllowUnauthenticatedIdentities` and `AllowClassicFlow` are enabled—or if a second misconfigured identity pool in the account trusts the same IAM role—anyone can request an unauthenticated `GetOpenIdToken` and exchange it via `sts:AssumeRoleWithWebIdentity` for the **authenticated** role. Even worse, if the same role trusts `cognito-identity.amazonaws.com` without verifying `amr`, switching an app from a strict User Pool provider to an unauthenticated or social login provider (such as an unrestricted Facebook or Google OAuth client) quietly inherits full authenticated privileges.

In an authorized CTF or lab environment, you can verify unauthenticated credential issuance directly with `--no-sign-request`, and check whether `GetOpenIdToken` is exposed whenever `AllowClassicFlow` is active:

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

Running `aws sts get-caller-identity` with those temporary keys confirms which `AssumedRole` ARN was minted, and lets defenders test whether the attached policy exposes `s3:ListBucket`, `dynamodb:Scan`, or `lambda:InvokeFunction` to anonymous traffic. Note one important architectural takeaway: if a browser app genuinely needs unauthenticated access to public data, serve that data through **Amazon API Gateway + AWS Lambda** or CloudFront rather than handing anonymous clients direct IAM credentials via Classic Flow.

---

## Enforcing Tenant Isolation with Session Tags and CloudTrail

Hardening an Identity Pool requires locking down both the pool settings and the IAM trust policy on the authenticated role:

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

Notice two subtle requirements when implementing this cleanly:

- **Include `sts:TagSession` alongside `sts:AssumeRoleWithWebIdentity`:** If you map JWT claims such as `sub` or `custom:tenant_id` into Cognito `PrincipalTags` for fine-grained ABAC, omitting `sts:TagSession` from the trust policy breaks credential issuance at runtime. Once enabled, you can scope S3 prefixes (`arn:aws:s3:::app-uploads/${aws:PrincipalTag/sub}/*`) and DynamoDB partition keys (`dynamodb:LeadingKeys: ["${aws:PrincipalTag/sub}"]`) per user instead of sharing a flat bucket.
- **Keep `AllowClassicFlow: false` and fail closed:** Disable `AllowUnauthenticatedIdentities` unless anonymous guest access is explicitly required, set `AmbiguousRoleResolution` to `Deny` on all `RoleMappings`, and keep `ServerSideTokenCheck: true` on linked User Pool providers so Cognito validates user-pool revocations server-side.
- **Monitor STS and Cognito telemetry:** Watch CloudTrail for `GetOpenIdToken` calls (a telltale sign that Classic Flow is active) and alert on `AssumeRoleWithWebIdentity` events carrying `amr` values containing `unauthenticated` against non-guest roles.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/ai/ai.gif)
