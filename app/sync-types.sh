#!/usr/bin/env bash
# Regenerates client types from the running backend's OpenAPI spec.
set -euo pipefail
cd "$(dirname "$0")"

SPEC_URL="${OPENAPI_SCHEMA_URL:-http://localhost:3001/api/docs-json}"
if ! curl -fsS -o /dev/null "$SPEC_URL"; then
  echo "Backend spec not reachable at $SPEC_URL. Start the backend first (npm run start:dev)." >&2
  exit 1
fi

echo "Updating frontend types..."
(cd frontend && npm run openapi:types)

echo "Client types synchronized with the backend OpenAPI spec."
