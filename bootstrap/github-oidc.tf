# GitHub Actions -> AWS federation (OIDC). No long-lived access keys.
#
# Roles created (ARNs are in `terraform output`):
#   <project>-github-terraform-dev   -> GitHub Environment "dev"                 (terraform.yml)
#   <project>-github-terraform-prod  -> Environments "production-plan", "production" (terraform-prod.yml)
#   <project>-github-deploy-dev      -> Environment "dev"        (deploy-backend.yml, deploy-frontend.yml)
#   <project>-github-deploy-prod     -> Environment "production"
#
# Each trust policy only accepts tokens from var.github_repository running a job
# bound to the listed GitHub Environment(s).

variable "github_repository" {
  description = "GitHub repository allowed to assume the roles, as owner/repo."
  type        = string
}

variable "project_name" {
  description = "Same project_name as environments/*/terraform.tfvars."
  type        = string
  default     = "nodejs-sandbox"
}

data "aws_caller_identity" "current" {}

locals {
  account_id = data.aws_caller_identity.current.account_id

  terraform_roles = {
    dev  = ["dev"]
    prod = ["production-plan", "production"]
  }

  # environment short name => GitHub Environment name
  deploy_roles = {
    dev  = "dev"
    prod = "production"
  }
}

resource "aws_iam_openid_connect_provider" "github" {
  url            = "https://token.actions.githubusercontent.com"
  client_id_list = ["sts.amazonaws.com"]
  # AWS validates GitHub's certificate chain itself; the thumbprint is required by the API only.
  thumbprint_list = ["6938fd4d98bab03faadb97b34396831e3780aea1"]
}

data "aws_iam_policy_document" "trust_terraform" {
  for_each = local.terraform_roles
  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]
    principals {
      type        = "Federated"
      identifiers = [aws_iam_openid_connect_provider.github.arn]
    }
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:sub"
      values   = [for e in each.value : "repo:${var.github_repository}:environment:${e}"]
    }
  }
}

data "aws_iam_policy_document" "trust_deploy" {
  for_each = local.deploy_roles
  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]
    principals {
      type        = "Federated"
      identifiers = [aws_iam_openid_connect_provider.github.arn]
    }
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:sub"
      values   = ["repo:${var.github_repository}:environment:${each.value}"]
    }
  }
}

# ---------------------------------------------------------------- Terraform roles

# Broad on the services the stacks use (Terraform must create/modify/delete them),
# but IAM is limited to roles named after the project.
data "aws_iam_policy_document" "terraform" {
  statement {
    sid = "ManagedServices"
    actions = [
      "acm:*",
      "cloudfront:*",
      "ec2:*",
      "ecr:*",
      "ecs:*",
      "elasticache:*",
      "elasticloadbalancing:*",
      "logs:*",
      "rds:*",
      "s3:*",
      "secretsmanager:*",
      "kms:DescribeKey",
      "kms:CreateGrant",
      "kms:Decrypt",
      "kms:GenerateDataKey",
      "kms:ListAliases",
    ]
    resources = ["*"]
  }

  statement {
    sid = "ProjectIamRoles"
    actions = [
      "iam:CreateRole",
      "iam:DeleteRole",
      "iam:GetRole",
      "iam:UpdateRole",
      "iam:UpdateAssumeRolePolicy",
      "iam:TagRole",
      "iam:UntagRole",
      "iam:ListRoleTags",
      "iam:PassRole",
      "iam:PutRolePolicy",
      "iam:GetRolePolicy",
      "iam:DeleteRolePolicy",
      "iam:ListRolePolicies",
      "iam:AttachRolePolicy",
      "iam:DetachRolePolicy",
      "iam:ListAttachedRolePolicies",
      "iam:ListInstanceProfilesForRole",
    ]
    resources = ["arn:aws:iam::${local.account_id}:role/${var.project_name}-*"]
  }

  # The CI roles themselves are managed only from bootstrap (by a human): no self-escalation.
  statement {
    sid       = "DenyGithubRoles"
    effect    = "Deny"
    actions   = ["iam:*"]
    resources = ["arn:aws:iam::${local.account_id}:role/${var.project_name}-github-*"]
  }

  statement {
    sid       = "ServiceLinkedRoles"
    actions   = ["iam:CreateServiceLinkedRole"]
    resources = ["arn:aws:iam::${local.account_id}:role/aws-service-role/*"]
  }

  statement {
    sid       = "ReadOnlyIam"
    actions   = ["iam:GetPolicy", "iam:GetPolicyVersion", "iam:ListPolicies"]
    resources = ["*"]
  }
}

resource "aws_iam_role" "terraform" {
  for_each             = local.terraform_roles
  name                 = "${var.project_name}-github-terraform-${each.key}"
  assume_role_policy   = data.aws_iam_policy_document.trust_terraform[each.key].json
  max_session_duration = 10800 # ACM validation can wait up to 2h
}

resource "aws_iam_role_policy" "terraform" {
  for_each = local.terraform_roles
  name     = "terraform"
  role     = aws_iam_role.terraform[each.key].id
  policy   = data.aws_iam_policy_document.terraform.json
}

# ---------------------------------------------------------------- Deploy roles

data "aws_iam_policy_document" "deploy" {
  for_each = local.deploy_roles

  statement {
    sid       = "EcrLogin"
    actions   = ["ecr:GetAuthorizationToken"]
    resources = ["*"]
  }

  statement {
    sid = "EcrPush"
    actions = [
      "ecr:BatchCheckLayerAvailability",
      "ecr:BatchGetImage",
      "ecr:CompleteLayerUpload",
      "ecr:InitiateLayerUpload",
      "ecr:PutImage",
      "ecr:UploadLayerPart",
    ]
    resources = ["arn:aws:ecr:${var.aws_region}:${local.account_id}:repository/${var.project_name}/${each.key}/backend"]
  }

  statement {
    sid       = "EcsTaskDefinitions"
    actions   = ["ecs:DescribeTaskDefinition", "ecs:RegisterTaskDefinition", "ecs:TagResource"]
    resources = ["*"]
  }

  statement {
    sid     = "EcsService"
    actions = ["ecs:DescribeServices", "ecs:UpdateService"]
    resources = [
      "arn:aws:ecs:${var.aws_region}:${local.account_id}:service/${var.project_name}-${each.key}-cluster/${var.project_name}-${each.key}-backend",
    ]
  }

  statement {
    sid     = "PassTaskRoles"
    actions = ["iam:PassRole"]
    resources = [
      "arn:aws:iam::${local.account_id}:role/${var.project_name}-${each.key}-ecs-execution",
      "arn:aws:iam::${local.account_id}:role/${var.project_name}-${each.key}-ecs-task",
    ]
    condition {
      test     = "StringEquals"
      variable = "iam:PassedToService"
      values   = ["ecs-tasks.amazonaws.com"]
    }
  }

  statement {
    sid       = "FrontendBucketList"
    actions   = ["s3:ListBucket"]
    resources = ["arn:aws:s3:::${var.project_name}-${each.key}-${local.account_id}-frontend"]
  }

  statement {
    sid       = "FrontendBucketObjects"
    actions   = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"]
    resources = ["arn:aws:s3:::${var.project_name}-${each.key}-${local.account_id}-frontend/*"]
  }

  statement {
    sid       = "CloudFrontInvalidation"
    actions   = ["cloudfront:CreateInvalidation", "cloudfront:GetInvalidation"]
    resources = ["arn:aws:cloudfront::${local.account_id}:distribution/*"]
  }
}

resource "aws_iam_role" "deploy" {
  for_each           = local.deploy_roles
  name               = "${var.project_name}-github-deploy-${each.key}"
  assume_role_policy = data.aws_iam_policy_document.trust_deploy[each.key].json
}

resource "aws_iam_role_policy" "deploy" {
  for_each = local.deploy_roles
  name     = "deploy"
  role     = aws_iam_role.deploy[each.key].id
  policy   = data.aws_iam_policy_document.deploy[each.key].json
}

output "github_terraform_role_arns" {
  description = "AWS_TERRAFORM_ROLE_ARN per GitHub Environment"
  value       = { for k, r in aws_iam_role.terraform : k => r.arn }
}

output "github_deploy_role_arns" {
  description = "AWS_DEPLOY_ROLE_ARN per GitHub Environment"
  value       = { for k, r in aws_iam_role.deploy : k => r.arn }
}
