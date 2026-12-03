#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
DIST="$ROOT/dist/release"
LICENSE="$ROOT/LICENSE"
TARGETS=(
  x86_64-unknown-linux-gnu
  aarch64-unknown-linux-gnu
  x86_64-apple-darwin
  aarch64-apple-darwin
  x86_64-pc-windows-msvc
)

fail() {
  echo "release: $*" >&2
  exit 1
}

workspace_version() {
  awk '
    /^\[workspace.package\]/ { section = 1; next }
    /^\[/ { section = 0 }
    section && /^version = "/ { line = $0; sub(/^version = "/, "", line); sub(/"$/, "", line); print line; exit }
  ' "$ROOT/Cargo.toml"
}

host_target() {
  case "$(uname -s):$(uname -m)" in
    Linux:x86_64) echo x86_64-unknown-linux-gnu ;;
    Linux:aarch64 | Linux:arm64) echo aarch64-unknown-linux-gnu ;;
    Darwin:x86_64) echo x86_64-apple-darwin ;;
    Darwin:arm64) echo aarch64-apple-darwin ;;
    MINGW*:x86_64 | MSYS*:x86_64 | CYGWIN*:x86_64) echo x86_64-pc-windows-msvc ;;
    *) return 1 ;;
  esac
}

VERSION="$(workspace_version)"
[[ -n "$VERSION" ]] || fail "cannot read the workspace version from Cargo.toml"

TARGET="${1:-}"
if [[ -z "$TARGET" ]]; then
  TARGET="$(host_target)" || fail "unsupported host $(uname -s)/$(uname -m); pass a target explicitly"
fi
case " ${TARGETS[*]} " in
  *" $TARGET "*) ;;
  *) fail "unsupported target $TARGET; expected one of: ${TARGETS[*]}" ;;
esac

TAG="${GITHUB_REF_NAME:-}"
if [[ -z "$TAG" ]]; then
  TAG="$(git -C "$ROOT" describe --tags --exact-match HEAD 2>/dev/null || true)"
fi
if [[ -n "$TAG" && "$TAG" != "v$VERSION" ]]; then
  fail "tag $TAG does not match the workspace version v$VERSION"
fi

read -r -a CARGO_CMD <<< "${CARGO_COMMAND:-cargo build}"
"${CARGO_CMD[@]}" --release --locked --package intentra-runner --target "$TARGET"

BUILD_DIR="$ROOT/target/$TARGET/release"
BINARIES=(intentra intentra-runner)
[[ "$TARGET" == *windows* ]] && BINARIES=(intentra.exe intentra-runner.exe)
for binary in "${BINARIES[@]}"; do
  [[ -f "$BUILD_DIR/$binary" ]] || fail "build produced no binary at $BUILD_DIR/$binary"
done

HOST_TARGET="$(host_target || true)"
if [[ "$TARGET" == "$HOST_TARGET" ]]; then
  for binary in "${BINARIES[@]}"; do
    REPORTED="$("$BUILD_DIR/$binary" --version)"
    EXPECTED="${binary%.exe} $VERSION"
    [[ "$REPORTED" == "$EXPECTED" ]] || fail "$binary reports '$REPORTED', expected '$EXPECTED'"
  done
fi

ASSETS_TMP=""
ASSETS_DIR="${RELEASE_ASSETS_DIR:-}"
if [[ -z "$ASSETS_DIR" ]]; then
  [[ "$TARGET" == "$HOST_TARGET" ]] || fail "cross-target packaging needs RELEASE_ASSETS_DIR with man/ and completions/"
  ASSETS_TMP="$(mktemp -d)"
  ASSETS_DIR="$ASSETS_TMP"
  "$ROOT/scripts/release/assets.sh" "$BUILD_DIR/${BINARIES[0]}" "$ASSETS_DIR" "$VERSION"
fi
ASSETS_DIR="$(cd "$ASSETS_DIR" && pwd)" || fail "cannot resolve RELEASE_ASSETS_DIR"
[[ -d "$ASSETS_DIR/man" ]] || fail "$ASSETS_DIR has no man/ directory"
[[ -d "$ASSETS_DIR/completions" ]] || fail "$ASSETS_DIR has no completions/ directory"

STAGING="$(mktemp -d)"
trap 'rm -rf "$STAGING" "${ASSETS_TMP:-}"' EXIT
for binary in "${BINARIES[@]}"; do
  cp "$BUILD_DIR/$binary" "$STAGING/$binary"
done
cp "$LICENSE" "$STAGING/LICENSE"
cp -R "$ASSETS_DIR/man" "$STAGING/man"
cp -R "$ASSETS_DIR/completions" "$STAGING/completions"

EXTENSION=tar.gz
[[ "$TARGET" == *windows* ]] && EXTENSION=zip
NAME="intentra-$VERSION-$TARGET.$EXTENSION"
mkdir -p "$DIST"
ARCHIVE="$DIST/$NAME"
ENTRIES=("${BINARIES[@]}" LICENSE man completions)

if [[ "$EXTENSION" == tar.gz ]]; then
  tar -czf "$ARCHIVE" -C "$STAGING" "${ENTRIES[@]}"
elif command -v zip >/dev/null 2>&1; then
  (cd "$STAGING" && zip -qr "$ARCHIVE" "${ENTRIES[@]}")
elif [[ -x /c/Windows/System32/tar.exe ]]; then
  /c/Windows/System32/tar.exe -a -c -f "$ARCHIVE" -C "$STAGING" "${ENTRIES[@]}"
else
  fail "packaging a Windows zip needs zip or the Windows tar at /c/Windows/System32/tar.exe"
fi

if command -v sha256sum >/dev/null 2>&1; then
  HASH=(sha256sum)
else
  HASH=(shasum -a 256)
fi
(cd "$DIST" && "${HASH[@]}" "$NAME" > "$NAME.sha256")

echo "release: version $VERSION, target $TARGET"
echo "release: binaries ${BINARIES[*]}"
echo "release: archive $ARCHIVE"
echo "release: checksum $ARCHIVE.sha256"
