#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

echo "[1/2] Starting PostgreSQL & Redis (docker-compose.dev.yml)..."
docker compose -f docker-compose.dev.yml up -d --wait

echo "[2/2] Starting dev servers (Ctrl+C stops all)..."
pids=()
cleanup() { kill "${pids[@]}" 2>/dev/null || true; }
trap cleanup EXIT INT TERM

(cd backend && npm run start:dev) & pids+=($!)
(cd frontend && npm run dev) & pids+=($!)

echo "Backend:  http://localhost:3001/api/docs"
echo "Frontend: http://localhost:3000"
wait
