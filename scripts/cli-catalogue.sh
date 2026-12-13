#!/usr/bin/env bash
# Writes the command tree the /cli page imports and the Rust catalogue test compares against.
# Run from anywhere; a stale file fails `cargo test -p intentra-runner --test cli_catalogue`.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
export PATH="$HOME/.cargo/bin:$PATH"
OUTPUT="$ROOT/apps/web/src/generated/cli-catalogue.json"

mkdir -p "$(dirname "$OUTPUT")"
TMP="$(mktemp "${TMPDIR:-/tmp}/intentra-cli-catalogue.XXXXXX")"
trap 'rm -f "$TMP"' EXIT
cargo run --quiet --manifest-path "$ROOT/crates/runner/Cargo.toml" --package intentra-runner \
  --bin intentra -- schema --tree > "$TMP"
mv "$TMP" "$OUTPUT"
