#!/usr/bin/env node
import { spawn, spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import {
  chmodSync,
  chownSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const PKG_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const VERSION = JSON.parse(readFileSync(join(PKG_ROOT, "package.json"), "utf8")).version;
const DEFAULT_DATA_DIR = "/var/lib/piko";
const DEFAULT_INSTALL_DIR = "/opt/piko";
const DEFAULT_PORT = 8787;
const DEFAULT_REPO = "K4nes/PiKo";
const SERVICE_NAME = "piko";
const CLI_PATH = "/usr/local/bin/piko";
const HEALTH_TIMEOUT_MS = 15_000;
const MIN_NODE = "22.19.0";

const useColor = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;
const paint = (code) => (text) => (useColor ? `\x1b[${code}m${text}\x1b[0m` : String(text));
const bold = paint("1");
const dim = paint("2");
const red = paint("31");
const green = paint("32");
const yellow = paint("33");
const cyan = paint("36");

const HELP = `PiKo — self-hosted workspace for persistent AI agents

Usage: piko <command> [options]

Commands:
  serve                 Run the server in the foreground
  setup                 Configure this VPS: Tailscale IP, env file, systemd
  start | stop | restart
                        Control the piko systemd service
  status                Show version, service state, health, and Tailscale URL
  logs                  Follow the service journal
  doctor                Check prerequisites and installation health
  update                Install a newer release and restart
  uninstall             Remove the service and files (keeps DATA_DIR)
  --version             Print the version
  --help                Print this help

Options:
  --data-dir <dir>      Data directory (default ${DEFAULT_DATA_DIR})
  --env-file <file>     Env file (default <data-dir>/.env)
  --install-dir <dir>   Install root (default ${DEFAULT_INSTALL_DIR}, detected from this file)
  --port <port>         Local port (default ${DEFAULT_PORT})

Update options:
  --tarball <path|url>  Install a local tarball or direct URL instead of GitHub
  --version <tag>       Release tag (default latest)
  --repo <owner/repo>   GitHub repository (default PIKO_REPO)

Logs options:
  -n, --lines <count>   Number of lines (default 100)
  --no-follow           Print and exit

Uninstall options:
  --purge               Also delete DATA_DIR (databases and workspaces)
  --yes                 Skip the confirmation prompt

Environment:
  GITHUB_TOKEN / GH_TOKEN   Read private GitHub releases
  PIKO_REPO                 Default GitHub repository
  PIKO_DATA_DIR             Default data directory
  PIKO_INSTALL_DIR          Default install root
  PIKO_ENV_FILE             Env file for serve and setup
`;

function heading(text) {
  console.log(`\n${bold(text)}`);
}
function info(text) {
  console.log(`  ${text}`);
}
function ok(text) {
  console.log(`  ${green("✓")} ${text}`);
}
function warn(text) {
  console.log(`  ${yellow("!")} ${text}`);
}
function fail(text) {
  console.log(`  ${red("✗")} ${text}`);
}
function note(text) {
  console.log(`  ${dim(text)}`);
}
function die(message, code = 1) {
  console.error(`\n${red("Error:")} ${message}\n`);
  process.exit(code);
}

function isRoot() {
  return typeof process.getuid === "function" && process.getuid() === 0;
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { stdio: "inherit", ...options });
  if (result.error) throw new Error(`${command}: ${result.error.message}`);
  return result.status ?? 1;
}

function capture(command, args, options = {}) {
  const result = spawnSync(command, args, { encoding: "utf8", ...options });
  return {
    status: result.status ?? 1,
    stdout: (result.stdout ?? "").trim(),
    stderr: (result.stderr ?? "").trim(),
    error: result.error,
  };
}

function commandPath(name) {
  const dirs = [
    ...(process.env.PATH ?? "").split(":"),
    "/usr/local/sbin",
    "/usr/local/bin",
    "/usr/sbin",
    "/usr/bin",
    "/sbin",
    "/bin",
  ].filter(Boolean);
  for (const dir of dirs) {
    const candidate = join(dir, name);
    try {
      if (statSync(candidate).isFile()) return candidate;
    } catch {
      // Not in this directory.
    }
  }
  return null;
}

function chownPiko(targetPath) {
  const uid = Number.parseInt(capture("id", ["-u", "piko"]).stdout, 10);
  const gid = Number.parseInt(capture("id", ["-g", "piko"]).stdout, 10);
  if (!Number.isInteger(uid) || !Number.isInteger(gid)) die("Could not resolve the piko user or group (id -u piko, id -g piko).");
  chownSync(targetPath, uid, gid);
}

function requireCommand(name) {
  const found = commandPath(name);
  if (!found) die(`${name} is not installed. See docs/vps-setup.md.`);
  return found;
}

function versionAtLeast(current, minimum) {
  const parse = (value) => value.split(".").map((part) => Number.parseInt(part, 10) || 0);
  const a = parse(current);
  const b = parse(minimum);
  for (let i = 0; i < 3; i += 1) {
    if ((a[i] ?? 0) > (b[i] ?? 0)) return true;
    if ((a[i] ?? 0) < (b[i] ?? 0)) return false;
  }
  return true;
}

function readEnvFile(file) {
  if (!existsSync(file)) return {};
  const values = {};
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!match) continue;
    let value = match[2].trim();
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1);
    }
    values[match[1]] = value;
  }
  return values;
}

function quoteEnv(value) {
  const text = String(value);
  return /[^A-Za-z0-9_@%+=:,./-]/.test(text) ? `"${text.replace(/(["\\])/g, "\\$1")}"` : text;
}

function writeEnvFile(file, values) {
  const lines = ["# Written by piko setup. Re-run `piko setup` to change values."];
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined || value === null || value === "") continue;
    lines.push(`${key}=${quoteEnv(value)}`);
  }
  const tmp = `${file}.tmp-${process.pid}`;
  writeFileSync(tmp, `${lines.join("\n")}\n`, { mode: 0o600 });
  chmodSync(tmp, 0o600);
  renameSync(tmp, file);
}

function unitPath() {
  return `/etc/systemd/system/${SERVICE_NAME}.service`;
}

function systemctl(args, options = {}) {
  return run("systemctl", args, options);
}

function timeoutSignal(ms) {
  return AbortSignal.timeout(ms);
}

function isLoopbackHost(host) {
  const value = String(host ?? "").trim().toLowerCase();
  return !value || value === "127.0.0.1" || value === "::1" || value === "localhost";
}

function healthHost(host = "127.0.0.1") {
  const value = String(host ?? "").trim();
  if (!value || value === "0.0.0.0" || value === "::") return "127.0.0.1";
  return value.includes(":") && !value.startsWith("[") ? `[${value}]` : value;
}

async function readHealth(port, host = "127.0.0.1") {
  try {
    const response = await fetch(`http://${healthHost(host)}:${port}/api/health`, { signal: timeoutSignal(2_000) });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}

async function waitForHealth(port, seconds, host = "127.0.0.1") {
  const deadline = Date.now() + seconds * 1_000;
  while (Date.now() < deadline) {
    const health = await readHealth(port, host);
    if (health) return health;
    await new Promise((done) => setTimeout(done, 500));
  }
  return null;
}

function tailscaleStatus() {
  if (!commandPath("tailscale")) return null;
  const result = capture("tailscale", ["status", "--json"]);
  if (result.status !== 0 || !result.stdout) return null;
  try {
    return JSON.parse(result.stdout);
  } catch {
    return null;
  }
}

function tailscaleIpv4(status = tailscaleStatus()) {
  const candidates = Array.isArray(status?.Self?.TailscaleIPs) ? status.Self.TailscaleIPs : [];
  for (const ip of candidates) {
    const trimmed = String(ip ?? "").trim();
    if (/^\d+\.\d+\.\d+\.\d+$/.test(trimmed)) return trimmed;
  }
  if (!commandPath("tailscale")) return null;
  const cli = capture("tailscale", ["ip", "-4"]);
  const fallback = cli.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => /^\d+\.\d+\.\d+\.\d+$/.test(line));
  return fallback || null;
}

function serveStatus() {
  if (!commandPath("tailscale")) return null;
  const result = capture("tailscale", ["serve", "status", "--json"]);
  if (result.status !== 0 || !result.stdout) return null;
  try {
    return JSON.parse(result.stdout);
  } catch {
    return null;
  }
}

function serveTargetsPort(port) {
  const status = serveStatus();
  if (!status) return false;
  const text = JSON.stringify(status);
  return text.includes(`127.0.0.1:${port}`) || text.includes(`localhost:${port}`);
}

function detectInstallRoot() {
  const configured = process.env.PIKO_INSTALL_DIR?.trim();
  if (configured) return resolve(configured);
  const parts = PKG_ROOT.split(sep);
  const index = parts.lastIndexOf("releases");
  if (index > 0) return resolve(parts.slice(0, index).join(sep) || sep);
  return PKG_ROOT;
}

function contextFromFlags(flags) {
  const explicitData = flags["data-dir"] ?? process.env.PIKO_DATA_DIR ?? process.env.DATA_DIR;
  const dataDir = resolve(explicitData ?? DEFAULT_DATA_DIR);
  const envFile = resolve(flags["env-file"] ?? process.env.PIKO_ENV_FILE ?? join(dataDir, ".env"));
  const installed = readEnvFile(envFile);
  const port = Number(flags.port ?? installed.PORT ?? process.env.PORT ?? DEFAULT_PORT) || DEFAULT_PORT;
  const host = String(flags.host ?? installed.HOST ?? "127.0.0.1");
  const installRoot = resolve(flags["install-dir"] ?? detectInstallRoot());
  // On an unconfigured laptop, leave DATA_DIR unset so the server uses ./data.
  const dataDirExplicit = Boolean(explicitData) || existsSync(envFile);
  return { dataDir, envFile, dataDirExplicit, installed, port, host, installRoot };
}

function testSandbox() {
  const script = join(PKG_ROOT, "src/server/sandbox-bash.sh");
  if (!existsSync(script)) return { ok: false, detail: `Missing ${script}` };
  const dir = mkdtempSync(join(tmpdir(), "piko-sandbox-"));
  try {
    const result = capture("bash", [script, "-lc", "printf piko-sandbox-ok"], { cwd: dir });
    const okResult = result.status === 0 && result.stdout.includes("piko-sandbox-ok");
    const detail = (result.stderr || result.stdout).split("\n").find(Boolean) ?? `exit ${result.status}`;
    return { ok: okResult, detail };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function appArmorRestriction() {
  try {
    return readFileSync("/proc/sys/kernel/apparmor_restrict_unprivileged_userns", "utf8").trim() === "1";
  } catch {
    return false;
  }
}

function printAppArmorGuidance() {
  warn("Ubuntu 24.04 restricts unprivileged user namespaces (AppArmor).");
  info("Run the installer again, or add /etc/apparmor.d/bwrap manually:");
  note('  abi <abi/4.0>,\n  include <tunables/global>\n  profile bwrap /usr/bin/bwrap flags=(unconfined) {\n    userns,\n    include if exists <local/bwrap>\n  }');
  note("  sudo systemctl reload apparmor");
}

async function flushOutput() {
  if (!process.stdout.writableLength) return;
  await new Promise((resolveFlush) => process.stdout.write("", resolveFlush));
}

async function readHiddenRaw(input) {
  const stdin = input;
  if (stdin.destroyed || stdin.readableEnded) return null;
  let value = "";
  const wasRaw = Boolean(stdin.isRaw);
  try {
    stdin.setRawMode?.(true);
  } catch {
    return null;
  }
  stdin.resume();
  return await new Promise((resolvePromise) => {
    let done = false;
    const finish = (result) => {
      if (done) return;
      done = true;
      stdin.removeListener("data", onData);
      stdin.removeListener("end", onEnd);
      stdin.removeListener("close", onEnd);
      stdin.removeListener("error", onEnd);
      try {
        stdin.setRawMode?.(wasRaw);
      } catch {
        // The stream may have closed while the key was typed.
      }
      stdin.pause();
      process.stdout.write("\n");
      resolvePromise(result);
    };
    const onEnd = () => finish(null);
    let escapeState = "";
    const onData = (chunk) => {
      const text = chunk.toString("utf8");
      for (const char of text) {
        if (escapeState === "csi") {
          if (char >= "@" && char <= "~") escapeState = "";
          continue;
        }
        if (escapeState === "esc") {
          if (char === "[") {
            escapeState = "csi";
            continue;
          }
          escapeState = "";
          if (char < " ") continue;
        }
        if (char === "\u001b") {
          escapeState = "esc";
          continue;
        }
        if (char === "\r" || char === "\n") return finish(value);
        if (char === "\u0003") {
          finish("");
          process.exit(130);
        }
        if (char === "\u0004") return finish(null);
        if (char === "\u007f" || char === "\b") {
          value = value.slice(0, -1);
          continue;
        }
        if (char < " ") continue;
        value += char;
      }
    };
    stdin.on("data", onData);
    stdin.once("end", onEnd);
    stdin.once("close", onEnd);
    stdin.once("error", onEnd);
  });
}

// Reads lines from a TTY or a pipe. End, close, and error all resolve pending reads as null,
// so setup never waits forever on a detached stdin (the old 4/6 Configuration hang).
class Prompter {
  constructor() {
    this.input = process.stdin;
    this.buffer = "";
    this.lines = [];
    this.waiters = [];
    this.ended = false;
    this.listening = false;
    this.handleData = (chunk) => this.push(String(chunk));
    this.handleEnd = () => this.finish();
    this.input.on("error", this.handleEnd);
    this.attach();
  }

  attach() {
    if (this.listening) return;
    this.listening = true;
    this.input.on("data", this.handleData);
    this.input.once("end", this.handleEnd);
    this.input.once("close", this.handleEnd);
    this.input.resume();
  }

  detach() {
    if (!this.listening) return;
    this.listening = false;
    this.input.off("data", this.handleData);
    this.input.off("end", this.handleEnd);
    this.input.off("close", this.handleEnd);
  }

  push(chunk) {
    this.buffer += chunk;
    let index = this.buffer.indexOf("\n");
    while (index >= 0) {
      const line = this.buffer.slice(0, index).replace(/\r$/, "");
      this.buffer = this.buffer.slice(index + 1);
      this.deliver(line);
      index = this.buffer.indexOf("\n");
    }
  }

  deliver(line) {
    const waiter = this.waiters.shift();
    if (waiter) waiter(line);
    else this.lines.push(line);
  }

  finish() {
    if (this.ended) return;
    this.ended = true;
    if (this.buffer.trim()) {
      this.deliver(this.buffer);
      this.buffer = "";
    }
    while (this.waiters.length) this.waiters.shift()(null);
  }

  async readLine() {
    if (this.lines.length) return this.lines.shift();
    if (this.ended || this.input.readableEnded || this.input.destroyed) return null;
    this.attach();
    return await new Promise((resolveLine) => this.waiters.push(resolveLine));
  }

  async ask(label, fallback = "") {
    const hint = fallback ? dim(` [${fallback}]`) : "";
    process.stdout.write(`  ${label}${hint}: `);
    const answer = await this.readLine();
    if (answer === null) die("Input closed. Finish setup in an interactive terminal: sudo piko setup");
    const trimmed = answer.trim();
    return trimmed === "" ? fallback : trimmed;
  }

  async askYesNo(label, fallback = false) {
    const answer = (await this.ask(`${label} (${fallback ? "Y/n" : "y/N"})`, "")).toLowerCase();
    if (!answer) return fallback;
    return answer === "y" || answer === "yes";
  }

  async askSecret(label) {
    if (!this.input.isTTY) {
      warn("stdin is not a TTY; the value will be visible.");
      return await this.ask(label, "");
    }
    process.stdout.write(`  ${label}${dim(" (hidden)")}: `);
    await flushOutput();
    this.detach();
    const value = await readHiddenRaw(this.input);
    if (value === null) die("Input closed. Finish setup in an interactive terminal: sudo piko setup");
    return value.trim();
  }

  close() {
    this.detach();
    this.input.off("error", this.handleEnd);
    this.input.pause();
  }
}

function parseFlags(argv) {
  const valueFlags = new Set([
    "data-dir",
    "env-file",
    "install-dir",
    "port",
    "host",
    "tarball",
    "version",
    "repo",
    "lines",
    "n",
  ]);
  const flags = {};
  const rest = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--") {
      rest.push(...argv.slice(i + 1));
      break;
    }
    if (arg.startsWith("--")) {
      const [key, inline] = arg.slice(2).split("=");
      if (inline !== undefined) {
        flags[key] = inline;
      } else if (valueFlags.has(key)) {
        flags[key] = argv[i + 1] ?? "";
        i += 1;
      } else {
        flags[key] = true;
      }
      continue;
    }
    if (/^-[a-zA-Z]$/.test(arg)) {
      const key = arg.slice(1);
      if (valueFlags.has(key)) {
        flags[key] = argv[i + 1] ?? "";
        i += 1;
      } else {
        flags[key] = true;
      }
      continue;
    }
    rest.push(arg);
  }
  return { flags, rest };
}

function swapSymlink(link, targetPath) {
  const tmp = `${link}.next-${process.pid}`;
  rmSync(tmp, { force: true });
  symlinkSync(targetPath, tmp);
  renameSync(tmp, link);
}

function sha256File(file) {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}

function githubHeaders(token, extra = {}) {
  return {
    "User-Agent": `piko-cli/${VERSION}`,
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...extra,
  };
}

async function githubRelease(repo, tag, token) {
  const isLatest = !tag || tag === "latest";
  const attempts = isLatest ? [null] : [tag, tag.startsWith("v") ? tag.slice(1) : `v${tag}`];
  let lastError = "unknown error";
  for (const attempt of attempts) {
    const url = attempt
      ? `https://api.github.com/repos/${repo}/releases/tags/${encodeURIComponent(attempt)}`
      : `https://api.github.com/repos/${repo}/releases/latest`;
    const response = await fetch(url, {
      headers: githubHeaders(token, { Accept: "application/vnd.github+json" }),
      redirect: "follow",
    });
    if (response.ok) return await response.json();
    lastError = `HTTP ${response.status} ${response.statusText}`;
    if (response.status !== 404) break;
  }
  const hint = token ? "" : " (set GITHUB_TOKEN for a private repository)";
  throw new Error(`GitHub release lookup failed for ${repo}: ${lastError}${hint}`);
}

function pickReleaseAsset(release) {
  const candidates = [`piko-${release.tag_name}.tar.gz`, "piko.tar.gz"];
  for (const name of candidates) {
    const asset = release.assets?.find((item) => item.name === name);
    if (asset) return asset;
  }
  return release.assets?.find((item) => /^piko.*\.tar\.gz$/.test(item.name)) ?? null;
}

async function downloadAsset(asset, destination, token) {
  const headers = githubHeaders(token);
  let url = asset.browser_download_url;
  if (token) {
    url = asset.url;
    headers.Accept = "application/octet-stream";
  }
  const response = await fetch(url, { headers, redirect: "follow" });
  if (!response.ok) throw new Error(`Download failed: HTTP ${response.status} ${response.statusText}`);
  writeFileSync(destination, Buffer.from(await response.arrayBuffer()));
  return statSync(destination).size;
}

async function obtainTarball(source, destination, token) {
  if (/^https?:\/\//.test(source)) {
    const headers = githubHeaders(token);
    if (/^https:\/\/api\.github\.com\//.test(source) && token) headers.Accept = "application/octet-stream";
    const response = await fetch(source, { headers, redirect: "follow" });
    if (!response.ok) throw new Error(`Download failed: HTTP ${response.status} ${response.statusText}`);
    writeFileSync(destination, Buffer.from(await response.arrayBuffer()));
    return;
  }
  const local = resolve(source);
  if (!existsSync(local)) throw new Error(`Tarball not found: ${local}`);
  writeFileSync(destination, readFileSync(local));
}

function providerModelIds(payload) {
  const entries = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.data)
      ? payload.data
      : Array.isArray(payload?.models)
        ? payload.models
        : [];
  const ids = [];
  for (const entry of entries) {
    const id = typeof entry === "string" ? entry : entry && typeof entry === "object" ? entry.id : null;
    if (typeof id === "string" && id.trim() && !ids.includes(id.trim())) ids.push(id.trim());
  }
  return ids;
}

async function testProvider(baseUrl, apiKey) {
  const endpoint = `${baseUrl.replace(/\/+$/, "")}/models`;
  try {
    const response = await fetch(endpoint, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: timeoutSignal(8_000),
    });
    if (!response.ok) return { ok: false, models: [], detail: `HTTP ${response.status}` };
    const payload = await response.json().catch(() => null);
    const models = providerModelIds(payload);
    return { ok: true, models, detail: models.length ? `${models.length} models` : "reachable" };
  } catch (error) {
    return { ok: false, models: [], detail: error instanceof Error ? error.message : String(error) };
  }
}

async function configureModelProvider(prompter, existing, dataDir) {
  console.log("  1) OpenRouter (https://openrouter.ai/api/v1)");
  console.log("  2) Custom OpenAI-compatible endpoint");
  const choice = await prompter.ask("Choose 1 or 2", "1");
  let providerId = "openrouter";
  let providerName = "OpenRouter";
  let baseUrl = "https://openrouter.ai/api/v1";
  if (choice === "2") {
    const reuseCustom = existing.MODEL_PROVIDER_ID !== "openrouter";
    const defaultName = reuseCustom ? (existing.MODEL_PROVIDER_NAME?.trim() || "Custom") : "Custom";
    const defaultBase = reuseCustom ? (existing.MODEL_BASE_URL || "https://api.example.com/v1") : "https://api.example.com/v1";
    providerName = (await prompter.ask("Provider name", defaultName))
      .trim()
      .slice(0, 40) || "Custom";
    baseUrl = (await prompter.ask("Base URL", defaultBase)).trim().replace(/\/+$/, "");
    let validUrl = false;
    try {
      const parsed = new URL(baseUrl);
      validUrl = parsed.protocol === "http:" || parsed.protocol === "https:";
    } catch {
      validUrl = false;
    }
    if (!validUrl) {
      warn("Base URL must be a valid http(s) URL; skipping the model seed.");
      return null;
    }
    providerId = existing.MODEL_PROVIDER_ID?.startsWith("custom") ? existing.MODEL_PROVIDER_ID : "custom";
  }
  if (!baseUrl) {
    warn("No base URL; skipping the model seed.");
    return null;
  }
  const apiKey = await prompter.askSecret("API key");
  if (!apiKey) {
    warn("No API key; skipping the model seed.");
    return null;
  }
  const probe = await testProvider(baseUrl, apiKey);
  let modelId;
  if (probe.ok && probe.models.length > 0) {
    ok(`Provider reachable (${probe.models.length} models)`);
    for (const [index, id] of probe.models.slice(0, 12).entries()) {
      console.log(`  ${dim(`${index + 1})`)} ${id}`);
    }
    if (probe.models.length > 12) note(`... and ${probe.models.length - 12} more`);
    const answer = await prompter.ask("Default model (number or ID)", "1");
    const numeric = /^\d+$/.test(answer) ? Number.parseInt(answer, 10) : null;
    if (numeric !== null && numeric >= 1 && numeric <= probe.models.length) modelId = probe.models[numeric - 1];
    else if (probe.models.includes(answer)) modelId = answer;
    if (!modelId) {
      warn(`Unknown choice; using ${probe.models[0]}.`);
      modelId = probe.models[0];
    }
    if (existsSync(join(dataDir, "app.sqlite"))) {
      note("Existing database detected: .env seeds only when no provider exists yet. Use Settings → Models to update or refresh live providers.");
    } else {
      note(`All ${probe.models.length} models will be seeded when PiKo starts.`);
    }
  } else {
    const detail = probe.ok ? "no models returned" : probe.detail;
    warn(`Could not read ${baseUrl.replace(/\/+$/, "")}/models: ${detail}`);
    modelId = await prompter.ask("Model ID", existing.MODEL_ID || "");
    if (!modelId) {
      warn("Incomplete provider details; skipping the model seed.");
      return null;
    }
  }
  ok(`Default model ${modelId}`);
  return {
    MODEL_PROVIDER_ID: providerId,
    MODEL_PROVIDER_NAME: providerName,
    MODEL_BASE_URL: baseUrl,
    MODEL_API_KEY: apiKey,
    MODEL_ID: modelId,
    MODEL_NAME: undefined,
  };
}

async function cmdServe(flags) {
  const ctx = contextFromFlags(flags);
  const env = { ...process.env };
  if (!env.PIKO_ENV_FILE && existsSync(ctx.envFile)) env.PIKO_ENV_FILE = ctx.envFile;
  if (!env.DATA_DIR && ctx.dataDirExplicit) env.DATA_DIR = ctx.dataDir;
  if (flags.port !== undefined) env.PORT = String(ctx.port);
  if (flags.host !== undefined) env.HOST = ctx.host;
  const entry = join(PKG_ROOT, "src/server/index.ts");
  if (!existsSync(entry)) die(`Missing server entry: ${entry}`);
  console.log(`${bold("PiKo")} ${dim(`v${VERSION}`)} ${dim(`(data: ${env.DATA_DIR ?? "process default"})`)}`);
  const child = spawn(process.execPath, [entry], { stdio: "inherit", env });
  const code = await new Promise((resolveCode) => child.on("exit", (exitCode) => resolveCode(exitCode ?? 1)));
  process.exit(code);
}

async function cmdSetup(flags) {
  console.log(`\n${bold("PiKo VPS setup")} ${dim(`v${VERSION}`)}`);
  note("Private Tailnet access through Tailscale. PiKo binds directly to your VPS Tailscale IP.");

  heading("1/6 Prerequisites");
  if (!versionAtLeast(process.versions.node, MIN_NODE)) {
    die(`Node.js ${MIN_NODE} or newer is required (found ${process.versions.node}).`);
  }
  ok(`Node.js ${process.versions.node}`);

  if (!commandPath("bwrap")) die("bubblewrap is not installed. Run: sudo apt install bubblewrap");
  const sandbox = testSandbox();
  if (!sandbox.ok) {
    fail(`bubblewrap cannot run: ${sandbox.detail}`);
    if (appArmorRestriction()) printAppArmorGuidance();
    die("Fix bubblewrap before continuing. See docs/vps-setup.md.");
  }
  ok("bubblewrap runs a sandboxed shell");

  if (!commandPath("tailscale")) die("Tailscale is not installed. Run the installer, or: curl -fsSL https://tailscale.com/install.sh | sh");
  ok("Tailscale CLI found");
  if (commandPath("systemctl") === null || !existsSync("/run/systemd/system")) die("systemd is required for piko.service.");

  if (!isRoot()) die("piko setup needs root for systemd and /var/lib/piko. Run: sudo piko setup");

  heading("2/6 Data directory and service user");
  const ctx = contextFromFlags(flags);
  mkdirSync(ctx.dataDir, { recursive: true, mode: 0o700 });
  const userExists = capture("id", ["-u", "piko"]).status === 0;
  if (!userExists) {
    if (run("useradd", ["--system", "--home", ctx.dataDir, "--shell", "/usr/sbin/nologin", "piko"]) !== 0) {
      die("Could not create the piko system user.");
    }
    ok("Created system user piko");
  } else {
    ok("System user piko exists");
  }
  chownPiko(ctx.dataDir);
  ok(`${ctx.dataDir} owned by piko:piko`);

  heading("3/6 Tailscale");
  let status = tailscaleStatus();
  if (!status) die("Cannot read Tailscale status. Start it with: sudo systemctl enable --now tailscaled");
  if (status.BackendState !== "Running") {
    info("Tailscale is not connected. A login URL appears next; authenticate, then continue.");
    if (run("tailscale", ["up"]) !== 0) die("tailscale up failed.");
    status = tailscaleStatus();
  }
  if (!status || status.BackendState !== "Running") die("Tailscale is still not connected.");
  const tailscaleIp = tailscaleIpv4(status);
  if (!tailscaleIp) die("Tailscale reports no IPv4 address. Check `tailscale status` and ensure this node is connected.");
  ok(`Tailscale IPv4 ${tailscaleIp}`);

  if (serveTargetsPort(ctx.port)) {
    if (run("tailscale", ["serve", "--https=443", "off"]) === 0) {
      ok("Cleared legacy Tailscale Serve route on :443");
    } else {
      warn("Could not clear legacy Tailscale Serve route. Inspect: tailscale serve status");
    }
  }

  const targetHost = String(flags.host ?? tailscaleIp).trim() || tailscaleIp;
  const loopbackTarget = isLoopbackHost(targetHost);

  heading("4/6 Configuration");
  const prompter = new Prompter();
  try {
    info(`Env file: ${ctx.envFile}`);
    info(`Host bind: ${targetHost}:${ctx.port}`);
    const existing = existsSync(ctx.envFile) ? readEnvFile(ctx.envFile) : {};
    let password = "";
    if (!loopbackTarget) {
      while (!password) {
        const passwordLabel = existing.APP_PASSWORD
          ? "APP_PASSWORD (required for Tailscale IP access; blank keeps current)"
          : "APP_PASSWORD (required for Tailscale IP access)";
        const enteredPassword = await prompter.askSecret(passwordLabel);
        if (!enteredPassword) {
          if (existing.APP_PASSWORD) {
            password = existing.APP_PASSWORD;
            break;
          }
          warn("APP_PASSWORD is required when PiKo binds to your Tailscale IP.");
          continue;
        }
        if (enteredPassword.toLowerCase() === "none") {
          warn("Password login cannot be disabled when PiKo binds to a non-loopback address.");
          continue;
        }
        password = enteredPassword;
      }
      ok("Password login enabled");
    } else {
      const passwordLabel = existing.APP_PASSWORD
        ? 'APP_PASSWORD (blank keeps current, "none" disables)'
        : "APP_PASSWORD (optional; blank disables the login screen)";
      const enteredPassword = await prompter.askSecret(passwordLabel);
      password = enteredPassword;
      if (enteredPassword.toLowerCase() === "none") password = "";
      else if (!enteredPassword) password = existing.APP_PASSWORD ?? "";
      if (password) ok("Password login enabled");
      else {
        note("No password: access relies on local loopback only.");
      }
    }

    let encryptionSecret = existing.KEY_ENCRYPTION_SECRET ?? "";
    if (encryptionSecret) {
      ok("Keeping KEY_ENCRYPTION_SECRET");
    } else if (existsSync(join(ctx.dataDir, "secret.key"))) {
      ok(`Keeping existing ${join(ctx.dataDir, "secret.key")}`);
    } else {
      encryptionSecret = randomBytes(32).toString("hex");
      ok("Generated KEY_ENCRYPTION_SECRET");
    }

    const envRepo = (process.env.PIKO_REPO ?? "").trim();
    const repo = existing.PIKO_REPO ?? (envRepo || DEFAULT_REPO);

    heading("5/6 Model provider (optional)");
    let model = {};
    const clearedModel = {
      MODEL_PROVIDER_ID: undefined,
      MODEL_PROVIDER_NAME: undefined,
      MODEL_BASE_URL: undefined,
      MODEL_API_KEY: undefined,
      OPENROUTER_API_KEY: undefined,
      MODEL_ID: undefined,
      MODEL_NAME: undefined,
    };
    const hasModel = Boolean(existing.MODEL_BASE_URL && (existing.MODEL_API_KEY || existing.OPENROUTER_API_KEY));
    if (hasModel) {
      if (await prompter.askYesNo("Keep existing model provider?", true)) {
        note(`Keeping ${existing.MODEL_BASE_URL}. Change it later in Settings → Models.`);
      } else {
        model = (await configureModelProvider(prompter, existing, ctx.dataDir)) ?? clearedModel;
      }
    } else if (await prompter.askYesNo("Configure a model provider now? (you can also do this later in Settings → Models)", false)) {
      model = (await configureModelProvider(prompter, existing, ctx.dataDir)) ?? {};
    }

    const values = {
      ...existing,
      HOST: targetHost,
      PORT: String(ctx.port),
      APP_PASSWORD: password || undefined,
      KEY_ENCRYPTION_SECRET: encryptionSecret || undefined,
      PIKO_REPO: repo || undefined,
      ...model,
    };
    writeEnvFile(ctx.envFile, values);
    chownPiko(ctx.envFile);
    ok(`Wrote ${ctx.envFile} (0600)`);

    heading("6/6 systemd service");
    const nodePath = realpathSync(process.execPath);
    const currentLink = join(ctx.installRoot, "current");
    const serviceRoot = PKG_ROOT.startsWith(`${ctx.installRoot}${sep}releases${sep}`)
      ? currentLink
      : PKG_ROOT;
    writeFileSync(unitPath(), buildUnit({ nodePath, serviceRoot, dataDir: ctx.dataDir, envFile: ctx.envFile }));
    ok(`Wrote ${unitPath()}`);
    if (writeSudoersUpdateRule()) ok("Configured /etc/sudoers.d/piko-update for in-app updates");
    if (systemctl(["daemon-reload"]) !== 0) die("systemctl daemon-reload failed.");
    if (systemctl(["enable", SERVICE_NAME]) !== 0) die("systemctl enable piko.service failed.");
    // Restart, not start: a re-run must reload the new unit file and .env.
    if (systemctl(["restart", SERVICE_NAME]) !== 0) {
      const journal = capture("journalctl", ["-u", SERVICE_NAME, "-n", "40", "--no-pager"]);
      if (journal.stdout) console.error(journal.stdout);
      die("piko.service failed to start.");
    }
    ok("piko.service enabled and started");
    const health = await waitForHealth(ctx.port, HEALTH_TIMEOUT_MS / 1_000, targetHost);
    if (!health) {
      const journal = capture("journalctl", ["-u", SERVICE_NAME, "-n", "40", "--no-pager"]);
      if (journal.stdout) console.error(journal.stdout);
      die(`Health check failed on http://${healthHost(targetHost)}:${ctx.port}/api/health. See: journalctl -u piko -n 50`);
    }
    ok(`Health check passed on ${healthHost(targetHost)}:${ctx.port}`);

    const url = `http://${healthHost(targetHost)}:${ctx.port}`;
    console.log(`\n${bold("PiKo is running")}\n`);
    console.log(`  URL        ${cyan(url)}   ${dim("(Tailnet only)")}`);
    console.log(`  Bind       ${targetHost}:${ctx.port}`);
    console.log(`  Data       ${ctx.dataDir}`);
    console.log(`  Service    ${SERVICE_NAME}.service (user piko)`);
    console.log(`  Login      ${password ? "password required" : "local loopback only"}`);
    console.log(`\n${bold("Daily commands")}`);
    console.log("  piko status    service, health, and URL");
    console.log("  piko logs      follow the journal");
    console.log("  piko doctor    re-check prerequisites");
    console.log("  piko update    install the latest release");
    console.log("  piko setup     change configuration\n");
  } finally {
    prompter.close();
  }
}

function writeSudoersUpdateRule() {
  const dir = "/etc/sudoers.d";
  if (!existsSync(dir)) return false;
  const target = `${dir}/piko-update`;
  const tmp = `${target}.tmp-${process.pid}`;
  const content = [
    "# Managed by piko setup / update for one-click updates from the PiKo web UI.",
    `piko ALL=(root) NOPASSWD: ${CLI_PATH} update, ${CLI_PATH} update --apply`,
    "",
  ].join("\n");
  try {
    writeFileSync(tmp, content, { mode: 0o440 });
    chmodSync(tmp, 0o440);
    if (commandPath("visudo")) {
      const check = capture("visudo", ["-cf", tmp]);
      if (check.status !== 0) {
        rmSync(tmp, { force: true });
        warn(`Skipped sudoers rule: ${check.stderr || "visudo check failed"}`);
        return false;
      }
    }
    renameSync(tmp, target);
    chmodSync(target, 0o440);
    return true;
  } catch (error) {
    rmSync(tmp, { force: true });
    warn(`Could not write ${target}: ${error instanceof Error ? error.message : String(error)}`);
    return false;
  }
}

function removeSudoersUpdateRule() {
  rmSync("/etc/sudoers.d/piko-update", { force: true });
}

function buildUnit({ nodePath, serviceRoot, dataDir, envFile }) {
  return `[Unit]
Description=PiKo agent workspace
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=piko
Group=piko
WorkingDirectory=${serviceRoot}
Environment=NODE_ENV=production
Environment=DATA_DIR=${dataDir}
Environment=PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
EnvironmentFile=-${envFile}
ExecStart=${nodePath} ${join(serviceRoot, "src/server/index.ts")}
Restart=always
RestartSec=3
KillSignal=SIGTERM
TimeoutStopSec=20

[Install]
WantedBy=multi-user.target
`;
}

async function cmdService(action, flags) {
  if (flags["dry-run"]) {
    info(`systemctl ${action} ${SERVICE_NAME}`);
    return;
  }
  const code = systemctl([action, SERVICE_NAME]);
  if (code !== 0) die(`systemctl ${action} ${SERVICE_NAME} failed. Run: sudo piko ${action}`);
  ok(`piko.service ${action}`);
}

async function cmdStatus(flags) {
  const ctx = contextFromFlags(flags);
  heading("PiKo status");
  info(`Version     ${VERSION}`);
  info(`Install     ${ctx.installRoot}`);
  info(`Data        ${ctx.dataDir}`);

  const unit = unitPath();
  if (!existsSync(unit)) {
    note("Service     not installed (no systemd unit)");
  } else {
    const active = capture("systemctl", ["is-active", SERVICE_NAME]).stdout || "unknown";
    const enabled = capture("systemctl", ["is-enabled", SERVICE_NAME]).stdout || "unknown";
    info(`Service     ${active} (${enabled})`);
  }

  const checkHost = healthHost(ctx.host);
  const health = await readHealth(ctx.port, ctx.host);
  if (health) info(`Health      ok, authMode=${health.authMode}`);
  else warn(`Health      no response on http://${checkHost}:${ctx.port}/api/health`);

  const status = tailscaleStatus();
  const tailscaleIp = tailscaleIpv4(status);
  if (!commandPath("tailscale")) {
    note("Tailscale   not installed");
  } else if (status?.BackendState !== "Running") {
    warn(`Tailscale   ${status?.BackendState ?? "unavailable"}`);
  } else {
    info(`Tailscale   Running${tailscaleIp ? ` (${tailscaleIp})` : ""}`);
    if (!isLoopbackHost(ctx.host)) {
      const shownHost = ctx.host === "0.0.0.0" || ctx.host === "::" ? (tailscaleIp ?? "127.0.0.1") : ctx.host;
      info(`URL         http://${healthHost(shownHost)}:${ctx.port}`);
    } else {
      warn(`URL         bound to ${ctx.host}:${ctx.port}; run \`sudo piko setup\` to bind Tailscale IP`);
    }
  }
}

async function cmdLogs(flags) {
  const follow = !flags["no-follow"];
  const lines = String(flags.lines ?? flags.n ?? "100");
  const args = ["-u", SERVICE_NAME, "-n", lines];
  if (follow) args.push("-f");
  else args.push("--no-pager");
  const code = run("journalctl", args);
  process.exit(code);
}

async function cmdDoctor(flags) {
  const ctx = contextFromFlags(flags);
  heading("PiKo doctor");
  const results = [];

  const nodeVersion = process.versions.node;
  if (versionAtLeast(nodeVersion, MIN_NODE)) results.push({ state: "pass", text: `Node.js ${nodeVersion} (need >= ${MIN_NODE})` });
  else results.push({ state: "fail", text: `Node.js ${nodeVersion} is older than ${MIN_NODE}` });

  const bwrap = commandPath("bwrap");
  if (!bwrap) {
    results.push({ state: "fail", text: "bubblewrap is not installed (sudo apt install bubblewrap)" });
  } else {
    const sandbox = testSandbox();
    if (sandbox.ok) results.push({ state: "pass", text: `bubblewrap sandbox works (${bwrap})` });
    else {
      results.push({ state: "fail", text: `bubblewrap cannot run: ${sandbox.detail}` });
      if (appArmorRestriction()) {
        results.push({ state: "warn", text: "Ubuntu 24.04 AppArmor restriction is active; install /etc/apparmor.d/bwrap" });
      }
    }
  }

  if (!existsSync(ctx.dataDir)) {
    results.push({ state: "warn", text: `DATA_DIR does not exist: ${ctx.dataDir}` });
  } else if (!existsSync(ctx.envFile)) {
    results.push({ state: "warn", text: `env file missing: ${ctx.envFile} (run piko setup)` });
  } else {
    const mode = statSync(ctx.envFile).mode & 0o777;
    if (mode === 0o600) results.push({ state: "pass", text: `${ctx.envFile} exists (0600)` });
    else results.push({ state: "warn", text: `${ctx.envFile} mode is ${mode.toString(8)}; expected 600` });
  }

  const unit = unitPath();
  const unitInstalled = existsSync(unit);
  if (!unitInstalled) {
    results.push({ state: "skip", text: "piko.service is not installed (development machine)" });
  } else {
    const active = capture("systemctl", ["is-active", SERVICE_NAME]).stdout || "unknown";
    if (active === "active") results.push({ state: "pass", text: "piko.service is active" });
    else results.push({ state: "warn", text: `piko.service is ${active}` });
  }

  const checkHost = healthHost(ctx.host);
  const health = await readHealth(ctx.port, ctx.host);
  if (health) results.push({ state: "pass", text: `health ok on ${checkHost}:${ctx.port} (authMode=${health.authMode})` });
  else if (unitInstalled) results.push({ state: "fail", text: `no health response on ${checkHost}:${ctx.port}` });
  else results.push({ state: "warn", text: `no health response on ${checkHost}:${ctx.port} (service not installed)` });

  if (!commandPath("tailscale")) {
    results.push({ state: "skip", text: "Tailscale is not installed" });
  } else {
    const status = tailscaleStatus();
    if (status?.BackendState === "Running") {
      const tailscaleIp = tailscaleIpv4(status);
      if (tailscaleIp) {
        results.push({ state: "pass", text: `Tailscale connected (${tailscaleIp})` });
        if (ctx.host === tailscaleIp) {
          results.push({ state: "pass", text: `HOST binds Tailscale IP (${tailscaleIp}:${ctx.port})` });
        } else if (isLoopbackHost(ctx.host)) {
          results.push({ state: "warn", text: `HOST is ${ctx.host}; run \`sudo piko setup\` to bind Tailscale IP ${tailscaleIp}` });
        } else {
          results.push({ state: "pass", text: `HOST binds ${ctx.host}:${ctx.port} (Tailscale IP ${tailscaleIp})` });
        }
      } else {
        results.push({ state: "fail", text: "Tailscale is running but has no IPv4 address" });
      }
      if (serveTargetsPort(ctx.port)) {
        results.push({ state: "warn", text: `Legacy tailscale serve route targets port ${ctx.port}; run \`sudo piko setup\` to clear it` });
      }
    } else {
      results.push({ state: "warn", text: `Tailscale state: ${status?.BackendState ?? "unavailable"}` });
    }
  }

  let failures = 0;
  let warnings = 0;
  const symbols = { pass: green("✓"), warn: yellow("!"), fail: red("✗"), skip: dim("–") };
  for (const result of results) {
    console.log(`  ${symbols[result.state]} ${result.text}`);
    if (result.state === "fail") failures += 1;
    if (result.state === "warn") warnings += 1;
  }
  console.log("");
  if (failures) {
    console.log(`${red(`${failures} check(s) failed`)}${warnings ? `, ${warnings} warning(s)` : ""}. See docs/vps-setup.md.`);
    process.exit(1);
  }
  console.log(`${green("All critical checks passed")}${warnings ? `, ${warnings} warning(s)` : ""}.`);
}

async function cmdUpdate(flags) {
  if (!isRoot()) die("piko update needs root. Run: sudo piko update");
  const ctx = contextFromFlags(flags);
  if (flags.apply && !process.env.PIKO_DETACHED_UPDATE && existsSync("/run/systemd/system")) {
    const systemdRun = commandPath("systemd-run");
    if (systemdRun) {
      const unit = `piko-update-${Date.now()}`;
      const args = [
        "--quiet",
        "--collect",
        "--unit",
        unit,
        "-E",
        "PIKO_DETACHED_UPDATE=1",
        CLI_PATH,
        "update",
        "--apply",
        "--data-dir",
        ctx.dataDir,
        "--env-file",
        ctx.envFile,
        "--install-dir",
        ctx.installRoot,
        "--port",
        String(ctx.port),
      ];
      if (run(systemdRun, args) === 0) {
        ok(`Started background update unit ${unit}`);
        return;
      }
    }
  }
  const token = (process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN ?? ctx.installed.GITHUB_TOKEN ?? ctx.installed.GH_TOKEN ?? "").trim() || null;
  const repo = (flags.repo ?? process.env.PIKO_REPO ?? ctx.installed.PIKO_REPO ?? DEFAULT_REPO).trim();
  if (!flags.tarball && !repo) die("No repository configured. Pass --repo owner/repo or set PIKO_REPO.");

  if (!flags.apply && existsSync(unitPath())) writeSudoersUpdateRule();

  heading("PiKo update");
  const tmp = mkdtempSync(join(tmpdir(), "piko-update-"));
  const tarball = join(tmp, "piko.tar.gz");
  let label = flags.version && flags.version !== "latest" ? flags.version : null;
  try {
    if (flags.tarball) {
      await obtainTarball(flags.tarball, tarball, token);
      info(`Using tarball ${flags.tarball}`);
    } else {
      info(`Repository ${repo}${token ? " (token auth)" : ""}`);
      const release = await githubRelease(repo, flags.version, token);
      label = release.tag_name;
      const asset = pickReleaseAsset(release);
      if (!asset) throw new Error(`Release ${label} has no piko tarball asset.`);
      info(`Release ${label}: ${asset.name}`);
      const size = await downloadAsset(asset, tarball, token);
      info(`Downloaded ${(size / 1024 / 1024).toFixed(1)} MB`);
      const checksumAsset = release.assets?.find((item) => item.name === `${asset.name}.sha256`);
      if (checksumAsset) {
        const checksumFile = join(tmp, "checksum.sha256");
        await downloadAsset(checksumAsset, checksumFile, token);
        const expected = readFileSync(checksumFile, "utf8").trim().split(/\s+/)[0].toLowerCase();
        const actual = sha256File(tarball);
        if (expected !== actual) throw new Error(`Checksum mismatch for ${asset.name}`);
        ok("Checksum verified");
      } else {
        warn(`No ${asset.name}.sha256 asset; skipping checksum.`);
      }
    }

    const releasesDir = join(ctx.installRoot, "releases");
    mkdirSync(releasesDir, { recursive: true });
    const staging = join(releasesDir, `.staging-${process.pid}-${Date.now()}`);
    rmSync(staging, { recursive: true, force: true });
    mkdirSync(staging, { recursive: true });
    if (run("tar", ["-xzf", tarball, "-C", staging]) !== 0) throw new Error("Could not extract the release tarball.");
    const pkg = JSON.parse(readFileSync(join(staging, "package.json"), "utf8"));
    const installedVersion = String(pkg.version ?? "");
    if (!installedVersion) throw new Error("Release package.json has no version.");
    const dirName = String(label ?? `v${installedVersion}`).replace(/[^A-Za-z0-9._-]/g, "_");
    let target = join(releasesDir, dirName);
    // Never delete a live release; a same-tag re-deploy gets its own directory.
    if (existsSync(target)) target = join(releasesDir, `${dirName}-${Date.now()}`);
    renameSync(staging, target);
    chmodSync(target, 0o755);
    run("chmod", ["-R", "a+rX", target]);
    if (existsSync(join(target, "bin/piko.mjs"))) chmodSync(join(target, "bin/piko.mjs"), 0o755);
    ok(`Extracted ${installedVersion} to ${target}`);

    const current = join(ctx.installRoot, "current");
    const previous = existsSync(current) ? readlinkSync(current) : null;
    swapSymlink(current, target);
    ok(`current -> ${target}`);

    const useNoBlock = Boolean(flags.apply && !process.env.PIKO_DETACHED_UPDATE);
    const restartOk = systemctl(useNoBlock ? ["--no-block", "restart", SERVICE_NAME] : ["restart", SERVICE_NAME]) === 0;
    const health = useNoBlock ? (restartOk ? { ok: true } : null) : (restartOk ? await waitForHealth(ctx.port, 20, ctx.host) : null);
    if (!health) {
      fail(restartOk ? "Health check failed after the update." : "piko.service did not restart.");
      if (previous) {
        info("Rolling back...");
        swapSymlink(current, previous);
        systemctl(["restart", SERVICE_NAME]);
        const restored = await waitForHealth(ctx.port, 15, ctx.host);
        if (restored) ok(`Rolled back to ${previous}`);
        else fail("Rollback also failed; inspect: journalctl -u piko -n 100");
      }
      die("Update failed.");
    }
    ok(`piko.service healthy on http://${healthHost(ctx.host)}:${ctx.port}`);
    info(`DATA_DIR untouched: ${ctx.dataDir}`);
    if (isLoopbackHost(ctx.host)) {
      const tailscaleIp = tailscaleIpv4();
      if (tailscaleIp) {
        note(`HOST is still ${ctx.host}. Run \`sudo piko setup\` to switch to direct Tailscale IP (http://${tailscaleIp}:${ctx.port}).`);
      }
    }
    console.log(`\n${bold(`PiKo updated to ${installedVersion}`)}\n`);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

async function cmdUninstall(flags) {
  if (!isRoot()) die("piko uninstall needs root. Run: sudo piko uninstall");
  const ctx = contextFromFlags(flags);
  const managed = existsSync(join(ctx.installRoot, "current")) || existsSync(join(ctx.installRoot, "releases"));
  if (!managed && !flags.force) {
    die(`Refusing to remove ${ctx.installRoot}: it is not a managed install (no releases/ or current). Use --force to override.`);
  }
  heading("PiKo uninstall");
  info(`Install     ${ctx.installRoot}`);
  info(`Data        ${ctx.dataDir}${flags.purge ? red(" (will be deleted)") : dim(" (kept)")}`);
  if (!flags.yes) {
    const prompter = new Prompter();
    try {
      const answer = (await prompter.ask("Remove the piko service and install files? (y/N)", "")).toLowerCase();
      if (answer !== "y" && answer !== "yes") {
        info("Cancelled.");
        return;
      }
    } finally {
      prompter.close();
    }
  }

  if (existsSync(unitPath())) {
    systemctl(["stop", SERVICE_NAME]);
    systemctl(["disable", SERVICE_NAME]);
    rmSync(unitPath(), { force: true });
    systemctl(["daemon-reload"]);
    ok("Removed piko.service");
  } else {
    note("No systemd unit found.");
  }

  if (commandPath("tailscale") && serveTargetsPort(ctx.port)) {
    if (run("tailscale", ["serve", "--https=443", "off"]) === 0) ok("Cleared the Tailscale Serve route on :443");
    else warn("Could not clear the Tailscale Serve route. Inspect: tailscale serve status");
  }

  removeSudoersUpdateRule();
  rmSync(ctx.installRoot, { recursive: true, force: true });
  ok(`Removed ${ctx.installRoot}`);
  if (existsSync(CLI_PATH)) {
    rmSync(CLI_PATH, { force: true });
    ok(`Removed ${CLI_PATH}`);
  }

  if (flags.purge) {
    rmSync(ctx.dataDir, { recursive: true, force: true });
    ok(`Removed ${ctx.dataDir}`);
  } else {
    note(`Kept ${ctx.dataDir}. Delete it with: sudo piko uninstall --purge`);
  }
}

async function main() {
  const argv = process.argv.slice(2);
  const command = argv[0];
  if (!command || command === "--help" || command === "-h" || command === "help") {
    console.log(HELP);
    return;
  }
  if (command === "--version" || command === "-v" || command === "version") {
    console.log(VERSION);
    return;
  }

  const { flags } = parseFlags(argv.slice(1));
  switch (command) {
    case "serve":
      await cmdServe(flags);
      return;
    case "setup":
      await cmdSetup(flags);
      return;
    case "start":
    case "stop":
    case "restart":
      await cmdService(command, flags);
      return;
    case "status":
      await cmdStatus(flags);
      return;
    case "logs":
      await cmdLogs(flags);
      return;
    case "doctor":
      await cmdDoctor(flags);
      return;
    case "update":
      await cmdUpdate(flags);
      return;
    case "uninstall":
      await cmdUninstall(flags);
      return;
    default:
      console.error(`${red("Unknown command:")} ${command}\n`);
      console.log(HELP);
      process.exit(1);
  }
}

await main();
