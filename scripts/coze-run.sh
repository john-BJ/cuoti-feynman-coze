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

# 部署环境（veFaaS）的代码目录只读，数据目录不可写时退到临时目录
if [ -z "${DATA_DIR:-}" ]; then
  WORKSPACE_ROOT="${COZE_WORKSPACE_PATH:-$PROJECT_DIR}"
  if ! { mkdir -p "$WORKSPACE_ROOT/data" && touch "$WORKSPACE_ROOT/data/.write-test"; } 2>/dev/null; then
    export DATA_DIR="/tmp/cuoti-data"
    mkdir -p "$DATA_DIR"
  else
    rm -f "$WORKSPACE_ROOT/data/.write-test"
  fi
fi

PIDS=$(ss -lptnH "sport = :${EXPOSE_PORT}" 2>/dev/null | sed -n 's/.*pid=\([0-9]\+\).*/\1/p' | sort -u || true)
if [ -n "$PIDS" ]; then
  kill $PIDS 2>/dev/null || true
  sleep 1
fi

exec node scripts/coze-start.mjs
