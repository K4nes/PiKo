import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { hkdfSync, randomBytes } from "node:crypto";

export type Config = {
  dataDir: string;
  host: string;
  port: number;
  appPassword: string | null;
  authSecret: string;
  encryptionSecret: string;
  model: {
    providerId: string | null;
    providerName: string | null;
    baseUrl: string | null;
    apiKey: string | null;
    id: string | null;
    name: string | null;
  };
};

function env(name: string): string | null {
  const value = process.env[name]?.trim();
  return value ? value : null;
}

// Loads env files in order. process.loadEnvFile never overrides values already set.
function loadEnvFiles(): void {
  const load = (file: string): void => {
    if (!existsSync(file)) return;
    try {
      process.loadEnvFile(file);
    } catch {
      // Unreadable env file: keep values from the process environment.
    }
  };
  const explicit = env("PIKO_ENV_FILE");
  if (explicit) load(resolve(explicit));
  const configuredDataDir = env("DATA_DIR");
  if (configuredDataDir) load(resolve(configuredDataDir, ".env"));
  load(resolve(".env"));
}

function dataDir(): string {
  const dir = resolve(env("DATA_DIR") ?? "./data");
  mkdirSync(dir, { recursive: true });
  return dir;
}

function authSecret(dir: string): string {
  const configured = env("KEY_ENCRYPTION_SECRET");
  if (configured) return configured;
  const file = resolve(dir, "secret.key");
  if (existsSync(file)) return readFileSync(file, "utf8").trim();
  const generated = randomBytes(32).toString("hex");
  writeFileSync(file, generated, { mode: 0o600 });
  return generated;
}

// Keep this salt stable: changing it makes stored provider keys unreadable.
function derive(secret: string, purpose: string): string {
  return Buffer.from(hkdfSync("sha256", secret, "pi-companion", purpose, 32)).toString("hex");
}

function loopback(host: string): boolean {
  return host === "127.0.0.1" || host === "::1" || host === "localhost";
}

export function loadConfig(): Config {
  loadEnvFiles();
  const dir = dataDir();
  const host = env("HOST") ?? "127.0.0.1";
  const password = env("APP_PASSWORD");
  const allowInsecureDev = env("ALLOW_INSECURE_DEV") === "1";
  const secret = authSecret(dir);
  if (!password && !loopback(host) && !allowInsecureDev) {
    throw new Error("APP_PASSWORD is required when HOST is not loopback. Set ALLOW_INSECURE_DEV=1 only for an isolated test host.");
  }
  return {
    dataDir: dir,
    host,
    port: Number(env("PORT") ?? "8787"),
    appPassword: password,
    authSecret: derive(secret, "session-signing"),
    encryptionSecret: derive(secret, "provider-encryption"),
    model: {
      providerId: env("MODEL_PROVIDER_ID"),
      providerName: env("MODEL_PROVIDER_NAME"),
      baseUrl: env("MODEL_BASE_URL"),
      apiKey: env("MODEL_API_KEY") ?? env("OPENROUTER_API_KEY"),
      id: env("MODEL_ID"),
      name: env("MODEL_NAME"),
    },
  };
}
