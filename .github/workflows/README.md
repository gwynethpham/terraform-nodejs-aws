# GitHub Actions configuration

GitHub Actions authenticates to AWS with OIDC (no access keys). The OIDC provider and
the IAM roles are created by `bootstrap/github-oidc.tf`:

```bash
cd bootstrap
terraform apply            # once, from a machine with admin credentials
terraform output           # role ARNs for the variables below
```

## GitHub Environments

Create these in Settings -> Environments. Each job is bound to one, and the IAM trust
policies only accept tokens from jobs in the listed environment of this repository.

| Environment       | Used by                                   | Protection                  |
|-------------------|-------------------------------------------|-----------------------------|
| `dev`             | terraform.yml, deploy-backend/frontend    | none (deploy branch: main)  |
| `production-plan` | terraform-prod.yml (plan job)             | deploy branch: main         |
| `production`      | terraform-prod.yml (apply job)            | required reviewers + main   |

## Variables (Environment variables, not secrets)

| Variable                     | dev                                       | production-plan / production              |
|------------------------------|-------------------------------------------|-------------------------------------------|
| `AWS_REGION`                 | `ap-southeast-2`                          | `ap-southeast-2`                          |
| `AWS_TERRAFORM_ROLE_ARN`     | output `github_terraform_role_arns.dev`   | output `github_terraform_role_arns.prod`  |
| `AWS_DEPLOY_ROLE_ARN`        | output `github_deploy_role_arns.dev`      | output `github_deploy_role_arns.prod`     |
| `ECR_REPOSITORY`             | `nodejs-sandbox/dev/backend`              | `nodejs-sandbox/prod/backend`             |
| `ECS_CLUSTER`                | Terraform output `ecs_cluster_name`       | same                                      |
| `ECS_SERVICE`                | Terraform output `ecs_service_name`       | same                                      |
| `ECS_TASK_FAMILY`            | `nodejs-sandbox-dev-backend`              | `nodejs-sandbox-prod-backend`             |
| `FRONTEND_BUCKET`            | Terraform output `frontend_bucket_name`   | same                                      |
| `CLOUDFRONT_DISTRIBUTION_ID` | Terraform output `cloudfront_distribution_id` | same                                  |
| `VITE_API_BASE_URL`          | Terraform output `api_url`                | same                                      |

The deploy-* variables only exist after the first Terraform apply of that environment.

## Workflows

- `terraform.yml`: dev. Plans on pull requests, plans + applies the same plan on push to `main`.
- `terraform-prod.yml`: production, manual (`workflow_dispatch`). The plan job writes the
  plan to the run summary; the apply job waits for a reviewer on the `production`
  environment, then applies exactly that saved plan.
- `deploy-backend.yml` / `deploy-frontend.yml`: dev app deploys.

## DNS (Mat Bao)

`lingova.vn` is hosted at Mat Bao, not Route 53, for both environments. On the first apply
Terraform waits (up to 2h) for the ACM certificates: add the validation CNAMEs shown in the
ACM console at Mat Bao while it waits (or create the certificates first, locally:
`terraform apply -target=aws_acm_certificate.api -target=aws_acm_certificate.frontend`,
then `terraform output dns_records_acm_validation`). Add the `dns_records_app` CNAMEs
after the full apply finishes.

Pin third-party actions to reviewed commit SHAs before relying on this for production.
