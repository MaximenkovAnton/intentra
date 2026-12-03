#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

BIN="${1:-}"
OUT="${2:-}"
VERSION="${3:-${GITHUB_REF_NAME:-}}"
VERSION="${VERSION#v}"

fail() {
  echo "release: $*" >&2
  exit 1
}

[[ -n "$BIN" && -n "$OUT" ]] || fail "usage: assets.sh <intentra-binary> <output-directory> [version]"
[[ "$OUT" != "/" ]] || fail "refusing to use / as the output directory"
BIN="$(cd "$(dirname "$BIN")" && pwd)/$(basename "$BIN")"
[[ -x "$BIN" ]] || fail "no executable at $BIN"

if [[ -z "$VERSION" ]]; then
  VERSION="$(awk '
    /^\[workspace.package\]/ { section = 1; next }
    /^\[/ { section = 0 }
    section && /^version = "/ { line = $0; sub(/^version = "/, "", line); sub(/"$/, "", line); print line; exit }
  ' "$ROOT/Cargo.toml")"
fi
[[ -n "$VERSION" ]] || fail "cannot read the workspace version from Cargo.toml"

mkdir -p "$OUT"
rm -rf "$OUT/man" "$OUT/completions"
mkdir -p "$OUT/man" "$OUT/completions"

(cd "$OUT" && "$BIN" man)

SHELLS=(bash zsh fish)
for shell in "${SHELLS[@]}"; do
  "$BIN" completions "$shell" > "$OUT/completions/intentra.$shell"
done

PAGES="$(find "$OUT/man" -type f -name '*.1' | wc -l | tr -d ' ')"
[[ "$PAGES" -gt 0 ]] || fail "intentra man wrote no pages into $OUT/man"

if command -v sha256sum >/dev/null 2>&1; then
  HASH=(sha256sum)
else
  HASH=(shasum -a 256)
fi

MAN_ARCHIVE="intentra-man-$VERSION.tar.gz"
COMPLETIONS_ARCHIVE="intentra-completions-$VERSION.tar.gz"
(cd "$OUT" && tar -czf "$MAN_ARCHIVE" man && tar -czf "$COMPLETIONS_ARCHIVE" completions)
for archive in "$MAN_ARCHIVE" "$COMPLETIONS_ARCHIVE"; do
  (cd "$OUT" && "${HASH[@]}" "$archive" > "$archive.sha256")
done

echo "release: man pages $PAGES in $OUT/man"
echo "release: completions ${SHELLS[*]} in $OUT/completions"
echo "release: assets $OUT/$MAN_ARCHIVE $OUT/$COMPLETIONS_ARCHIVE"
