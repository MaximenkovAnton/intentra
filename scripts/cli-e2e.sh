#!/usr/bin/env bash
# End-to-end proof of the Intentra CLI against the real API: the real Fastify app
# runs on the test database with a mock OIDC device flow, and the built binary
# walks login, projects, the intent lifecycle, runners, today/search/notifications,
# memory and logout. Fails on the first mismatch and never prints a token.
#
# Required: TEST_DATABASE_URL pointing at a database owned by this script.
# Optional: E2E_BIN (default: target/debug/intentra after a cargo build),
#           E2E_WORK (kept when set), E2E_EVIDENCE (default .agile/e2e-cli-evidence.md).
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
export PATH="$HOME/.cargo/bin:$PATH"

: "${TEST_DATABASE_URL:?TEST_DATABASE_URL must name a disposable PostgreSQL database}"
EVIDENCE="${E2E_EVIDENCE:-$ROOT/.agile/e2e-cli-evidence.md}"

WORK="$(mktemp -d "${TMPDIR:-/tmp}/intentra-cli-e2e.XXXXXX")"
if [ -n "${E2E_WORK:-}" ]; then
  WORK="$E2E_WORK"
  mkdir -p "$WORK"
else
  trap 'rm -rf "$WORK"' EXIT
fi
mkdir -p "$(dirname "$EVIDENCE")"

if [ ! -f "$ROOT/packages/contracts/dist/index.js" ]; then
  pnpm --dir "$ROOT" --filter @intentra/contracts build
fi

if [ -z "${E2E_BIN:-}" ]; then
  ( cd "$ROOT" && cargo build -p intentra-runner )
  E2E_BIN="$ROOT/target/debug/intentra"
fi
if [ ! -x "$E2E_BIN" ]; then
  echo "cli-e2e: no executable at $E2E_BIN" >&2
  exit 2
fi

echo "cli-e2e: binary $E2E_BIN"
echo "cli-e2e: work $WORK"
echo "cli-e2e: database $TEST_DATABASE_URL"

E2E_BIN="$E2E_BIN" \
E2E_WORK="$WORK" \
E2E_EVIDENCE="$EVIDENCE" \
  "$ROOT/apps/api/node_modules/.bin/tsx" "$ROOT/scripts/cli/e2e.ts"

echo "cli-e2e: evidence $EVIDENCE"
