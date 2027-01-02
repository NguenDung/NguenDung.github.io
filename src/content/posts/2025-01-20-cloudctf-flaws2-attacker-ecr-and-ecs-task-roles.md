---
title: "Cloud CTF — flAWS2: Public ECR Images & Least-Privilege ECS Task Roles"
description: "Auditing container registries, removing embedded secrets, and scoping task IAM roles — practical walkthrough, root-cause analysis, and defensive engineering checklist."
pubDate: "2025-03-29"
slug: "cloudctf-flaws2-attacker-ecr-and-ecs-task-roles"
category: "Linux"
series: "cloudctf"
seriesOrder: 3
difficulty: "Intermediate"
tags: ["cloudctf", "cloud-security", "aws", "docker"]
officialUrl: "https://flaws.cloud/"
featured: false
comments: true
readingTime: 6
---

Writing `RUN rm -f .env` in a `Dockerfile` feels like cleanup, yet it deletes nothing from the registry. An OCI container image is an append-only stack of immutable tar layers, so a deleted file merely gains a `.wh.` whiteout marker in a later layer while the original bytes stay downloadable in the registry. **flAWS2** builds an entire attack chain on that container reality: an overly permissive **Amazon ECR** repository leaks image secrets, and an over-scoped **Amazon ECS** task role turns an application bug into cloud-plane compromise.

![Suisei Intro](/assets/images/bandit/suipad.gif)

---

## Pulling and Unpacking ECR Layers Without Running Code

In the flAWS2 attacker track, initial recon surfaces an ECR repository whose resource policy lets any authenticated AWS caller pull images (`ecr:BatchGetImage` and `ecr:GetDownloadUrlForLayer` granted to `"Principal": "*"`). When reviewing an unknown image in a lab or incident response, you never want to execute `docker run`—a malicious entrypoint could phone home or pivot on your workstation.

Instead, inspect metadata and extract layers offline using `docker history --no-trunc`, `docker save`, or `skopeo`:

```bash
# 1. Inspect repository policy and pull the image without executing it
$ aws ecr get-repository-policy --repository-name flaws2-demo --region us-east-1

$ aws ecr get-login-password --region us-east-1 \
  | docker login --username AWS --password-stdin 653711331788.dkr.ecr.us-east-1.amazonaws.com

$ docker pull 653711331788.dkr.ecr.us-east-1.amazonaws.com/flaws2-demo:latest
$ docker history --no-trunc 653711331788.dkr.ecr.us-east-1.amazonaws.com/flaws2-demo:latest
IMAGE          CREATED BY                                                      SIZE
sha256:9c1a... /bin/sh -c #(nop) ENV AWS_ACCESS_KEY_ID=AKIA...                 0B
sha256:4b82... /bin/sh -c pip install -r requirements.txt && python app.py     42.1MB

# 2. Export the image archive and search raw layer tarballs (including whiteout files)
$ mkdir -p /tmp/ecr-audit && docker save 653711331788.dkr.ecr.us-east-1.amazonaws.com/flaws2-demo:latest | tar -xC /tmp/ecr-audit
$ jq -r '.[0].Layers[]' /tmp/ecr-audit/manifest.json
$ for layer in $(jq -r '.[0].Layers[]' /tmp/ecr-audit/manifest.json); do
    tar -tf "/tmp/ecr-audit/$layer" | grep -E '\.env|\.wh\.|credentials'
  done
```

Under the hood, an OCI image is a `manifest.json` (or multi-architecture manifest index—use `docker manifest inspect` if an image ships separate `amd64` and `arm64` variants) pointing to an image configuration JSON and an ordered array of gzipped layer tarballs. Both `ENV` variables baked into that config JSON and files removed in subsequent `RUN` steps remain intact inside individual layer blobs; overlayfs only hides deleted paths at container runtime by writing zero-byte `.wh.<filename>` or `.wh..wh..opq` whiteout entries in upper layers. Even `ARG` values passed via `--build-arg` can show up verbatim in the image's `history` array unless you use BuildKit `--mount=type=secret` and multi-stage builds.

---

## Inside the ECS Task Credential Boundary

Once inside the running ECS application—often through Server-Side Request Forgery (SSRF) or command injection—the credential retrieval path looks very different from EC2:

```text
  EC2 Host (IMDSv2)
    └─► 169.254.169.254  (Requires PUT /latest/api/token -> blocks GET-only SSRF)

  ECS Task Container (Fargate / awsvpc)
    └─► 169.254.170.2$AWS_CONTAINER_CREDENTIALS_RELATIVE_URI
          (Single GET with secret relative UUID path -> returns Task Role STS JSON)
```

In ECS, the platform injects `AWS_CONTAINER_CREDENTIALS_RELATIVE_URI` (for example `/v2/credentials/<uuid>`) into the container's environment. AWS SDKs automatically query `http://169.254.170.2${AWS_CONTAINER_CREDENTIALS_RELATIVE_URI}` to obtain short-lived STS credentials for the **Task Role**:

```bash
# Inside an ECS container, AWS SDKs query the task credentials endpoint automatically
$ curl -s "http://169.254.170.2${AWS_CONTAINER_CREDENTIALS_RELATIVE_URI}" | jq '{RoleArn, Expiration}'
{
  "RoleArn": "arn:aws:iam::653711331788:role/ecs-overprivileged-task-role",
  "Expiration": "2025-03-29T16:42:10Z"
}
```

Notice the subtle trade-off compared to EC2 IMDSv2. On one hand, a blind `GET`-only SSRF cannot easily guess the random UUID in `AWS_CONTAINER_CREDENTIALS_RELATIVE_URI`, and the separate ECS Task Metadata Endpoint (`$ECS_CONTAINER_METADATA_URI_V4`) only returns task/container JSON—cluster name, task ARN, ENI IP, and image digest—without exposing IAM credentials directly. On the other hand, if the application leaks environment variables via `/proc/self/environ` LFI, a debug diagnostics page, or an unhandled stack dump—or if an attacker lands code execution—a single `GET` request to `169.254.170.2` returns active STS keys because the endpoint does not enforce a `PUT` session token handshake like IMDSv2.

Watch out for one legacy ECS cluster pitfall as well: on EC2-backed ECS clusters running `bridge` networking (rather than `awsvpc`), forgetting to set `ECS_AWSVPC_BLOCK_IMDS=true` or failing to enforce IMDSv2 with a hop-limit of `1` on the host EC2 instance lets a compromised container reach `169.254.169.254` and steal the *underlying EC2 container instance* role, which often holds broad ECS agent permissions across every task on the host.

---

## Decoupling Execution Roles, Task Roles, and Secrets

The cleanest architectural boundary in ECS separates two distinct IAM roles inside every task definition:

1. **`executionRoleArn` (Platform Startup Only):** Used exclusively by the ECS agent *before* your application starts to pull private ECR images, push container logs to CloudWatch, and resolve `secrets` from AWS Secrets Manager or SSM Parameter Store.
2. **`taskRoleArn` (Application Runtime Only):** Assumed by your running container code via `169.254.170.2`. Scope this role to the exact data-plane actions the service needs—for example `s3:GetObject` on a single prefix—and optionally bind `aws:SourceVpce` if tasks run in private subnets behind a VPC Gateway Endpoint.

When you inject secrets through the task definition's `secrets` block rather than plaintext `environment` entries or `Dockerfile` `ENV` lines, the ECS agent fetches the secret using `executionRoleArn` and mounts it into memory at boot. Your application never needs `secretsmanager:GetSecretValue` permissions in `taskRoleArn`:

```json
{
  "family": "web-api-hardened",
  "networkMode": "awsvpc",
  "requiresCompatibilities": ["FARGATE"],
  "executionRoleArn": "arn:aws:iam::123456789012:role/ecsTaskExecutionRole",
  "taskRoleArn": "arn:aws:iam::123456789012:role/webApiAppTaskRole",
  "containerDefinitions": [
    {
      "name": "api",
      "image": "123456789012.dkr.ecr.us-east-1.amazonaws.com/web-api@sha256:abcdef...",
      "readonlyRootFilesystem": true,
      "user": "10001:10001",
      "secrets": [
        {
          "name": "DB_PASSWORD",
          "valueFrom": "arn:aws:secretsmanager:us-east-1:123456789012:secret:prod/web-api/db-AbCdEf"
        }
      ]
    }
  ]
}
```

Pinning `readonlyRootFilesystem: true`, running as non-root (`10001:10001`), and referencing an immutable `@sha256:` image digest eliminates whole classes of persistence and supply-chain tampering at the same time (pair `readonlyRootFilesystem` with a small `mountPoints` scratch volume if your runtime writes temp files or PIDs to `/tmp`).

---

## Registry Hardening, Immutability, and Runtime Detection

Close the registry side with an ECR repository policy scoped strictly to your AWS Organization (`aws:PrincipalOrgID`)—never leave `Principal: "*"` unrestricted on private ECR repositories:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "AllowOrgPullOnly",
      "Effect": "Allow",
      "Principal": "*",
      "Action": [
        "ecr:BatchCheckLayerAvailability",
        "ecr:BatchGetImage",
        "ecr:GetDownloadUrlForLayer"
      ],
      "Condition": {
        "StringEquals": {
          "aws:PrincipalOrgID": "o-example12345"
        }
      }
    }
  ]
}
```

Pair that policy with four operational guardrails across build and runtime:

- **Enable ECR Tag Immutability and Enhanced Scanning:** Set `imageTagMutability` to `IMMUTABLE` so compromised CI runners cannot silently overwrite `:prod` tags, and enable ECR Enhanced Scanning (`scanOnPush`) alongside pre-push secret scanners (`gitleaks` or `trufflehog`) in CI. Note also that private ECR repositories should enforce `kms` or AES-256 encryption at rest and expire untagged manifests with a lifecycle policy so stale, vulnerable layers don't linger for months.
- **Keep Build Credentials Out of Layers:** Use Docker BuildKit secret mounts (`RUN --mount=type=secret,id=pip_conf ...`) and multi-stage builds so private registry tokens never touch committed filesystem layers.
- **Lock Down Outbound Link-Local Access:** In any service handling user-supplied URLs, block `169.254.0.0/16` (both `169.254.169.254` and `169.254.170.2`), private RFC1918 ranges, and HTTP redirects in a hardened egress client, and deploy tasks in `awsvpc` mode. Remember that HTTP redirects (`302 Found` pointing to `http://169.254.170.2/...`) bypass naive pre-flight URL validators unless you validate resolved IP addresses after every hop.
- **Detect Off-Cluster Credential Use in CloudTrail:** Every ECS task session carries `userIdentity.sessionContext.sessionIssuer.arn` and runs from known VPC NAT/endpoint IPs. Alert immediately if a task role's STS credentials appear in CloudTrail from an external residential or hosting-provider IP address.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/aboutme/imin.gif)
