#!/usr/bin/env bash
# Never select a publishing operation by default. The CLI only publishes
# verified tarballs and keeps the independent version of ai-chat.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
exec python3 -B scripts/publish.py "$@"
