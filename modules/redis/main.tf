resource "aws_elasticache_subnet_group" "this" {
  name       = "${var.name}-redis-subnets"
  subnet_ids = var.subnet_ids
}

resource "random_password" "auth" {
  length           = 32
  special          = false
  override_special = ""
}

resource "aws_secretsmanager_secret" "auth" {
  name                    = "${var.name}/redis"
  recovery_window_in_days = var.secret_recovery_window_in_days
}

resource "aws_secretsmanager_secret_version" "auth" {
  secret_id     = aws_secretsmanager_secret.auth.id
  secret_string = jsonencode({ password = random_password.auth.result })
}

resource "aws_elasticache_replication_group" "this" {
  replication_group_id = trimsuffix(substr("${var.name}-redis", 0, 40), "-")
  description          = "${var.name} Redis"
  engine               = "redis"
  node_type            = var.node_type
  num_cache_clusters   = var.num_cache_clusters
  port                 = 6379
  parameter_group_name = "default.redis7"
  subnet_group_name    = aws_elasticache_subnet_group.this.name
  security_group_ids   = [var.security_group_id]

  at_rest_encryption_enabled = true
  transit_encryption_enabled = true
  auth_token                 = random_password.auth.result
  auth_token_update_strategy = "ROTATE"

  automatic_failover_enabled = var.automatic_failover_enabled
  multi_az_enabled           = var.multi_az_enabled

  snapshot_retention_limit = 1
  tags                     = { Name = "${var.name}-redis" }
}
