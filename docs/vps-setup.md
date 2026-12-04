# PiKo on a VPS

Operational guide for a native Debian or Ubuntu VPS. PiKo runs as one systemd service and binds directly to the VPS Tailscale IPv4 address (`http://<tailscale-ip>:8787`). No public port is opened.

- [Install from a private repository](#install-from-a-private-repository)
- [Install from a local tarball](#install-from-a-local-tarball)
- [Model provider setup](#model-provider-setup)
- [Tailscale access](#tailscale-access)
- [Tailscale ACL](#tailscale-acl)
- [Ubuntu 24.04 and bubblewrap](#ubuntu-2404-and-bubblewrap)
- [Upgrades and rollback](#upgrades-and-rollback)
- [Backups](#backups)
- [Uninstall](#uninstall)
- [Troubleshooting](#troubleshooting)

## Install from a private repository

### 1. Create a token

Create a fine-grained GitHub personal access token:

- **Repository access**: only this repository.
- **Permissions**: **Contents: Read**.

`GITHUB_TOKEN` or `GH_TOKEN` is read by both `scripts/install.sh` and `piko update`.

### 2. Cut a release

The release workflow builds and publishes on any `v*` tag:

```bash
git tag v0.1.0
git push origin v0.1.0
```

GitHub Actions runs `npm ci`, `npm run check`, packs the tarball, and attaches `piko.tar.gz`, `piko-v0.1.0.tar.gz`, and their `.sha256` files to the release.

You can also run `npm run pack:release` locally and upload the files to a release by hand.

### 3. Install

Raw file URLs do not work for a private repository. Fetch the installer through the GitHub contents API:

```bash
export GITHUB_TOKEN=<fine-grained-token>
curl -fsSL \
  -H "Authorization: Bearer $GITHUB_TOKEN" \
  -H "Accept: application/vnd.github.raw" \
  https://api.github.com/repos/K4nes/PiKo/contents/scripts/install.sh \
  -o /tmp/piko-install.sh \
  && sudo env GITHUB_TOKEN="$GITHUB_TOKEN" bash /tmp/piko-install.sh \
  && rm -f /tmp/piko-install.sh
```

If you already have a checkout, copy `scripts/install.sh` to the VPS and run `sudo env GITHUB_TOKEN="$GITHUB_TOKEN" bash install.sh`.

Saving the script first keeps your terminal attached to `sudo` so `piko setup` can prompt interactively (piping `curl | sudo bash` detaches keyboard input under `sudo`'s `use_pty`). `sudo env GITHUB_TOKEN="$GITHUB_TOKEN"` passes the token on both classic `sudo` and `sudo-rs`. The installer:

1. Installs Debian packages, Node.js 24 LTS when needed, `bubblewrap`, and Tailscale.
2. Verifies `bubblewrap` can create user namespaces.
3. Reads `releases/latest` through the GitHub API and downloads the asset with `Accept: application/octet-stream`.
4. Verifies the `.sha256` checksum when the release has one.
5. Installs into `/opt/piko/releases/v<version>`, links `/opt/piko/current`, and links `/usr/local/bin/piko`.
6. Creates the `piko` system user and `/var/lib/piko`.
7. Runs `piko setup`. When stdin is not an interactive terminal, the installer stops and prints `Finish setup in an interactive terminal: sudo piko setup`.

## Install from a local tarball

Test a build before publishing a release:

```bash
npm run pack:release
scp dist/release/piko.tar.gz root@vps:/root/piko.tar.gz
```

On the VPS, from a checkout of this repository:

```bash
sudo PIKO_TARBALL=/root/piko.tar.gz bash scripts/install.sh
```

`PIKO_TARBALL` accepts a local path or a direct URL. Set `PIKO_SKIP_SETUP=1` to install without the wizard, then run `sudo piko setup` later.

## Model provider setup

Step 5 of `piko setup` configures an optional model provider:

- `1) OpenRouter` uses the built-in `https://openrouter.ai/api/v1`.
- `2) Custom OpenAI-compatible endpoint` asks for a provider name and a base URL.

Setup fetches `<base URL>/models`, lists up to 12 models, and asks for the default model; pressing Enter picks the first. Every fetched model is seeded, so setup no longer forces a hand-typed model id. If the catalog cannot be read, setup falls back to asking for a model id.

Setup writes `MODEL_PROVIDER_ID`, `MODEL_PROVIDER_NAME`, `MODEL_BASE_URL`, `MODEL_API_KEY`, and `MODEL_ID` to `/var/lib/piko/.env`. On first start the server seeds the whole catalog. Seeding is skipped once a provider exists in **Settings → Models**. Re-running setup asks `Keep existing model provider? (Y/n)` so an existing provider stays reconfigurable.

## Tailscale access

`piko setup` runs `tailscale up` when the node is not connected, detects the node's Tailscale IPv4 address (`tailscale status --json`), clears any legacy `tailscale serve` route on `:443`, and sets `HOST=<tailscale-ip>` in `/var/lib/piko/.env`. Access stays private on your WireGuard tailnet without requiring MagicDNS or browser DNS changes, and `APP_PASSWORD` is enforced whenever `HOST` is non-loopback.

Check the current bind and URL:

```bash
tailscale ip -4
piko status
```

## Tailscale ACL

Agent `bash` keeps network access. Tag the VPS and scope its reach, so a prompt-injected agent cannot touch laptops or other sensitive devices on the tailnet.

On the VPS:

```bash
sudo tailscale up --advertise-tags=tag:piko
```

In the Tailscale admin console → **Access controls**, an allow-list policy that keeps PiKo private and isolated:

```json
{
  "tagOwners": {
    "tag:piko": ["autogroup:admin"]
  },
  "grants": [
    {
      "src": ["autogroup:member"],
      "dst": ["tag:piko"],
      "ip": ["8787"]
    },
    {
      "src": ["tag:piko"],
      "dst": ["tag:piko"],
      "ip": ["*"]
    }
  ]
}
```

Tailscale ACLs are allow rules: a node gets only what a grant names. With this policy, `tag:piko` cannot reach other devices, and members reach PiKo only on port `8787`. Internet egress from the VPS is not filtered by tailnet ACLs; use a host firewall if the agent must be limited there too.

## Ubuntu 24.04 and bubblewrap

Ubuntu 24.04 sets `kernel.apparmor_restrict_unprivileged_userns=1`, which blocks `bwrap` by default. The installer detects this and writes `/etc/apparmor.d/bwrap`:

```
abi <abi/4.0>,
include <tunables/global>

profile bwrap /usr/bin/bwrap flags=(unconfined) {
  userns,

  include if exists <local/bwrap>
}
```

Then it reloads AppArmor. Verify with:

```bash
piko doctor
```

`piko doctor` runs a real sandboxed shell (using `src/server/sandbox-bash.sh`) and reports the AppArmor fix when the test fails.

## Upgrades and rollback

```bash
sudo piko update
sudo piko update --version v0.2.0
sudo piko update --tarball /root/piko.tar.gz
sudo piko update --repo K4nes/PiKo
```

`piko update`:

1. Resolves the release (with `GITHUB_TOKEN`/`GH_TOKEN` for a private repository, or without a token for a public one).
2. Downloads the tarball and verifies the `.sha256` asset when present.
3. Extracts to `/opt/piko/releases/<tag>`.
4. Swaps `/opt/piko/current` atomically and restarts `piko.service`.
5. Polls `/api/health` for 20 seconds. On failure it restores the previous symlink, restarts, and reports the rollback.

`/var/lib/piko` is never touched by an update.

Manual rollback:

```bash
sudo ln -sfn /opt/piko/releases/v0.1.0 /opt/piko/current
sudo systemctl restart piko
piko status
```

## Backups

Stop the service, copy `DATA_DIR`, then start it again:

```bash
sudo systemctl stop piko
sudo tar -C /var/lib/piko -czf /root/piko-data-$(date +%F).tar.gz .
sudo systemctl start piko
```

`DATA_DIR` holds `app.sqlite`, `pi.sqlite`, their WAL/SHM files, `secret.key`, and `workspaces/`. One process must own the directory.

## Uninstall

```bash
sudo piko uninstall          # keeps /var/lib/piko
sudo piko uninstall --purge  # deletes /var/lib/piko too
```

Uninstall stops and disables `piko.service`, removes the unit file, clears the Serve route for PiKo's port, and removes `/opt/piko` and `/usr/local/bin/piko`.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| `piko status` shows no health response | `piko logs`, then `journalctl -u piko -n 100` |
| Setup stops at 4/6 Configuration | stdin is closed or detached. Run `sudo piko setup` in an interactive terminal; do not pipe install output into `sudo`. |
| Tailscale URL does not load | `piko status` and `tailscale ip -4`; verify `APP_PASSWORD` is set in `/var/lib/piko/.env` and port `8787` is reachable over `tailscale0` |
| Legacy `tailscale serve` route still active | Re-run `sudo piko setup`, or run `sudo tailscale serve --https=443 off` |
| `bubblewrap cannot run` | Ubuntu 24.04 AppArmor profile (above), then `piko doctor` |
| Install returns 404 | Token scope, `PIKO_REPO`, and that the release is published |
| Update rolls back | The new release is unhealthy; `piko logs` shows why. The previous release is restored |
| Forgot the password | Re-run `sudo piko setup`; blank keeps the current one (`none` only disables auth when `HOST` is loopback) |
| Lost `KEY_ENCRYPTION_SECRET` | Provider keys are unreadable; re-enter them in **Settings → Models** |

Re-running `piko setup` preserves existing values and the encryption secret. If `.env` already has a model provider, setup asks whether to keep it instead of skipping the step.
