#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$PROJECT_DIR"

EXPOSE_PORT=$(awk -F '[ =]+' '/^expose_port/ {gsub(/[^0-9]/, "", $2); print $2; exit}' .preview 2>/dev/null || true)
EXPOSE_PORT="${EXPOSE_PORT:-5000}"

if [ "$EXPOSE_PORT" = "9000" ]; then
  echo "refuse to use reserved port 9000" >&2
  exit 1
fi

export NODE_ENV=production
export HOST=0.0.0.0
export PORT="$EXPOSE_PORT"

PIDS=$(ss -lptnH "sport = :${EXPOSE_PORT}" 2>/dev/null | sed -n 's/.*pid=\([0-9]\+\).*/\1/p' | sort -u || true)
if [ -n "$PIDS" ]; then
  kill $PIDS 2>/dev/null || true
  sleep 1
fi

exec node scripts/coze-start.mjs
