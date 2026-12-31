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
readingTime: 4
---

Konmachi — **SuiiKawaii** here! 👋✨ Cloud misconfigurations rarely start with exotic zero-days—more often they begin with a single permissive policy on object storage. **flAWS Level 1** is the classic warm-up demonstrating how enabling S3 static website hosting without tightening `s3:ListBucket` exposes every file in a bucket to anonymous enumeration, and how **S3 Block Public Access (BPA)** eliminates that entire failure mode.

![Suisei Intro](/assets/images/picoctf/suisei-3.gif)

---

## 1. Challenge Context & Initial Reconnaissance

Starting from `flaws.cloud`, standard DNS reconnaissance resolves the domain to an AWS IP range, and reverse DNS points directly to an Amazon S3 static website endpoint in `us-west-2`. Because S3 bucket names share a global namespace and virtual-hosted-style routing matches the custom domain name, the bucket itself is named `flaws.cloud`.

In a healthy static website deployment, anonymous visitors should only be able to `GetObject` on explicitly published web assets (or better yet, fetch through CloudFront with S3 kept private). In Level 1, however, an anonymous AWS CLI call reveals that bucket listing is open to the internet:

```bash
# 1. Confirm the backing AWS endpoint via DNS
$ dig +short flaws.cloud
52.218.192.11
$ dig +short -x 52.218.192.11
s3-website-us-west-2.amazonaws.com.

# 2. Test anonymous S3 listing in the bucket's region
$ aws s3 ls s3://flaws.cloud --no-sign-request --region us-west-2
2017-02-27 01:59:28       2575 hint1.html
2017-02-27 01:59:28       1707 hint2.html
2017-02-27 01:59:28       1050 index.html
2017-03-04 04:29:03       1042 secret-dd02c7c.html
```

Because `s3:ListBucket` was granted publicly, security-by-obscurity filenames like `secret-dd02c7c.html` are immediately discoverable. Note the distinction between S3's **static website endpoint** (`s3-website-us-west-2.amazonaws.com`), which serves `index.html` and HTTP `404` pages over plain HTTP, and the **S3 REST API endpoint** (`flaws.cloud.s3.us-west-2.amazonaws.com`), which returns the XML `ListBucketResult` whenever `s3:ListBucket` is open. Even if a website hides directory indexes on its HTTP frontend, querying the REST endpoint via the AWS CLI still lists every object key.

---

## 2. Root Cause: Policy Over-Permission & S3 Authorization Layers

Amazon S3 evaluates access across **bucket policies**, **legacy ACLs**, **IAM user/role policies**, and **S3 Block Public Access** settings. When teams configure a static website quickly, two mistakes commonly overlap:

1. **Granting `"Action": "s3:*"` or `["s3:GetObject", "s3:ListBucket"]` to `"Principal": "*"`**, allowing anyone on the internet to enumerate keys, not just fetch `index.html`.
2. **Leaving legacy ACLs enabled**, where an individual object uploaded with `--acl public-read` or a bucket ACL granting `AllUsers` `READ` bypasses expectations.

Compare a broken public bucket policy against a modern CloudFront **Origin Access Control (OAC)** pattern where the bucket remains completely private:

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

Notice there is no `s3:ListBucket` grant to `*`, and `s3:GetObject` is strictly scoped to a specific CloudFront distribution ARN.

---

## 3. Enforcing Account-Level Block Public Access

Rather than trusting every engineer to write flawless bucket policies forever, enable **S3 Account-Level Block Public Access**. Even if someone later attaches a wildcard bucket policy or uploads an object with a public ACL, BPA acts as an account-wide override that denies public access at evaluation time.

```bash
# Enable all four S3 Block Public Access guardrails at the AWS account level
aws s3control put-public-access-block \
  --account-id 123456789012 \
  --public-access-block-configuration \
    "BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true"

# Verify the account-level configuration
aws s3control get-public-access-block --account-id 123456789012
```

If you manage infrastructure via Terraform, encode both account-level BPA and `BucketOwnerEnforced` object ownership (which disables ACLs altogether) directly in code:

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

## 4. Continuous Auditing & Verification

Account baselines still need drift detection—especially in multi-account AWS Organizations where legacy workloads might request exemptions, or where an engineer applies a bucket-level exception before an Organization SCP locks it down:

- **AWS Config Rules:** Enable `s3-account-level-public-access-blocks-periodic`, `s3-bucket-public-read-prohibited`, and `s3-bucket-public-write-prohibited` to flag non-compliant buckets automatically and trigger remediation playbooks.
- **IAM Access Analyzer for S3:** Continuously surfaces any bucket shared externally or publicly across an account or organization, showing exact policy statements or ACL grants responsible.
- **Verify per-bucket status in CI/CD:** Run `aws s3api get-bucket-policy-status --bucket <name>` and `aws s3api get-public-access-block --bucket <name>` after deployments, failing pipelines whenever `IsPublic` evaluates to `true` unexpectedly.
- **Enforce guardrails with AWS Organizations SCPs:** Attach a Service Control Policy denying `s3:DeleteAccountPublicAccessBlock` and `s3:PutAccountPublicAccessBlock` modifications outside your central platform security role so individual accounts cannot disable BPA during troubleshooting.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/suihi.gif)
