#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$PROJECT_DIR"

pnpm install --frozen-lockfile
node scripts/build-release.mjs

# build/server 独立包不在 pnpm workspace 内，需显式链接运行时依赖
ln -sfn ../../apps/server/node_modules build/server/node_modules
