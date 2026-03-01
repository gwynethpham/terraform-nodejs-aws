variable "name" { type = string }
variable "domain_name" { type = string }
variable "certificate_arn" { type = string }
variable "force_destroy" {
  type        = bool
  default     = false
  description = "Allow destroying the site bucket even when it still contains objects (use true only for disposable environments)."
}
