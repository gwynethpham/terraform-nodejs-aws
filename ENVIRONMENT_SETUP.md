# Environment setup quick reference

1. Copy/keep `terraform.tfvars` and replace the sample domain and state bucket.
2. Edit `backend.hcl` and set the same real state bucket name.
3. `domain_name` must be the registered apex domain (e.g. `example.com`), not a URL.
4. For dev, use a subdomain such as `dev.example.com` and `api-dev.example.com`.
5. For prod, use `www.example.com` and `api.example.com`.
6. Do not commit real tfvars. `.gitignore` excludes them.
7. If using one AWS account for both environments, ensure VPC CIDRs do not overlap.
8. For a real production setup, prefer separate AWS accounts for dev and prod and
   separate state buckets / IAM roles per account.
