data "aws_caller_identity" "current" {}

locals {
  name            = "${var.project_name}-${var.environment}"
  api_fqdn        = "${var.api_subdomain}.${var.domain_name}"
  frontend_fqdn   = "${var.frontend_subdomain}.${var.domain_name}"
  bootstrap_image = "public.ecr.aws/docker/library/node:22-alpine"
}

module "network" {
  source            = "../../modules/network"
  name              = local.name
  vpc_cidr          = var.vpc_cidr
  az_count          = var.az_count
  nat_gateway_count = var.nat_gateway_count
}

resource "aws_security_group" "database" {
  name   = "${local.name}-database-sg"
  vpc_id = module.network.vpc_id
  ingress {
    from_port       = 5432
    to_port         = 5432
    protocol        = "tcp"
    security_groups = [module.backend.ecs_security_group_id]
  }
  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

resource "aws_security_group" "redis" {
  name   = "${local.name}-redis-sg"
  vpc_id = module.network.vpc_id
  ingress {
    from_port       = 6379
    to_port         = 6379
    protocol        = "tcp"
    security_groups = [module.backend.ecs_security_group_id]
  }
  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

module "database" {
  source                  = "../../modules/database"
  name                    = local.name
  subnet_ids              = module.network.database_subnet_ids
  security_group_id       = aws_security_group.database.id
  db_name                 = var.db_name
  db_username             = var.db_username
  instance_class          = var.db_instance_class
  multi_az                = var.db_multi_az
  backup_retention_period = var.db_backup_retention
  deletion_protection     = var.db_deletion_protection
  skip_final_snapshot     = var.db_skip_final_snapshot
}

module "redis" {
  source            = "../../modules/redis"
  name              = local.name
  subnet_ids        = module.network.database_subnet_ids
  security_group_id = aws_security_group.redis.id
  # Dev is disposable: delete secrets immediately so destroy -> apply works right away.
  secret_recovery_window_in_days = 0
  node_type                      = var.redis_node_type
  num_cache_clusters             = var.redis_num_cache_clusters
  automatic_failover_enabled     = var.redis_failover
  multi_az_enabled               = var.redis_multi_az
}

# DNS for var.domain_name is hosted outside AWS (Mat Bao). Terraform does not
# create a Route 53 zone; the CNAME records are added by hand at the DNS provider.
# See the `dns_records_*` outputs.

resource "aws_acm_certificate" "api" {
  domain_name       = local.api_fqdn
  validation_method = "DNS"
  lifecycle { create_before_destroy = true }
}

resource "aws_acm_certificate" "frontend" {
  provider          = aws.us_east_1
  domain_name       = local.frontend_fqdn
  validation_method = "DNS"
  lifecycle { create_before_destroy = true }
}

locals {
  validation_options = merge(
    { for dvo in aws_acm_certificate.api.domain_validation_options : dvo.domain_name => {
      name  = dvo.resource_record_name
      type  = dvo.resource_record_type
      value = dvo.resource_record_value
    } },
    { for dvo in aws_acm_certificate.frontend.domain_validation_options : dvo.domain_name => {
      name  = dvo.resource_record_name
      type  = dvo.resource_record_type
      value = dvo.resource_record_value
    } }
  )
}

# The validation CNAMEs (output `dns_records_acm_validation`) must exist at the
# external DNS provider. These resources only wait until ACM reports ISSUED.
resource "aws_acm_certificate_validation" "api" {
  certificate_arn = aws_acm_certificate.api.arn
  timeouts { create = "2h" }
}

resource "aws_acm_certificate_validation" "frontend" {
  provider        = aws.us_east_1
  certificate_arn = aws_acm_certificate.frontend.arn
  timeouts { create = "2h" }
}

module "backend" {
  source              = "../../modules/backend"
  name                = local.name
  vpc_id              = module.network.vpc_id
  public_subnet_ids   = module.network.public_subnet_ids
  app_subnet_ids      = module.network.app_subnet_ids
  alb_certificate_arn = aws_acm_certificate_validation.api.certificate_arn
  container_image     = local.bootstrap_image
  desired_count       = var.ecs_desired_count
  task_cpu            = var.ecs_task_cpu
  task_memory         = var.ecs_task_memory
  db_host             = module.database.endpoint
  db_port             = module.database.port
  db_name             = module.database.database_name
  db_username         = module.database.username
  db_secret_arn       = module.database.master_secret_arn
  redis_host          = module.redis.primary_endpoint
  redis_port          = module.redis.port
  redis_secret_arn    = module.redis.auth_secret_arn
  frontend_url        = "https://${local.frontend_fqdn}"
  swagger_enabled     = true
  # Extra env vars: backend.env (non-secret KEY=VALUE) and backend.secrets (key names only).
  env_file_content         = file("${path.module}/backend.env")
  secret_keys_file_content = file("${path.module}/backend.secrets")
  # Dev is disposable: delete secrets immediately so destroy -> apply works right away.
  secret_recovery_window_in_days = 0
}

module "frontend" {
  source          = "../../modules/frontend"
  name            = "${local.name}-${data.aws_caller_identity.current.account_id}"
  domain_name     = local.frontend_fqdn
  certificate_arn = aws_acm_certificate_validation.frontend.certificate_arn
  # Dev is disposable: allow destroy even after the frontend has been deployed.
  force_destroy = true
}
