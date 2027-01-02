---
title: "Cloud CTF — flAWS Lv1: Public S3 Buckets & Account-Level Block Public Access"
description: "Enforcing S3 Block Public Access and auditing bucket policies with AWS Config — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-03-12"
slug: "cloudctf-flaws-1-public-s3-bucket-and-block-public"
category: "Linux"
series: "cloudctf"
seriesOrder: 1
difficulty: "Beginner"
tags: ["cloudctf", "cloud-security", "aws", "recon"]
officialUrl: "https://flaws.cloud/"
featured: false
comments: true
readingTime: 5
---

Point `curl` at `flaws.cloud` and you hit a static webpage. Point the AWS CLI at the same bucket name and you walk away with the entire file tree, including hidden HTML pages nobody linked from the navigation bar. **flAWS Level 1** looks simple on the surface, yet it exposes a mistake that still shows up in production S3 deployments: teams configure a bucket for static hosting and accidentally open `s3:ListBucket` on the REST API alongside `s3:GetObject`.

![Suisei Intro](/assets/images/manpage/suipad.gif)

---

## Two Endpoints, One Bucket

Because S3 bucket names share a global namespace and virtual-hosted-style DNS maps custom domains directly to bucket names, resolving `flaws.cloud` tells you both the hosting region and the exact bucket identifier. A quick `dig` lookup confirms the IP belongs to Amazon's `us-west-2` S3 static website pool:

```bash
# 1. Confirm the backing AWS endpoint via DNS
$ dig +short flaws.cloud
52.218.192.11
$ dig +short -x 52.218.192.11
s3-website-us-west-2.amazonaws.com.

# 2. Probe HTTP headers vs anonymous S3 REST listing
$ curl -sI http://flaws.cloud | grep -iE 'server|x-amz'
Server: AmazonS3
x-amz-id-2: ...
x-amz-request-id: ...

$ aws s3 ls s3://flaws.cloud --no-sign-request --region us-west-2
2017-02-27 01:59:28       2575 hint1.html
2017-02-27 01:59:28       1707 hint2.html
2017-02-27 01:59:28       1050 index.html
2017-03-04 04:29:03       1042 secret-dd02c7c.html
```

Here is the subtlety that trips up defenders: Amazon S3 serves a bucket over **two distinct HTTP endpoints** with completely different behavior:

1. **The S3 Static Website Endpoint** (`flaws.cloud.s3-website-us-west-2.amazonaws.com`): Serves `index.html` at `/`, renders custom `404` documents, supports redirects, and only speaks plain HTTP. Requesting `/` never dumps a directory listing in your browser.
2. **The S3 REST API Endpoint** (`flaws.cloud.s3.us-west-2.amazonaws.com`): Speaks the XML object API. Sending an unauthenticated `GET /?list-type=2` (which `aws s3 ls --no-sign-request` issues under the hood) returns an XML `ListBucketResult` containing every object key, size, ETag, and last-modified timestamp whenever `s3:ListBucket` is granted publicly.

Because `secret-dd02c7c.html` relies purely on an unguessable filename, exposing `s3:ListBucket` collapses that assumption immediately. Note also that passing `--no-sign-request` sends an anonymous HTTP request without SigV4 headers; if a policy uses `"Principal": "*"` with no conditions, anonymous callers and external AWS accounts receive identical access.

---

## Why S3 Access Keeps Catching Teams Off Guard

When S3 evaluates an incoming request, it does not just read the bucket policy in isolation. It checks **Block Public Access** overrides, the **bucket policy**, legacy **bucket/object ACLs**, and any **IAM identity policies** (if the caller is authenticated):

```text
  Caller (Anonymous / External AWS Account)
         │
         ▼
  ┌──────────────────────────────────────────┐
  │  1. S3 Block Public Access (Account/Bkt) │──► Any true flag overrides public grants
  └──────────────────────────────────────────┘
         │ (if not blocked)
         ▼
  ┌──────────────────────────────────────────┐
  │  2. Bucket Policy  +  Legacy ACLs        │──► s3:ListBucket vs s3:GetObject
  └──────────────────────────────────────────┘
         │ (explicit Allow, no explicit Deny)
         ▼
  Object / XML ListBucketResult Returned
```

Two misconfigurations routinely overlap in starter setups:

- **Wildcard Actions or Over-Broad Bucket Grants:** Copying a snippet that grants `"Action": ["s3:GetObject", "s3:ListBucket"]`—or `"s3:*"`—to `"Principal": "*"` on both `arn:aws:s3:::bucket` and `arn:aws:s3:::bucket/*`. Notice the ARN difference: `s3:ListBucket` operates on the **bucket ARN**, whereas `s3:GetObject` operates on the **object ARN** (`/*`). A static site only ever needs object reads, never bucket listing.
- **Misunderstanding Legacy ACL Groups:** S3 ACLs include a predefined group called `AuthenticatedUsers`. Many engineers assume that means "users authenticated to our application." In reality, `AuthenticatedUsers` means **any valid AWS account anywhere in the world**. Using `--acl authenticated-read` effectively opens objects to millions of external AWS accounts.

For modern web hosting, avoid public S3 buckets altogether. Keep the bucket completely private and place Amazon CloudFront in front of it using **Origin Access Control (OAC)**, scoped to your exact distribution ARN:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "AllowCloudFrontServicePrincipalReadOnly",
      "Effect": "Allow",
      "Principal": {
        "Service": "cloudfront.amazonaws.com"
      },
      "Action": "s3:GetObject",
      "Resource": "arn:aws:s3:::example-private-site-bucket/*",
      "Condition": {
        "StringEquals": {
          "AWS:SourceArn": "arn:aws:cloudfront::123456789012:distribution/EDFDVBD6EXAMPLE"
        }
      }
    }
  ]
}
```

The `AWS:SourceArn` condition matters here: without it, *any* CloudFront distribution in *any* AWS account could point at your bucket origin and serve your private objects (a classic confused-deputy flaw).

---

## Locking the Door at the Account Boundary

Individual bucket policies drift over time as contractors, CI jobs, or emergency hotfixes touch production. **S3 Account-Level Block Public Access (BPA)** solves this structurally by acting as a hard ceiling across every bucket in the account. Understanding what each of the four booleans actually controls helps when rolling it out to older accounts:

- `BlockPublicAcls`: Rejects `PutObject` or `PutBucketAcl` requests that specify a public ACL (fails the upload/deploy immediately).
- `IgnorePublicAcls`: Forces S3 to ignore existing public ACLs on buckets and objects at evaluation time—useful for stopping exposure immediately without breaking uploaders first.
- `BlockPublicPolicy`: Rejects `PutBucketPolicy` calls that would make the bucket public.
- `RestrictPublicBuckets`: Restricts access to buckets that already have a public policy so only AWS service principals and authorized users within the bucket owner's account can reach them.

Enable all four flags via `s3control` once you have audited any intentional public buckets:

```bash
# Enable all four S3 Block Public Access guardrails at the AWS account level
aws s3control put-public-access-block \
  --account-id 123456789012 \
  --public-access-block-configuration \
    "BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true"

# Verify the account-level configuration
aws s3control get-public-access-block --account-id 123456789012
```

In Terraform, pair account-level BPA with `BucketOwnerEnforced` object ownership. Setting `BucketOwnerEnforced` disables ACLs on the bucket altogether, eliminating the risk of a CI script passing `--acl public-read` and guaranteeing that IAM and bucket policies are the single source of truth:

```hcl
resource "aws_s3_account_public_access_block" "org_baseline" {
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_ownership_controls" "disable_acls" {
  bucket = aws_s3_bucket.site_origin.id
  rule {
    object_ownership = "BucketOwnerEnforced"
  }
}
```

---

## Keeping Public Exposure Out of CI/CD and Production

Once BPA is enabled, verify that nobody can silently punch holes in it later:

- **AWS Config Managed Rules:** Turn on `s3-account-level-public-access-blocks-periodic`, `s3-bucket-public-read-prohibited`, and `s3-bucket-public-write-prohibited` with automated remediation or SNS alerts to your security channel.
- **IAM Access Analyzer for S3:** Enable an organization-level analyzer so any bucket shared publicly—or shared cross-account outside your AWS Organization—triggers a finding showing the exact policy statement or ACL grant responsible.
- **Post-Deploy CLI Assertions:** In CI/CD pipelines, run `aws s3api get-bucket-policy-status --bucket <name>` and `aws s3api get-public-access-block --bucket <name>`, failing the pipeline if `PolicyStatus.IsPublic` evaluates to `true`.
- **Protect BPA with an Organization SCP:** Attach a Service Control Policy denying `s3:PutAccountPublicAccessBlock` and `s3:DeleteAccountPublicAccessBlock` for everyone except your central platform-security automation role, so an account admin cannot turn BPA off during troubleshooting and forget to turn it back on.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/krypton/sui.gif)
