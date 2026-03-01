# Records to create at the external DNS provider (Mat Bao). `host` is the value for
# the "Host/Name" field there (without the domain suffix); `fqdn` is the full name.
output "dns_records_acm_validation" {
  description = "Step 1: CNAMEs that prove domain ownership to ACM"
  value = [for k, v in local.validation_options : {
    for_domain = k
    type       = v.type
    host       = trimsuffix(v.name, ".${var.domain_name}.")
    fqdn       = trimsuffix(v.name, ".")
    value      = trimsuffix(v.value, ".")
  }]
}

output "dns_records_app" {
  description = "Step 2: CNAMEs that point the app hostnames at AWS"
  value = [
    {
      type  = "CNAME"
      host  = var.frontend_subdomain
      fqdn  = local.frontend_fqdn
      value = module.frontend.distribution_domain_name
    },
    {
      type  = "CNAME"
      host  = var.api_subdomain
      fqdn  = local.api_fqdn
      value = module.backend.alb_dns_name
    },
  ]
}

output "api_url" { value = "https://${local.api_fqdn}" }
output "frontend_url" { value = "https://${local.frontend_fqdn}" }
output "backend_ecr_repository_url" { value = aws_ecr_repository.backend.repository_url }
output "alb_dns_name" { value = module.backend.alb_dns_name }
output "ecs_cluster_name" { value = module.backend.ecs_cluster_name }
output "ecs_service_name" { value = module.backend.ecs_service_name }
output "frontend_bucket_name" { value = module.frontend.bucket_name }
output "cloudfront_distribution_id" { value = module.frontend.distribution_id }
output "cloudfront_domain_name" { value = module.frontend.distribution_domain_name }
output "database_endpoint" { value = module.database.endpoint }
output "redis_endpoint" { value = module.redis.primary_endpoint }
