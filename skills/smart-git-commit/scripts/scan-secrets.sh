#!/usr/bin/env bash
set -euo pipefail

if ! command -v node >/dev/null 2>&1; then
  printf '%s\n' '{"status":"error","message":"Node.js 18 or newer is required."}'
  exit 1
fi

exec node "$(dirname "${BASH_SOURCE[0]}")/inspect-changes.mjs" scan "$@"
