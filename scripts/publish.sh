#!/usr/bin/env bash
# Publish @klozon-ai/* packages to npm in dependency order.
#
# Prerequisites (check before running; this script does not publish blindly):
#   1. `npm login` with access to the package scope.
#      Your account must have publish rights for the @klozon-ai scope.
#   2. The six SDK package versions must match the current release plan.
#      ai-chat is independently versioned.
#   3. `pnpm install --frozen-lockfile`, `pnpm build`, `pnpm typecheck`, `pnpm test` are green.
#
# Usage:
#   ./scripts/publish.sh --dry-run   # verify tarballs, publish nothing
#   ./scripts/publish.sh --dry-run --sealed /absolute/path/to/dist
#   ./scripts/publish.sh             # standalone six-package release only
#
# npm versions are immutable: never republish a version with different bytes.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

# The coordinated audit consumes the exact frozen archives, including ai-chat.
if [[ "${1:-}" == "--dry-run" && "${2:-}" == "--sealed" && $# == 3 ]]; then
  exec python3 -B scripts/check-sealed.py "$3"
fi
if [[ $# -gt 1 || ( $# -eq 1 && "$1" != "--dry-run" ) ]]; then
  echo "Usage: scripts/publish.sh [--dry-run [--sealed ABSOLUTE_DIR]]" >&2
  exit 2
fi
DRY_RUN=0
if [[ "${1:-}" == "--dry-run" ]]; then
  DRY_RUN=1
fi

# --- preflight ---------------------------------------------------------------
if [[ $DRY_RUN -eq 0 ]]; then
  if ! npm whoami >/dev/null 2>&1; then
    echo "ERROR: not logged in to npm. Run 'npm login' first." >&2
    exit 1
  fi
  echo "npm identity: $(npm whoami)"
fi

for pkg in core astro next nuxt svelte storefront ai-chat; do
  version="$(python3 -c "import json;print(json.load(open('packages/$pkg/package.json'))['version'])")"
  echo "  @klozon-ai/$pkg@$version"
done

# Build from scratch so dist/ matches the committed sources.
pnpm build

# Verify @klozon-ai/ai-chat integrity manifest matches its built artifacts.
(cd packages/ai-chat && pnpm test)

# Verify workspace:* is rewritten to a concrete version in packed tarballs.
tmpdir="$(mktemp -d)"
trap 'rm -rf "$tmpdir"' EXIT
(cd packages/astro && pnpm pack --pack-destination "$tmpdir" >/dev/null)
astro_dep="$(tar xOf "$tmpdir"/klozon-ai-astro-*.tgz package/package.json \
  | python3 -c "import json,sys;print(json.load(sys.stdin)['dependencies']['@klozon-ai/core'])")"
if [[ "$astro_dep" == workspace:* ]]; then
  echo "ERROR: workspace protocol leaked into the tarball" >&2
  exit 1
fi
echo "packed @klozon-ai/astro depends on @klozon-ai/core@$astro_dep"

# --- publish -----------------------------------------------------------------
# core first: every adapter declares a hard dependency on it. pnpm publish -r
# resolves the topological order, but we make it explicit for auditability.
PKGS=(core astro next nuxt svelte storefront)

if [[ $DRY_RUN -eq 1 ]]; then
  echo "--- DRY RUN (nothing will be published) ---"
  pnpm publish -r --dry-run --no-git-checks
  exit 0
fi

for pkg in "${PKGS[@]}"; do
  echo "--- publishing @klozon-ai/$pkg ---"
  (cd "packages/$pkg" && pnpm publish --registry https://registry.npmjs.org --access public --no-git-checks)
done

# --- verify ------------------------------------------------------------------
for pkg in "${PKGS[@]}"; do
  version="$(python3 -c "import json;print(json.load(open('packages/$pkg/package.json'))['version'])")"
  published="$(npm view "@klozon-ai/$pkg@$version" version 2>/dev/null || true)"
  if [[ "$published" != "$version" ]]; then
    echo "ERROR: @klozon-ai/$pkg@$version not visible on npm" >&2
    exit 1
  fi
  echo "verified @klozon-ai/$pkg@$published"
done

echo "The six SDK packages are verified. Check the independent ai-chat version before proceeding."
