#!/usr/bin/env bash
set -euo pipefail

# Builds a self-contained release tarball: dist/client, server sources, CLI,
# and production node_modules. Run from anywhere; paths resolve from this file.
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT_DIR="$ROOT/dist/release"
SKIP_BUILD=0

usage() {
  cat <<'EOF'
Usage: scripts/pack-release.sh [--skip-build] [--out-dir <dir>]

Builds dist/release/piko-v<version>.tar.gz and a stable copy piko.tar.gz,
with .sha256 checksums for both.
EOF
}

while [ $# -gt 0 ]; do
  case "$1" in
    --skip-build) SKIP_BUILD=1; shift ;;
    --out-dir) OUT_DIR="${2:?--out-dir needs a path}"; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown option: $1" >&2; usage >&2; exit 2 ;;
  esac
done

cd "$ROOT"
VERSION="$(node -p "require('./package.json').version")"
STAGE="$(mktemp -d "${TMPDIR:-/tmp}/piko-release.XXXXXX")"
cleanup() { rm -rf "$STAGE"; }
trap cleanup EXIT

echo "==> Building PiKo v$VERSION"
if [ "$SKIP_BUILD" -eq 0 ]; then
  npm run build
fi
if [ ! -f "$ROOT/dist/client/index.html" ]; then
  echo "Missing dist/client/index.html after the build." >&2
  exit 1
fi

echo "==> Staging release tree"
mkdir -p "$STAGE/dist" "$STAGE/src" "$STAGE/bin"
cp -R "$ROOT/dist/client" "$STAGE/dist/client"
cp -R "$ROOT/src/server" "$STAGE/src/server"
cp -R "$ROOT/src/shared" "$STAGE/src/shared"
cp "$ROOT/bin/piko.mjs" "$STAGE/bin/piko.mjs"
chmod +x "$STAGE/bin/piko.mjs"
cp "$ROOT/package.json" "$ROOT/package-lock.json" "$ROOT/README.md" "$STAGE/"

echo "==> Installing production dependencies"
(cd "$STAGE" && npm ci --omit=dev --ignore-scripts --no-audit --no-fund)

NATIVE="$(find "$STAGE/node_modules" -name '*.node' -type f -print -quit)"
if [ -n "$NATIVE" ]; then
  echo "Refusing to package native binaries: $NATIVE" >&2
  echo "Add the dependency to devDependencies, or extend the staging rules." >&2
  exit 1
fi

mkdir -p "$OUT_DIR"
VERSIONED="$OUT_DIR/piko-v$VERSION.tar.gz"
STABLE="$OUT_DIR/piko.tar.gz"

# mktemp -d creates STAGE with mode 0700; normalize so non-root service user `piko` can read and chdir.
chmod 0755 "$STAGE"
chmod -R a+rX "$STAGE"

echo "==> Packing $VERSIONED"
tar --sort=name --owner=0 --group=0 --numeric-owner \
  -czf "$VERSIONED" -C "$STAGE" .
cp "$VERSIONED" "$STABLE"
(cd "$OUT_DIR" && sha256sum "piko-v$VERSION.tar.gz" > "piko-v$VERSION.tar.gz.sha256")
(cd "$OUT_DIR" && sha256sum "piko.tar.gz" > "piko.tar.gz.sha256")

echo
echo "Release v$VERSION ready in $OUT_DIR:"
ls -lh "$OUT_DIR"
