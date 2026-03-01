# Terraform Node.js AWS — React + PostgreSQL + Redis (dev/prod)

A practical AWS baseline using:
- React + Vite static frontend: S3 + CloudFront
- Node.js/NestJS backend: ECR + ECS Fargate + ALB
- PostgreSQL: RDS
- Redis: ElastiCache replication group
- Networking: VPC, public/private subnets, NAT
- DNS/TLS: Route 53 + ACM
- Secrets: Secrets Manager
- Terraform state: S3 remote backend + native S3 lockfile
- CI identity: GitHub Actions OIDC (IAM role is created separately)

> This is a production-oriented starter, not a substitute for a security, compliance,
> load, and cost review. The production defaults enable Multi-AZ RDS and Redis failover,
> but sizing, alarms, WAF, backup restore drills, and deployment approvals still need
> to be tailored to your workload.

## Architecture

```text
Internet
  |
Route 53
  +-- www.example.com --> CloudFront (ACM cert in us-east-1) --> private S3 bucket
  |
  +-- api.example.com --> ALB (regional ACM cert) --> ECS Fargate (private app subnets)
                                                       |--> RDS PostgreSQL (private DB subnets)
                                                       |--> ElastiCache Redis (private cache subnets)

GitHub Actions --OIDC--> AWS IAM role
  |-- Terraform plan/apply (infrastructure)
  |-- Docker build/push --> ECR --> ECS task definition/service update
  |-- Vite build --> S3 sync + CloudFront invalidation
```

## Important assumptions

1. You own `example.com` and can change its registrar nameservers. Terraform creates a
   Route 53 hosted zone. After the first apply, delegate the domain to the four Route 53
   nameservers at your registrar. If you must keep your current DNS provider, adapt the
   DNS records instead of delegating the zone.
2. Replace `example.com`, project name, AWS account ID and GitHub repository values.
3. The backend listens on port `3000` and exposes `GET /health` returning HTTP 200.
4. The frontend is a Vite React app. Set `VITE_API_BASE_URL=https://api.example.com`.
5. Terraform uses separate state keys for `dev` and `prod`.
6. Production defaults are intentionally more resilient and more expensive.
7. The bootstrap S3 bucket is created before configuring the remote backend.

## Repository structure

```text
terraform-nodejs-aws/
├── bootstrap/                 # creates remote state bucket (local state initially)
├── modules/
│   ├── network/
│   ├── database/
│   ├── redis/
│   ├── backend/
│   └── frontend/
├── environments/
│   ├── dev/
│   └── prod/
├── app/
│   ├── backend/Dockerfile.example
│   └── frontend/deploy.sh
└── .github/workflows/
    ├── terraform.yml
    ├── deploy-backend.yml
    └── deploy-frontend.yml
```

## 0. Prerequisites

- AWS account with billing alerts and MFA enabled.
- macOS: `brew install terraform awscli` and Docker Desktop.
- GitHub repository.
- Existing registered domain.
- AWS IAM Identity Center / SSO access for local work.
- Node.js and npm for building the application.

Use a dedicated AWS account for production where possible. Do not use root-user access keys.

## 1. Authenticate locally

Recommended local authentication is AWS IAM Identity Center (SSO), not long-lived IAM user keys:

```bash
aws configure sso
aws sso login --profile my-aws
export AWS_PROFILE=my-aws
export AWS_REGION=ap-southeast-2
aws sts get-caller-identity
```

The identity used for bootstrap and Terraform must have permission to create the listed
resources. In a team, replace broad setup permissions with least-privilege roles.

## 2. Create the Terraform state bucket

Edit `bootstrap/terraform.tfvars` and set a globally unique bucket name, for example:

```hcl
state_bucket_name = "mycompany-terraform-state-123456789012"
aws_region        = "ap-southeast-2"
```

Then:

```bash
cd bootstrap
terraform init
terraform fmt -recursive
terraform validate
terraform plan
terraform apply
```

The bucket has versioning, server-side encryption, public access blocking, and TLS-only
bucket policy. Keep the bootstrap state backed up safely; it manages the remote-state bucket.

## 3. Configure environments

For each environment, edit:
- `environments/dev/terraform.tfvars`
- `environments/prod/terraform.tfvars`

Set:
- `domain_name`
- `state_bucket_name`
- `project_name`
- `aws_region`
- `db_name` and `db_username`

The example uses a delegated child zone `dev.example.com` for development and the
apex zone `example.com` for production. Dev therefore serves `www.dev.example.com` and
`api.dev.example.com`; production serves `www.example.com` and `api.example.com`.
This avoids creating two competing Route 53 hosted zones for the same apex domain.

Initialize each environment:

```bash
cd environments/dev
terraform init -backend-config=backend.hcl
terraform plan
terraform apply
```

Repeat in `environments/prod`.

The backend config is intentionally partial. The bucket must already exist.
For an existing local state, `terraform init -migrate-state -backend-config=backend.hcl`
migrates it to S3.

## 4. Domain delegation and certificate validation

After the first apply:
1. Read `route53_nameservers` from Terraform output.
2. At your domain registrar, replace the domain's nameservers with those Route 53 nameservers.
3. Wait for DNS propagation.
4. Run `terraform apply` again if ACM validation is still pending.

The certificates are DNS-validated. CloudFront's certificate is created in `us-east-1`;
the ALB certificate is created in the selected application region.

If you cannot delegate nameservers, create the ACM CNAME validation records and app DNS
records at your existing DNS provider, then modify the Terraform DNS resources accordingly.

## 5. Build and deploy backend

The ECS service initially runs a tiny Node.js bootstrap HTTP server so the ALB target can
become healthy before your application image is published. The backend deployment workflow
removes this temporary command override so the real Docker image's CMD starts the app.

Create an ECR image using the output `backend_ecr_repository_url`:

```bash
cd app/backend
docker build -f Dockerfile.example -t my-backend:local .
```

For your real NestJS project, use your own Dockerfile and ensure:
- it listens on `0.0.0.0:3000`
- `GET /health` returns 200
- it reads `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`
- it reads `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD`, `REDIS_TLS`

The GitHub Actions workflow deploys immutable commit-SHA tags to ECR and updates the ECS
task definition. Configure repository variables described in `.github/workflows/README.md`.

## 6. Build and deploy frontend

For Vite:

```bash
cd your-react-app
npm ci
VITE_API_BASE_URL=https://api.example.com npm run build
aws s3 sync dist/ s3://YOUR_FRONTEND_BUCKET --delete
aws cloudfront create-invalidation --distribution-id YOUR_DISTRIBUTION_ID --paths "/*"
```

The Terraform output provides the bucket and CloudFront distribution ID.

## 7. Verify

```bash
curl -i https://api.example.com/health
open https://www.example.com
```

Check:
- ECS service desired/running task count
- ALB target health
- CloudWatch log group `/ecs/<project>-<env>-backend`
- RDS connectivity from ECS only
- Redis connectivity from ECS only
- CloudFront distribution status `Deployed`

## 8. Destroy safely

Development:

```bash
cd environments/dev
terraform destroy
```

Production has RDS deletion protection enabled and final snapshots enabled. Before destroy,
review backups and explicitly disable deletion protection only through an approved change.
Do not destroy the bootstrap bucket while any environment still uses it.

## Security and operational checklist

- [ ] MFA enabled; no root access keys.
- [ ] GitHub OIDC trust policy restricted to exact repository and branch/environment.
- [ ] Terraform state bucket access limited; state can contain sensitive values.
- [ ] No `.tfvars`, `.env`, state, plan files, or credentials committed.
- [ ] RDS and Redis are private; only ECS security group can connect.
- [ ] Production backups and restore drills verified.
- [ ] CloudWatch alarms, budget alerts, WAF/rate limiting and vulnerability scanning configured.
- [ ] Backend image uses a supported Node LTS base image and non-root user.
- [ ] Pin GitHub Actions to reviewed full commit SHAs before production use.
- [ ] Review AWS service quotas, region support, costs and engine versions.

## Notes

- Terraform creates infrastructure, not database schema. Run migrations as a controlled
  release step (for example, one-off ECS task) before shifting traffic.
- ECS secrets are injected when a task starts. Rotating a secret generally requires a new
  task deployment.
- The Redis auth token is stored in Secrets Manager and Terraform state. Protect state
  with strict IAM, encryption, versioning and audit logging.
- NAT Gateways and ALBs have hourly charges. Production with two NAT Gateways, Multi-AZ
  RDS and Redis is not a low-cost setup.
