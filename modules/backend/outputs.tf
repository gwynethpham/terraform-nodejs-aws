output "alb_dns_name" { value = aws_lb.this.dns_name }
output "alb_zone_id" { value = aws_lb.this.zone_id }
output "ecs_cluster_name" { value = aws_ecs_cluster.this.name }
output "ecs_service_name" { value = aws_ecs_service.this.name }
output "ecs_task_execution_role_arn" { value = aws_iam_role.execution.arn }
output "ecs_security_group_id" { value = aws_security_group.ecs.id }
