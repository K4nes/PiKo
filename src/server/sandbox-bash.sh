#!/usr/bin/env bash
set -euo pipefail

if [ "${PIKO_ALLOW_UNSANDBOXED_BASH:-0}" = "1" ]; then
  exec env -i PATH="/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin" HOME="$PWD" PIKO_WORKSPACE="$PWD" /bin/bash "$@"
fi

if ! command -v bwrap >/dev/null 2>&1; then
  echo "bubblewrap (bwrap) is required for agent bash. Install it, or set PIKO_ALLOW_UNSANDBOXED_BASH=1 in an isolated test environment." >&2
  exit 126
fi

ws="$(pwd -P)"
args=(--die-with-parent --unshare-pid --unshare-ipc --unshare-uts --cap-drop ALL)
for path in /usr /bin /sbin /lib /lib64 /etc; do
  [ -e "$path" ] && args+=(--ro-bind "$path" "$path")
done
[ -e /run ] && args+=(--ro-bind-try /run /run)

prefix=""
IFS='/' read -r -a parts <<< "${ws#/}"
for part in "${parts[@]}"; do
  [ -z "$part" ] && continue
  prefix="$prefix/$part"
  args+=(--dir "$prefix")
done

args+=(--proc /proc --dev /dev --tmpfs /tmp)
args+=(--clearenv --setenv PATH "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin" --setenv HOME "$ws" --setenv PWD "$ws" --setenv PIKO_WORKSPACE /workspace)
args+=(--bind "$ws" "$ws" --bind "$ws" /workspace --chdir "$ws")

exec bwrap "${args[@]}" /bin/bash "$@"
