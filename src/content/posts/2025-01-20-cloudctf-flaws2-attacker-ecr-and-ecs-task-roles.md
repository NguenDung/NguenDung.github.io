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
readingTime: 4
---

Konmachi — **SuiiKawaii** here! 👋✨ Moving from EC2 VMs to containers changes how AWS identities and artifacts interact—without eliminating classic credential leaks. **flAWS2** illustrates a real-world attack chain across **Amazon ECR** and **Amazon ECS**: an overly permissive container registry leaks image layers containing secrets, while an over-scoped ECS Task Role turns a single container compromise or SSRF into full lateral movement.

![Suisei Intro](/assets/images/picoctf/suisei-9.gif)

---

## 1. Challenge Context: Public ECR Repositories & Layer Inspection

In the flAWS2 attacker scenario, early enumeration reveals an Amazon ECR repository (`level3` / `flaws2`) whose repository policy permits any authenticated AWS account—or anonymous callers on ECR Public—to pull images (`Principal: "*"` on `ecr:BatchGetImage` and `ecr:GetDownloadUrlForLayer`). Because container images are immutable archives of every `RUN`, `COPY`, and `ENV` instruction in a `Dockerfile`, pulling the manifest lets an analyst inspect historical layers offline—even files deleted in later `RUN rm` commands!

During lab triage, you never need to execute an untrusted container with `docker run` just to read its configuration; `docker history --no-trunc`, `skopeo copy`, or extracting layer tarballs into a read-only scratch directory reveals embedded artifacts safely:

```bash
# Authenticate to ECR from a sandbox, inspect the repository policy, and review layer history
$ aws ecr get-repository-policy --repository-name flaws2-demo --region us-east-1

$ aws ecr get-login-password --region us-east-1 \
  | docker login --username AWS --password-stdin 653711331788.dkr.ecr.us-east-1.amazonaws.com

$ docker pull 653711331788.dkr.ecr.us-east-1.amazonaws.com/flaws2-demo:latest
$ docker history --no-trunc 653711331788.dkr.ecr.us-east-1.amazonaws.com/flaws2-demo:latest
IMAGE          CREATED BY                                                      SIZE
sha256:9c1a... /bin/sh -c #(nop) ENV AWS_ACCESS_KEY_ID=AKIA...                 0B
sha256:4b82... /bin/sh -c pip install -r requirements.txt && python app.py     42.1MB
```

Baking credentials into `ENV`, `ARG`, or un-squashed intermediate layers means anyone who can read the ECR repository can extract them offline with `docker save` and `tar`.

---

## 2. The ECS Task Metadata Endpoint Boundary

Unlike standard EC2 instances—which retrieve instance profile credentials from `169.254.169.254`—containers running on **Amazon ECS (Fargate or EC2 launch type)** obtain their **ECS Task Role** STS credentials from a local link-local endpoint specified in `$AWS_CONTAINER_CREDENTIALS_RELATIVE_URI`:

```bash
# Inside an ECS container, AWS SDKs query the task credentials endpoint automatically
$ curl -s "http://169.254.170.2${AWS_CONTAINER_CREDENTIALS_RELATIVE_URI}" | jq '{RoleArn, Expiration}'
{
  "RoleArn": "arn:aws:iam::653711331788:role/ecs-overprivileged-task-role",
  "Expiration": "2025-03-29T16:42:10Z"
}
```

If the running web container exposes an arbitrary URL-fetch / SSRF vulnerability (or executes untrusted commands), an attacker reaching `http://169.254.170.2$AWS_CONTAINER_CREDENTIALS_RELATIVE_URI` receives temporary `AccessKeyId`, `SecretAccessKey`, and `Token` values. Notice that unlike EC2 IMDSv2—which requires a `PUT` session token header (`X-aws-ec2-metadata-token`) that blocks simple `GET`-only SSRF—the ECS Task Credentials endpoint relies on network reachability within the task's container namespace and a single `GET` request carrying the relative URI token. Whenever that task role holds broad `s3:*`, `ecr:*`, or `iam:List*` permissions, a web bug escalates straight into cloud-plane control.

---

## 3. Separating Execution Roles, Task Roles & Runtime Secrets

The cleanest architectural fix in ECS is strictly separating the **Task Execution Role** (used solely by the ECS agent to pull ECR images and resolve secrets before container boot) from the **Task Role** (assumed by the application process at runtime).

Never inject database passwords or API keys via `Dockerfile` `ENV` statements or plaintext `environment` blocks. Instead, reference **AWS Secrets Manager** or **SSM Parameter Store** in the `secrets` array of the ECS task definition:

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

Now the application code never holds `secretsmanager:GetSecretValue` permissions at runtime—only `ecsTaskExecutionRole` needs that permission during task startup.

---

## 4. Locking Down ECR Policies & Auditing Task Privileges

Finally, restrict ECR repository policies to explicit AWS account or organization principals, enable ECR Enhanced Scanning on push, and scope the application `taskRoleArn` down to exact bucket prefixes and actions:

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

Pair this policy with three operational controls across your container pipeline:

- **Scan images before push:** Run secret scanners (`trufflehog` / `gitleaks`) on the built image filesystem in CI and enable ECR Enhanced Scanning (`scanOnPush`) so vulnerable packages and stray credentials never reach production registries.
- **Pin immutable digests:** Reference images by `@sha256:...` digest in ECS task definitions and enable ECR **tag immutability** to prevent `:latest` tag tampering.
- **Audit runtime API calls and SSRF boundaries:** Monitor CloudTrail `sourceIPAddress` and `userIdentity.sessionContext` for unexpected API calls originating from `ecs-tasks.amazonaws.com` roles, and block outbound HTTP requests to `169.254.0.0/16` in any application endpoint accepting user-supplied URLs.

---

## Thanks for reading!

Until next time — **Otsumachi!!** 💙☄️✨

![Otsumachi](/assets/images/advice/cinema.gif)
