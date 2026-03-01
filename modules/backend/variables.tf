variable "name" { type = string }
variable "vpc_id" { type = string }
variable "public_subnet_ids" { type = list(string) }
variable "app_subnet_ids" { type = list(string) }
variable "alb_certificate_arn" { type = string }
variable "container_image" { type = string }
variable "desired_count" { type = number }
variable "task_cpu" { type = number }
variable "task_memory" { type = number }
variable "db_host" { type = string }
variable "db_port" { type = number }
variable "db_name" { type = string }
variable "db_username" { type = string }
variable "db_secret_arn" { type = string }
variable "redis_host" { type = string }
variable "redis_port" { type = number }
variable "redis_secret_arn" { type = string }
variable "frontend_url" {
  type        = string
  description = "Allowed CORS origin(s) for the API, comma-separated (e.g. https://app.example.com)"
}

variable "secret_recovery_window_in_days" {
  type        = number
  default     = 7
  description = "Secrets Manager recovery window; 0 deletes the secret immediately on destroy (use 0 only for disposable environments)."
}

variable "swagger_enabled" {
  type        = bool
  default     = false
  description = "Serve Swagger UI at /api/docs. Keep false in production."
}

variable "env_file_content" {
  type        = string
  default     = ""
  description = "Contents of a .env-style file (KEY=VALUE per line) with extra non-secret environment variables."
}

variable "secret_keys_file_content" {
  type        = string
  default     = ""
  description = "Contents of a file listing one secret key name per line; each is read from the <name>/backend-env secret."
}
