#!/usr/bin/env bash
set -euo pipefail

if [ -z "${MODEL_API_KEY:-}" ] && ! grep -q '^MODEL_API_KEY=.' .env 2>/dev/null; then
  echo "MODEL_API_KEY must be set in .env or the environment." >&2
  exit 1
fi

compose=(docker compose -f docker-compose.test.yml)

cleanup() {
  "${compose[@]}" down --volumes --remove-orphans >/dev/null 2>&1 || true
}
trap cleanup EXIT

"${compose[@]}" up --build --abort-on-container-exit --exit-code-from test
