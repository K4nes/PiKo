#!/usr/bin/env bash
set -euo pipefail

# PiKo installer for Debian and Ubuntu VPS hosts (amd64, arm64).
# Installs a prebuilt release tarball. It does not clone the repository or build.
#
# Usage:
#   curl -fsSL <install.sh-url> -o /tmp/piko-install.sh && sudo env GITHUB_TOKEN="$GITHUB_TOKEN" bash /tmp/piko-install.sh
#
# Environment:
#   PIKO_REPO         GitHub repository (default K4nes/PiKo)
#   PIKO_VERSION      Release tag, or latest (default latest)
#   PIKO_TARBALL      Local path or direct URL of a piko tarball
#   GITHUB_TOKEN      Read private GitHub releases (GH_TOKEN also works)
#   PIKO_INSTALL_DIR  Install root (default /opt/piko)
#   PIKO_DATA_DIR     Data directory (default /var/lib/piko)
#   PIKO_SKIP_SETUP   Set to 1 to skip the interactive setup

PIKO_REPO="${PIKO_REPO:-K4nes/PiKo}"
PIKO_VERSION="${PIKO_VERSION:-latest}"
PIKO_TARBALL="${PIKO_TARBALL:-}"
PIKO_INSTALL_DIR="${PIKO_INSTALL_DIR:-/opt/piko}"
PIKO_DATA_DIR="${PIKO_DATA_DIR:-/var/lib/piko}"
PIKO_SKIP_SETUP="${PIKO_SKIP_SETUP:-0}"
PIKO_TOKEN="${GITHUB_TOKEN:-${GH_TOKEN:-}}"
MIN_NODE="22.19.0"

TMP_DIR=""
log() { printf '\033[1m==>\033[0m %s\n' "$*"; }
warn() { printf '\033[33m!\033[0m %s\n' "$*" >&2; }
die() { printf '\033[31mError:\033[0m %s\n' "$*" >&2; exit 1; }
cleanup() { if [ -n "$TMP_DIR" ]; then rm -rf "$TMP_DIR"; fi; }
trap cleanup EXIT

if [ "$(id -u)" -ne 0 ]; then
  die "Root is required. Re-run with: sudo env GITHUB_TOKEN=\"\$GITHUB_TOKEN\" bash (see README)."
fi
if [ ! -r /etc/debian_version ]; then
  die "PiKo supports Debian and Ubuntu only. See docs/vps-setup.md."
fi

case "$(uname -m)" in
  x86_64 | amd64 | aarch64 | arm64) ;;
  *) warn "Untested CPU architecture: $(uname -m). Continuing." ;;
esac

log "Installing system packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y --no-install-recommends curl ca-certificates gnupg bubblewrap tar

node_ok() {
  command -v node >/dev/null 2>&1 || return 1
  node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=19)?0:1)' >/dev/null 2>&1
}

if ! node_ok; then
  log "Installing Node.js 24 LTS from NodeSource"
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
  apt-get install -y --no-install-recommends nodejs
fi
node_ok || die "Node.js $MIN_NODE or newer is required. Install it and re-run."

bwrap_ok() {
  bwrap --unshare-user --unshare-pid --ro-bind / / --dev /dev --proc /proc -- /bin/true >/dev/null 2>&1
}

if ! bwrap_ok; then
  if [ "$(cat /proc/sys/kernel/apparmor_restrict_unprivileged_userns 2>/dev/null || echo 0)" = "1" ]; then
    log "Allowing bubblewrap user namespaces (Ubuntu 24.04 AppArmor)"
    cat >/etc/apparmor.d/bwrap <<'EOF'
abi <abi/4.0>,
include <tunables/global>

profile bwrap /usr/bin/bwrap flags=(unconfined) {
  userns,

  include if exists <local/bwrap>
}
EOF
    systemctl reload apparmor || warn "Could not reload AppArmor; reboot and re-run if bubblewrap still fails."
  fi
fi
bwrap_ok || die "bubblewrap cannot create user namespaces. See docs/vps-setup.md."

if ! command -v tailscale >/dev/null 2>&1; then
  log "Installing Tailscale"
  curl -fsSL https://tailscale.com/install.sh | sh
fi
systemctl enable --now tailscaled || warn "Could not start tailscaled. Run: sudo systemctl enable --now tailscaled"

TMP_DIR="$(mktemp -d)"
tarball="$TMP_DIR/piko.tar.gz"

if [ -n "$PIKO_TARBALL" ]; then
  log "Using tarball $PIKO_TARBALL"
  case "$PIKO_TARBALL" in
    http://* | https://*)
      curl -fsSL --retry 3 --retry-delay 2 -o "$tarball" "$PIKO_TARBALL" || die "Could not download $PIKO_TARBALL."
      ;;
    *)
      [ -f "$PIKO_TARBALL" ] || die "Tarball not found: $PIKO_TARBALL"
      cp "$PIKO_TARBALL" "$tarball"
      ;;
  esac
else
  if [ -z "$PIKO_REPO" ]; then
    die "Set PIKO_REPO=owner/repo, or pass PIKO_TARBALL=/path/to/piko.tar.gz."
  fi

  log "Reading release $PIKO_VERSION from $PIKO_REPO"
  api="https://api.github.com/repos/$PIKO_REPO/releases/latest"
  if [ "$PIKO_VERSION" != "latest" ]; then
    api="https://api.github.com/repos/$PIKO_REPO/releases/tags/$PIKO_VERSION"
  fi

  curl_args=(-fsSL --retry 3 --retry-delay 2 -H "Accept: application/vnd.github+json")
  if [ -n "$PIKO_TOKEN" ]; then
    curl_args+=(-H "Authorization: Bearer $PIKO_TOKEN")
  fi

  if ! curl "${curl_args[@]}" -o "$TMP_DIR/release.json" "$api"; then
    die "Could not read release metadata from $PIKO_REPO. Set GITHUB_TOKEN for a private repository."
  fi

  node --input-type=module - "$TMP_DIR/release.json" "$([ -n "$PIKO_TOKEN" ] && echo yes || echo no)" <<'JS' >"$TMP_DIR/assets.txt"
import { readFileSync } from "node:fs";
const release = JSON.parse(readFileSync(process.argv[2], "utf8"));
const useToken = process.argv[3] === "yes";
const preferred = [`piko-${release.tag_name}.tar.gz`, "piko.tar.gz"];
const asset =
  preferred.map((name) => release.assets.find((item) => item.name === name)).find(Boolean) ??
  release.assets.find((item) => /^piko.*\.tar\.gz$/.test(item.name));
if (!asset) {
  console.error(`Release ${release.tag_name} has no piko tarball asset.`);
  process.exit(1);
}
const checksum = release.assets.find((item) => item.name === `${asset.name}.sha256`);
const url = (item) => (useToken ? item.url : item.browser_download_url);
console.log(asset.name);
console.log(url(asset));
console.log(checksum ? checksum.name : "");
console.log(checksum ? url(checksum) : "");
JS

  mapfile -t assets <"$TMP_DIR/assets.txt"
  asset_name="${assets[0]}"
  asset_url="${assets[1]}"
  [ -n "$asset_name" ] && [ -n "$asset_url" ] || die "Could not resolve a release asset."

  log "Downloading $asset_name"
  download_args=(-fsSL --retry 3 --retry-delay 2)
  if [ -n "$PIKO_TOKEN" ]; then
    download_args+=(-H "Authorization: Bearer $PIKO_TOKEN" -H "Accept: application/octet-stream")
  fi
  curl "${download_args[@]}" -o "$tarball" "$asset_url" || die "Download failed: $asset_name"

  if [ "${#assets[@]}" -ge 4 ] && [ -n "${assets[3]:-}" ]; then
    curl "${download_args[@]}" -o "$TMP_DIR/checksum.sha256" "${assets[3]}" || die "Checksum download failed."
    expected="$(awk '{print $1}' "$TMP_DIR/checksum.sha256")"
    actual="$(sha256sum "$tarball" | awk '{print $1}')"
    [ "$expected" = "$actual" ] || die "Checksum mismatch for $asset_name."
    log "Checksum verified"
  fi
fi

log "Installing PiKo"
extract="$TMP_DIR/extract"
mkdir -p "$extract"
tar -xzf "$tarball" -C "$extract"
[ -f "$extract/package.json" ] || die "Invalid tarball: package.json is missing."
version="$(node -e 'process.stdout.write(JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8")).version)' "$extract/package.json")"

install -d -m 0755 "$PIKO_INSTALL_DIR/releases"
target="$PIKO_INSTALL_DIR/releases/v$version"
# Never delete a live release: a same-version re-install gets its own directory.
if [ -e "$target" ]; then
  target="$target-$(date +%s)"
fi
mv "$extract" "$target"
chmod 0755 "$target"
chmod -R a+rX "$target"
chmod +x "$target/bin/piko.mjs"
ln -sfn "$target" "$PIKO_INSTALL_DIR/current"
install -d -m 0755 /usr/local/bin
ln -sfn "$PIKO_INSTALL_DIR/current/bin/piko.mjs" /usr/local/bin/piko

if ! id -u piko >/dev/null 2>&1; then
  useradd --system --home "$PIKO_DATA_DIR" --shell /usr/sbin/nologin piko
fi
install -d -m 0700 -o piko -g piko "$PIKO_DATA_DIR"

if [ -n "$PIKO_REPO" ]; then
  env_file="$PIKO_DATA_DIR/.env"
  if ! grep -q '^PIKO_REPO=' "$env_file" 2>/dev/null; then
    umask 077
    printf 'PIKO_REPO=%s\n' "$PIKO_REPO" >>"$env_file"
    chown piko:piko "$env_file"
    chmod 0600 "$env_file"
  fi
fi

if [ "$PIKO_SKIP_SETUP" = "1" ]; then
  log "Skipping setup (PIKO_SKIP_SETUP=1)"
  echo "Finish later with: sudo piko setup"
elif [ ! -t 0 ]; then
  # When piped into sudo (use_pty), /dev/tty is sudo's isolated PTY and never receives keyboard input.
  echo
  log "PiKo v$version installed"
  echo "  Finish setup in your terminal:"
  echo "    sudo piko setup"
  exit 0
else
  log "Starting interactive setup"
  PIKO_REPO="$PIKO_REPO" PIKO_DATA_DIR="$PIKO_DATA_DIR" PIKO_INSTALL_DIR="$PIKO_INSTALL_DIR" \
    /usr/local/bin/piko setup
fi

echo
log "PiKo v$version installed"
echo "  CLI     piko --help"
echo "  Status  piko status"
