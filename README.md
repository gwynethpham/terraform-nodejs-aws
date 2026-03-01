# terraform-nodejs-aws

[![CI](https://github.com/gwynethpham/terraform-nodejs-aws/actions/workflows/ci.yml/badge.svg)](https://github.com/gwynethpham/terraform-nodejs-aws/actions/workflows/ci.yml)
![Terraform](https://img.shields.io/badge/Terraform-%E2%89%A51.10-7B42BC?logo=terraform)
![NestJS](https://img.shields.io/badge/NestJS-11-E0234E?logo=nestjs)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react)

A full-stack app and the AWS infrastructure that runs it, defined end to end in code:

- **Backend**: NestJS 11 API with PostgreSQL, Redis, JWT auth and single-use refresh tokens, running on ECS Fargate behind an ALB.
- **Frontend**: React 19 + Vite SPA served from a private S3 bucket through CloudFront.
- **Infrastructure**: modular Terraform for `dev` and `prod`, remote state in S3 with native locking.
- **Delivery**: GitHub Actions with OIDC, so there are no long-lived AWS keys. CI runs tests on every PR, plans infra on PRs, and prod applies need reviewer approval.

---

## Architecture

```mermaid
flowchart LR
    user([User browser])

    subgraph edge[Edge]
        cf[CloudFront<br/>ACM cert us-east-1]
        s3[(S3 bucket<br/>private, OAC)]
    end

    subgraph vpc[VPC: 2 AZs]
        subgraph public[Public subnets]
            alb[Application<br/>Load Balancer]
            nat[NAT Gateway]
        end
        subgraph app[Private app subnets]
            ecs[ECS Fargate<br/>NestJS API]
        end
        subgraph data[Private data subnets]
            rds[(RDS<br/>PostgreSQL)]
            redis[(ElastiCache<br/>Redis, TLS + auth)]
        end
    end

    sm[Secrets Manager]
    ecr[ECR]
    cw[CloudWatch Logs]

    user -- "www.<domain>" --> cf --> s3
    user -- "api.<domain>" --> alb --> ecs
    ecs --> rds
    ecs --> redis
    ecs -. secrets at task start .-> sm
    ecs -. pull image .-> ecr
    ecs -. logs .-> cw
    ecs -. egress .-> nat
```

```mermaid
flowchart LR
    pr[Pull request] --> ci[CI<br/>test · build · tf validate · docker]
    pr --> plan[terraform plan<br/>dev]
    main[Push to main] --> apply[terraform apply<br/>dev]
    main --> be[Deploy backend<br/>ECR → ECS rolling update]
    main --> fe[Deploy frontend<br/>S3 sync + CF invalidation]
    manual[Manual dispatch] --> pplan[terraform plan<br/>prod] --> approve{{Reviewer approval}} --> papply[apply saved plan<br/>prod]

    gh((GitHub OIDC)) -. assume role .-> plan & apply & be & fe & pplan & papply
```

**Network isolation:** only the ALB and NAT sit in public subnets. RDS and Redis accept traffic from the ECS security group alone, and ECS accepts traffic from the ALB alone.

**DNS:** the domain stays at its existing DNS provider. Terraform outputs the ACM validation CNAMEs (`dns_records_acm_validation`) and the app CNAMEs (`dns_records_app`) to create there. Route 53 is not required.

### Environment differences

| Setting                  | dev                 | prod                       |
|--------------------------|---------------------|----------------------------|
| NAT gateways             | 1                   | 1 per AZ                   |
| RDS                      | single-AZ, 1-day backups, no deletion protection | Multi-AZ, longer retention, deletion protection, final snapshot |
| Redis                    | 1 node              | replicas + automatic failover |
| ECS                      | 1 task, 0.25 vCPU   | sized in `terraform.tfvars` |
| Apply                    | automatic on `main` | manual + required reviewer |

---

## Repository layout

```text
.
├── app/
│   ├── backend/            # NestJS API (Dockerfile, Jest tests, TypeORM migrations)
│   ├── frontend/           # React + Vite SPA (Dockerfile, Vitest tests)
│   └── docker-compose*.yml # local Postgres/Redis and a full production-like stack
├── bootstrap/              # one-off: state bucket + GitHub OIDC provider and IAM roles
├── modules/
│   ├── network/            # VPC, public/app/database subnets, NAT, routes
│   ├── database/           # RDS PostgreSQL + generated credentials in Secrets Manager
│   ├── redis/              # ElastiCache replication group, TLS, auth token
│   ├── backend/            # ECS cluster/service/task, ALB, ACM, IAM, logs, app secrets
│   └── frontend/           # S3 + CloudFront (OAC), ACM in us-east-1
├── environments/
│   ├── dev/                # composes the modules; tfvars, backend.hcl, backend.env
│   └── prod/
└── .github/workflows/      # ci, terraform (dev), terraform-prod, deploy-backend, deploy-frontend
```

---

## Local development

Requirements: Node.js 22+, Docker. See [app/README.md](app/README.md) for details.

```bash
cd app
cp .env.example .env && cp backend/.env.example backend/.env && cp frontend/.env.example frontend/.env
# set POSTGRES_PASSWORD / DATABASE_URL and a JWT secret (openssl rand -hex 32)

(cd backend && npm ci) && (cd frontend && npm ci)
docker compose -f docker-compose.dev.yml up -d --wait   # Postgres + Redis
(cd backend && npm run migration:run && npm run seed)   # optional
./start-dev.sh
```

- Web: http://localhost:3000
- API: http://localhost:3001/api
- Swagger: http://localhost:3001/api/docs

## Testing

```bash
cd app/backend  && npm test          # Jest   (npm run test:cov for coverage)
cd app/frontend && npm test          # Vitest
terraform fmt -check -recursive
terraform -chdir=environments/dev init -backend=false && terraform -chdir=environments/dev validate
```

What the tests cover:

- **Auth service**: refresh-token rotation, replay detection that revokes all sessions, losing the atomic-claim race, expired and deactivated users, timing-safe login against unknown emails, and storing only SHA-256 hashes of refresh tokens.
- **Users service**: email normalization, duplicate and race (`23505`) conflicts, soft delete.
- **Config**: boot-time env validation, building `DATABASE_URL`/`REDIS_URL` from ECS-injected parts with URL-encoded credentials.
- **Guards/utils**: role-based access, duration parsing.
- **Frontend API client**: concurrent 401s share one refresh request, a failed refresh signs the user out, auth endpoints never trigger a refresh.

## CI/CD

| Workflow | Trigger | What it does | AWS access |
|---|---|---|---|
| [`ci.yml`](.github/workflows/ci.yml) | every PR, push to `main`/`develop` | typecheck, test, build (BE + FE); `terraform fmt` + `validate` for every stack; Docker image builds | none |
| [`terraform.yml`](.github/workflows/terraform.yml) | PR / push to `main` (infra paths) | dev plan on PR, plan + apply on `main` | OIDC, `dev` env |
| [`terraform-prod.yml`](.github/workflows/terraform-prod.yml) | manual | prod plan → reviewer approval → apply the saved plan | OIDC, `production` env |
| [`deploy-backend.yml`](.github/workflows/deploy-backend.yml) | push to `main` (`app/backend/**`) | build image tagged with commit SHA → ECR → new task definition → ECS rollout | OIDC |
| [`deploy-frontend.yml`](.github/workflows/deploy-frontend.yml) | push to `main` (`app/frontend/**`) | Vite build with `VITE_*` vars → S3 sync → CloudFront invalidation | OIDC |

GitHub environment and variable setup: [.github/workflows/README.md](.github/workflows/README.md).

---

## Deploying to AWS

### 1. Bootstrap (once per account)

```bash
aws sso login --profile my-aws && export AWS_PROFILE=my-aws
cd bootstrap
cp terraform.tfvars.example terraform.tfvars   # state_bucket_name, aws_region, github_repository
terraform init && terraform apply
terraform output                                # IAM role ARNs for GitHub variables
```

This creates the state bucket (versioned, encrypted, public access blocked, TLS-only) and the GitHub OIDC provider with per-environment Terraform and deploy roles. The trust policies only accept the configured repository and GitHub environment.

### 2. Configure an environment

Edit `environments/<env>/terraform.tfvars` (domain, subdomains, sizing) and `backend.hcl` (state bucket). These files hold no secrets: database, Redis and JWT secrets are generated by Terraform into Secrets Manager.

```bash
cd environments/dev
terraform init -backend-config=backend.hcl
terraform apply
```

While the first apply waits on ACM, create the CNAMEs from `terraform output dns_records_acm_validation` at your DNS provider. After it finishes, add the `dns_records_app` CNAMEs.

### 3. Deploy the apps

Push to `main` and the deploy workflows run. To deploy by hand:

```bash
bash app/backend/deploy.sh dev

cd app/frontend
export FRONTEND_BUCKET=$(terraform -chdir=../../environments/dev output -raw frontend_bucket_name)
export CLOUDFRONT_DISTRIBUTION_ID=$(terraform -chdir=../../environments/dev output -raw cloudfront_distribution_id)
export VITE_API_BASE_URL=$(terraform -chdir=../../environments/dev output -raw api_url)
./deploy.sh
```

ECS starts with a tiny placeholder HTTP server so the ALB target becomes healthy before the first image exists. The first backend deploy replaces it with the real image.

### 4. Application config

- Non-secret env vars: `environments/<env>/backend.env` (committed).
- Secret env var **names**: `environments/<env>/backend.secrets`. Values live only in Secrets Manager. Each file explains how to add, change or remove a key.

### 5. Verify

```bash
curl -i "$(terraform output -raw api_url)/api/health"
```

---

## Security notes

- No static AWS credentials anywhere: humans use SSO, CI uses OIDC with repository- and environment-scoped trust.
- Terraform state is encrypted and versioned. It contains generated secrets, so restrict access to the bucket.
- Secrets are injected into ECS tasks at start. After rotating one, force a new deployment.
- Refresh tokens are opaque, single-use and stored hashed. Replaying one revokes every session of that user.
- Containers run as a non-root user. RDS and Redis are encrypted and private.

### Before relying on this in production

- [ ] Pin third-party GitHub Actions to reviewed commit SHAs.
- [ ] Add CloudWatch alarms, AWS Budgets and WAF/rate limiting at the edge.
- [ ] Run database migrations as a controlled release step.
- [ ] Rehearse RDS snapshot restores.
- [ ] Prefer separate AWS accounts for dev and prod.

## Cost

NAT gateways, the ALB, RDS and ElastiCache bill hourly even when idle. Run `terraform destroy` on `dev` when you don't need it. Prod has deletion protection and final snapshots enabled, so disabling them must be an explicit, reviewed change.
