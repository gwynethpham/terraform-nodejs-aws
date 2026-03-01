#!/usr/bin/env bash
# Build the backend image, push it to ECR and roll it out to ECS.
# Does the same as .github/workflows/deploy-backend.yml, from a developer machine.
#
# Usage (from anywhere):  bash app/backend/deploy.sh [dev|prod]
# Needs: docker, aws CLI v2, jq, terraform (used to read the environment's outputs).
# Values can be overridden with env vars: ECR_REPOSITORY_URL, ECS_CLUSTER, ECS_SERVICE,
# ECS_TASK_FAMILY, AWS_REGION, IMAGE_TAG.
set -euo pipefail

ENVIRONMENT="${1:-dev}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
TF_DIR="$REPO_ROOT/environments/$ENVIRONMENT"

for bin in docker aws jq terraform; do
  command -v "$bin" >/dev/null || { echo "Missing required tool: $bin" >&2; exit 1; }
done

tf_out() { terraform -chdir="$TF_DIR" output -raw "$1"; }

ECR_REPOSITORY_URL="${ECR_REPOSITORY_URL:-$(tf_out backend_ecr_repository_url)}"
ECS_CLUSTER="${ECS_CLUSTER:-$(tf_out ecs_cluster_name)}"
ECS_SERVICE="${ECS_SERVICE:-$(tf_out ecs_service_name)}"
# The Terraform module names the task definition family the same as the service.
ECS_TASK_FAMILY="${ECS_TASK_FAMILY:-$ECS_SERVICE}"
REGISTRY="${ECR_REPOSITORY_URL%%/*}"
AWS_REGION="${AWS_REGION:-$(echo "$REGISTRY" | cut -d. -f4)}"
export AWS_REGION

# Tags are IMMUTABLE in ECR, so every build needs a new tag.
GIT_SHA="$(git -C "$REPO_ROOT" rev-parse --short HEAD 2>/dev/null || echo nogit)"
IMAGE_TAG="${IMAGE_TAG:-${GIT_SHA}-$(date +%Y%m%d%H%M%S)}"
IMAGE="$ECR_REPOSITORY_URL:$IMAGE_TAG"

echo "==> Environment : $ENVIRONMENT ($AWS_REGION)"
echo "==> Image       : $IMAGE"
echo "==> Service     : $ECS_CLUSTER / $ECS_SERVICE"

echo "==> Logging in to ECR"
aws ecr get-login-password | docker login --username AWS --password-stdin "$REGISTRY"

echo "==> Building image (linux/amd64, production stage)"
docker build --platform linux/amd64 --target production -t "$IMAGE" "$SCRIPT_DIR"

echo "==> Pushing image"
docker push "$IMAGE"

echo "==> Registering new task definition revision"
# Start from the latest revision of the family so env/secrets changed by Terraform are kept,
# swap the image, drop the bootstrap command and strip read-only fields.
aws ecs describe-task-definition --task-definition "$ECS_TASK_FAMILY" --query taskDefinition --output json \
  | jq --arg image "$IMAGE" '
      .containerDefinitions |= map(if .name == "backend" then (.image = $image | del(.command)) else . end)
      | del(.taskDefinitionArn, .revision, .status, .requiresAttributes, .compatibilities,
            .registeredAt, .registeredBy, .deregisteredAt)' \
  > "${TMPDIR:-/tmp}/backend-taskdef.json"

NEW_TASK_DEF_ARN="$(aws ecs register-task-definition \
  --cli-input-json "file://${TMPDIR:-/tmp}/backend-taskdef.json" \
  --query taskDefinition.taskDefinitionArn --output text)"
rm -f "${TMPDIR:-/tmp}/backend-taskdef.json"
echo "    $NEW_TASK_DEF_ARN"

echo "==> Updating service"
aws ecs update-service --cluster "$ECS_CLUSTER" --service "$ECS_SERVICE" \
  --task-definition "$NEW_TASK_DEF_ARN" --query service.serviceName --output text >/dev/null

echo "==> Waiting for the service to become stable (usually 2-5 minutes)"
if ! aws ecs wait services-stable --cluster "$ECS_CLUSTER" --services "$ECS_SERVICE"; then
  echo "Service did not stabilise. Check the logs:" >&2
  echo "  aws logs tail /ecs/$ECS_SERVICE --since 15m" >&2
  echo "  aws ecs describe-services --cluster $ECS_CLUSTER --services $ECS_SERVICE --query 'services[0].events[:10]'" >&2
  exit 1
fi

echo "==> Deployed $IMAGE"
