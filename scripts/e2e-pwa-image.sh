#!/usr/bin/env bash
# Built-image PWA proof: docker build/run the web image on localhost and run e2e/pwa.spec.ts.
set -euo pipefail

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
PORT=${PWA_PORT:-4190}
IMAGE=${PWA_IMAGE:-intentra-web:pwa-check}
NAME=${PWA_CONTAINER:-intentra-web-pwa-check}

cleanup() {
  docker rm -f "$NAME" >/dev/null 2>&1 || true
}
trap cleanup EXIT

docker build -f "$ROOT/infra/compose/Dockerfile.web" -t "$IMAGE" "$ROOT"

start_image() {
  docker run --rm -d --name "$NAME" -p "${PORT}:8080" --add-host api:127.0.0.1 "$@" "$IMAGE" >/dev/null
}

wait_ready() {
  for _ in $(seq 1 60); do
    if curl -fsS "http://127.0.0.1:${PORT}/healthz" >/dev/null 2>&1; then
      return 0
    fi
    sleep 1
  done
  echo "web image did not become ready on port ${PORT}" >&2
  return 1
}

run_tests() {
  ( cd "$ROOT/apps/web" && PWA_PORT="$PORT" pnpm exec playwright test --config playwright.pwa.config.ts "$@" )
}

TMP=$(mktemp -d)
trap 'cleanup; rm -rf "$TMP"' EXIT

start_image
wait_ready
run_tests --grep-invert "@update|@signout"

docker cp "$NAME:/usr/share/nginx/html/sw.js" "$TMP/original.js" >/dev/null
cp "$TMP/original.js" "$TMP/swapped.js"
sed -i 's/const BUILD_ID = "[0-9a-f]\{12\}"/const BUILD_ID = "ffffffffffff"/' "$TMP/swapped.js"
PWA_CONTAINER="$NAME" PWA_SW_SOURCE="$TMP/swapped.js" PWA_SW_ORIGINAL="$TMP/original.js" \
  run_tests --grep "@update"

run_tests --grep "@signout"
