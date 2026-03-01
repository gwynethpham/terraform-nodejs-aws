#!/usr/bin/env bash
set -euo pipefail

: "${FRONTEND_BUCKET:?Set FRONTEND_BUCKET}"
: "${CLOUDFRONT_DISTRIBUTION_ID:?Set CLOUDFRONT_DISTRIBUTION_ID}"
# Build-time variables: any exported VITE_* variable, or a .env.production.local file next to
# this script (Vite reads both; exported values win). They are baked into public JS: no secrets.
if [ -z "${VITE_API_BASE_URL:-}" ] && ! grep -qs '^VITE_API_BASE_URL=' .env.production.local; then
  echo "Set VITE_API_BASE_URL (export it, or put it in .env.production.local)" >&2
  exit 1
fi

npm ci
npm run build
aws s3 sync dist/ "s3://${FRONTEND_BUCKET}/" --delete
aws cloudfront create-invalidation \
  --distribution-id "$CLOUDFRONT_DISTRIBUTION_ID" \
  --paths "/*"
