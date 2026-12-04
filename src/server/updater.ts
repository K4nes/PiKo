import { execFile, spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import type { UpdateStatus } from "../shared/types.ts";

const execFileAsync = promisify(execFile);

const DEFAULT_REPO = "K4nes/PiKo";
const CLI_PATH = "/usr/local/bin/piko";
const CHECK_CACHE_MS = 15 * 60_000;
const GITHUB_TIMEOUT_MS = 10_000;

function readPackageVersion(): string {
  try {
    const pkgPath = fileURLToPath(new URL("../../package.json", import.meta.url));
    const parsed = JSON.parse(readFileSync(pkgPath, "utf8")) as { version?: unknown };
    return typeof parsed.version === "string" && parsed.version.trim() ? parsed.version.trim() : "0.0.0";
  } catch {
    return "0.0.0";
  }
}

export const CURRENT_VERSION = readPackageVersion();

function normalizeTag(value: string): string {
  return value.trim().replace(/^v/i, "");
}

function parseSemver(value: string): [number, number, number, string] | null {
  const clean = normalizeTag(value);
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/.exec(clean);
  if (!match) return null;
  return [
    Number.parseInt(match[1]!, 10),
    Number.parseInt(match[2]!, 10),
    Number.parseInt(match[3]!, 10),
    match[4] ?? "",
  ];
}

export function isNewerVersion(latest: string, current: string): boolean {
  const a = parseSemver(latest);
  const b = parseSemver(current);
  if (!a || !b) return normalizeTag(latest) !== normalizeTag(current);
  for (let i = 0; i < 3; i += 1) {
    if (a[i]! > b[i]!) return true;
    if (a[i]! < b[i]!) return false;
  }
  if (!a[3] && b[3]) return true;
  if (a[3] && !b[3]) return false;
  return a[3] > b[3];
}

async function detectCanSelfUpdate(): Promise<boolean> {
  if (!existsSync(CLI_PATH) || !existsSync("/run/systemd/system")) return false;
  try {
    await execFileAsync("sudo", ["-n", "-l", CLI_PATH, "update", "--apply"], { timeout: 3_000 });
    return true;
  } catch {
    try {
      await execFileAsync("sudo", ["-n", "-l", CLI_PATH, "update"], { timeout: 3_000 });
      return true;
    } catch {
      return false;
    }
  }
}

let cachedCheck: { status: UpdateStatus; at: number } | null = null;
let updatingState = false;
let updateError: string | null = null;

export async function getUpdateStatus(force = false): Promise<UpdateStatus> {
  const now = Date.now();
  if (!force && cachedCheck && now - cachedCheck.at < CHECK_CACHE_MS) {
    return {
      ...cachedCheck.status,
      updating: updatingState,
      error: updateError ?? cachedCheck.status.error,
    };
  }

  const repo = (process.env.PIKO_REPO ?? DEFAULT_REPO).trim() || DEFAULT_REPO;
  const token = (process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN ?? "").trim();
  const canSelfUpdate = await detectCanSelfUpdate();

  let latestVersion: string | null = null;
  let releaseUrl: string | null = null;
  let error: string | null = null;

  try {
    const response = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": `piko/${CURRENT_VERSION}`,
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      redirect: "follow",
      signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS),
    });
    if (!response.ok) {
      error = response.status === 404 && !token
        ? "Release check unavailable (private repository without GITHUB_TOKEN)."
        : `Release check failed (HTTP ${response.status}).`;
    } else {
      const payload = (await response.json()) as { tag_name?: unknown; html_url?: unknown };
      const tag = typeof payload.tag_name === "string" ? payload.tag_name.trim() : "";
      if (tag) {
        latestVersion = normalizeTag(tag);
        releaseUrl = typeof payload.html_url === "string" ? payload.html_url : `https://github.com/${repo}/releases/tag/${tag}`;
      }
    }
  } catch (caught) {
    error = caught instanceof Error ? caught.message : "Could not check for updates.";
  }

  const status: UpdateStatus = {
    currentVersion: CURRENT_VERSION,
    latestVersion,
    updateAvailable: latestVersion ? isNewerVersion(latestVersion, CURRENT_VERSION) : false,
    releaseUrl,
    checkedAt: now,
    canSelfUpdate,
    updating: updatingState,
    error: updateError ?? error,
  };
  cachedCheck = { status, at: now };
  return status;
}

export async function triggerSelfUpdate(): Promise<{ ok: true; updating: true; targetVersion: string | null }> {
  const status = await getUpdateStatus(false);
  if (!status.canSelfUpdate) {
    throw new Error("In-app update requires sudoers permission. Run once on the VPS: sudo piko setup (or sudo piko update).");
  }
  if (updatingState) {
    return { ok: true, updating: true, targetVersion: status.latestVersion };
  }

  updatingState = true;
  updateError = null;
  const child = spawn("sudo", ["-n", CLI_PATH, "update", "--apply"], {
    detached: true,
    stdio: ["ignore", "ignore", "pipe"],
  });

  let stderr = "";
  child.stderr?.on("data", (chunk: Buffer) => {
    if (stderr.length < 1_000) stderr += chunk.toString("utf8");
  });

  child.once("error", (err) => {
    updatingState = false;
    updateError = err.message;
  });

  child.once("exit", (code) => {
    if (code !== 0 && code !== null) {
      updatingState = false;
      updateError = stderr.trim() || `Update exited with code ${code}.`;
    }
  });

  child.unref();
  return { ok: true, updating: true, targetVersion: status.latestVersion };
}
