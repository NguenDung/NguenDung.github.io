---
title: "Infrastructure-as-Code Security: Terraform State, OPA & Drift Detection"
description: "Catching public storage, wildcard IAM, and unencrypted volumes before apply — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2026-09-27"
slug: "playbook-terraform-policy-as-code-opa-checkov"
category: "Playbooks"
difficulty: "Intermediate"
tags: ["playbook", "cloud-security", "aws", "cicd-security"]
featured: false
comments: true
readingTime: 7
---

The worst cloud exposure I ever triaged didn't come from a developer hardcoding `0.0.0.0/0` in a pull request. It came from a third-party VPC module bump whose default variable flipped a flow-log bucket policy, combined with an emergency console rule that sat untracked in production for six weeks until an unrelated `terraform apply` blew it away. That gap—between what `.tf` files look like in code review and what Terraform actually sends to cloud APIs—is where most Infrastructure-as-Code security programs quietly fail.

If you want Terraform pipelines you can actually trust, you need controls across three stages: **remote state isolation**, **plan-time policy evaluation against `tfplan.json`**, and **scheduled read-only drift checks**.

![Suisei Intro](/assets/images/manpage/suipad.gif)

---

## Where Terraform's Threat Model Breaks

Teams often treat Terraform as a glorified YAML linter problem, running a static scanner on `.tf` files and calling it done. Under the hood, Terraform's execution model introduces three distinct risk surfaces that static HCL scanning cannot close on its own.

First, **state is a plaintext credential store**. Marking an attribute `sensitive = true` in HCL only redacts terminal stdout during `plan` and `apply`. Inside `terraform.tfstate`, Terraform still serializes every resource attribute in cleartext JSON under `resources[].instances[].attributes`—including `random_password` results, TLS private keys, RDS master passwords, and provider-issued bootstrap tokens. Any identity holding `s3:GetObject` on your state bucket effectively holds those secrets, and if S3 versioning is enabled, old state versions retain rotated secrets too.

Second, **HCL is not the evaluated configuration**. Terraform resolves `locals`, `for_each` loops, dynamic blocks, conditional expressions, and nested registry modules only when constructing its resource graph during `terraform plan`. A calling module might pass clean inputs while a submodule quietly sets `publicly_accessible = true` or synthesizes an IAM policy JSON document via `aws_iam_policy_document`. Scanning raw `.tf` files misses resolved values; evaluating the JSON representation of the binary plan catches them.

Third, **`terraform plan` itself executes code**. Even without apply permissions, `plan` evaluates `data "external"` blocks, provider plugin binaries, and `http` data sources. Allowing untrusted fork pull requests to trigger `terraform plan` inside a CI runner that holds broad cloud read credentials or private module tokens opens the door to credential exfiltration during planning.

State metadata adds one more operational detail: each state file tracks a monotonic `serial` integer and a UUID `lineage`. When engineers run manual `terraform state rm` or `terraform import` commands during an outage without locking and audit logging, state lineage diverges or resources silently drop out of management while still running in AWS.

```text
  PR (Fork / Branch)                  Protected main Merge
  ──────────────────                  ────────────────────
  [1] Checkov on HCL                  [4] OIDC -> Scoped Apply Role
  [2] terraform plan (ReadOnly)       [5] Re-verify plan + OPA gate
  [3] terraform show -json ─> OPA     [6] terraform apply ─> KMS S3 State
         │                                       │
         └─ blocks wildcard IAM /                └─ CloudTrail logs GetObject/
            unencrypted EBS /                       PutObject on state prefix
            public S3 before merge
```

---

## Locking Down Remote State and CI Runners

Before writing a single policy rule, lock down where state lives and which IAM roles touch it. Every environment (`dev`, `staging`, `prod`) should have its own state prefix or bucket, encrypted with a dedicated customer-managed KMS key so S3 read access alone cannot decrypt state without `kms:Decrypt`.

Terraform 1.10+ supports native S3 lockfiles (`use_lockfile = true`), which eliminates separate DynamoDB lock tables while still preventing concurrent state corruption via conditional `PutObject` (`If-None-Match`) writes:

```hcl
terraform {
  required_version = ">= 1.10.0"

  backend "s3" {
    bucket       = "org-tfstate-prod-us-east-1"
    key          = "networking/vpc/terraform.tfstate"
    region       = "us-east-1"
    encrypt      = true
    kms_key_id   = "arn:aws:kms:us-east-1:111122223333:key/8a9b0c1d-example"
    use_lockfile = true
  }
}
```

Pair this backend config with an S3 bucket policy that explicitly denies `s3:PutObject` when `s3:x-amz-server-side-encryption` is not `aws:kms`, and denies any action when `aws:SecureTransport` is `false`. On the CI side, commit `.terraform.lock.hcl` with provider checksums for your CI runner architecture (`linux_amd64`), and strictly split **PR plan roles** (read-only on target cloud accounts, no state write access) from **merge apply roles** (scoped to the workspace's target account via GitHub OIDC `sub` claims matching `repo:org/infra:ref:refs/heads/main`).

---

## Plan-Time Policy Gates with Checkov and OPA

Checkov and Open Policy Agent (OPA / Conftest) solve different parts of the problem, and running both gives you breadth without sacrificing precision.

**Checkov** works directly on HCL directories and excels at catching baseline cloud misconfigurations fast—before `terraform init` even downloads providers. However, suppressions (`#checkov:skip=CKV_AWS_...`) need strict hygiene; unreviewed skips without a linked ticket and expiry date quietly hollow out your baseline.

**OPA with Conftest** evaluates `tfplan.json` produced by `terraform show -json tfplan.bin`. When writing Rego rules against `tfplan.json`, watch out for a classic edge case: **`after_unknown` fields**. On resource creation, computed fields (such as an ARN or server-side ID) appear in `rc.change.after_unknown` as `true` and are absent from `rc.change.after`. If your Rego rule checks `not rc.change.after.kms_key_id` without checking `after_unknown`, you can trigger false positives on valid computed references—or worse, miss a default `false` boolean if you don't handle `null` vs `false` explicitly.

Here is a practical Rego policy (`policy/aws_guardrails.rego`) covering unencrypted EBS volumes, incomplete S3 public access blocks, and wildcard IAM statements:

```rego
package terraform.guardrails

import rego.v1

_mutating_actions := {"create", "update"}

_is_mutating(rc) if {
    some action in rc.change.actions
    action in _mutating_actions
}

deny contains msg if {
    rc := input.resource_changes[_]
    rc.type == "aws_ebs_volume"
    _is_mutating(rc)
    rc.change.after.encrypted != true
    not rc.change.after_unknown.encrypted
    msg := sprintf("Unencrypted EBS volume blocked: %s", [rc.address])
}

deny contains msg if {
    rc := input.resource_changes[_]
    rc.type == "aws_s3_bucket_public_access_block"
    _is_mutating(rc)
    after := rc.change.after
    not (
        after.block_public_acls == true and
        after.block_public_policy == true and
        after.ignore_public_acls == true and
        after.restrict_public_buckets == true
    )
    msg := sprintf("S3 Public Access Block must enable all four flags: %s", [rc.address])
}

deny contains msg if {
    rc := input.resource_changes[_]
    rc.type == "aws_iam_policy"
    _is_mutating(rc)
    is_string(rc.change.after.policy)
    policy := json.unmarshal(rc.change.after.policy)
    stmt := policy.Statement[_]
    stmt.Effect == "Allow"
    _has_wildcard(stmt.Action)
    _has_wildcard(stmt.Resource)
    msg := sprintf("Wildcard IAM policy (*:*) blocked: %s", [rc.address])
}

_has_wildcard(val) if val == "*"
_has_wildcard(val) if {
    is_array(val)
    "*" in val
}
```

Notice `_has_wildcard`: IAM `Action` and `Resource` fields can be either a scalar string `"*"` or an array `["*"]`, and checking only `stmt.Action == "*"` misses array-form wildcards generated by `aws_iam_policy_document`. Also notice the `is_string(rc.change.after.policy)` guard—when an IAM policy interpolates an ARN from a brand-new resource created in the same plan (such as a newly provisioned KMS key or SQS queue), `rc.change.after.policy` is `null` and `rc.change.after_unknown.policy` becomes `true`. Writing Rego that crashes on `json.unmarshal(null)` or treats unknown policies as passing creates blind spots across multi-resource modules; flag unknown policy documents for manual review or separate `aws_iam_policy_document` evaluation instead of silently skipping them.

Wire both gates into your pull-request workflow (`.github/workflows/iac-security.yml`) so unprivileged PR jobs fail before human review wastes time on non-compliant diffs:

```yaml
name: IaC Security Gate
on:
  pull_request:
    paths: ["infra/**"]

permissions:
  id-token: write
  contents: read

jobs:
  plan-and-verify:
    runs-on: ubuntu-latest
    defaults:
      run:
        working-directory: infra
    steps:
      - uses: actions/checkout@v4
      - name: Run Checkov Static Scan
        run: checkov -d . --framework terraform --compact --quiet
      - name: Generate Binary & JSON Plan
        run: |
          terraform init -input=false
          terraform plan -lock=false -out=tfplan.bin
          terraform show -json tfplan.bin > tfplan.json
      - name: Evaluate OPA Policy Gate
        run: conftest test tfplan.json -p ../policy/
```

---

## Catching Out-of-Band Drift Safely

Even a watertight PR pipeline cannot prevent an on-call engineer from opening a security group port in the AWS Console at 3:00 AM. If you run a full `terraform plan` on a schedule, pending code changes in `main` get mixed together with real live infrastructure drift, creating noisy alerts.

Instead, run **`terraform plan -refresh-only`** with `-detailed-exitcode` using a read-only role. Refresh-only mode compares live cloud APIs directly against the existing state file without proposing HCL-driven changes, and exit codes give your pipeline an unambiguous signal:

```bash
# 1. Verify OPA policy rejects non-compliant plan locally
conftest test tfplan.json -p policy/
# FAIL - tfplan.json - terraform.guardrails - Unencrypted EBS volume blocked: aws_ebs_volume.logs

# 2. Scheduled drift check using a ReadOnly IAM role
terraform plan -refresh-only -detailed-exitcode -no-color -out=drift.bin
# Exit codes:
#   0 = No drift detected
#   1 = Error running plan
#   2 = Infrastructure drift detected (alert SOC / platform Slack)

# 3. Inspect exact drifted resources when exit code is 2
terraform show -json drift.bin | jq -r '.resource_changes[] | select(.change.actions != ["no-op"]) | "\(.address): \(.change.actions)"'
```

Routing exit code `2` with the filtered `jq` summary to a platform/SOC channel surfaces console modifications within hours instead of weeks—and prevents blind applies from accidentally reverting an active incident mitigation.

---

## Hardening Notes for Platform Teams

- **Never put long-lived secrets in Terraform state when avoidable:** Pre-provision secrets outside Terraform (or rotate them immediately via Secrets Manager rotation Lambdas) so state JSON doesn't hold active database credentials.
- **Guard external data sources and provider locks:** Require `.terraform.lock.hcl` in Git, restrict `provider` sources to your allowlisted registry namespace, and block PR workflows from running `plan` on untrusted forks without maintainer approval.
- **Alert on state bucket access:** Enable CloudTrail S3 data events on your state prefix; unexpected `GetObject` calls outside your CI OIDC role ARN are a high-signal credential-hunting indicator.
- **Audit Checkov skips in code review:** Require a linked issue ID and rationale on every `#checkov:skip` annotation so temporary exceptions don't become permanent blind spots.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/re/sui.gif)
