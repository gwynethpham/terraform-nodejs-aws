variable "name" { type = string }
variable "subnet_ids" { type = list(string) }
variable "security_group_id" { type = string }
variable "node_type" { type = string }
variable "num_cache_clusters" { type = number }
variable "automatic_failover_enabled" { type = bool }
variable "multi_az_enabled" { type = bool }
variable "secret_recovery_window_in_days" {
  type        = number
  default     = 7
  description = "Secrets Manager recovery window; 0 deletes the secret immediately on destroy (use 0 only for disposable environments)."
}
