import type {
  AppearanceSettings,
  AppState,
  Health,
  MessageSubmitMode,
  ModelInfo,
  Provider,
  ReasoningLevel,
  SettingsState,
  UpdateStatus,
} from "../shared/types";

export class Unauthorized extends Error {}

export class NetworkError extends Error {
  constructor(message = "Connection interrupted. Reconnecting…") {
    super(message);
    this.name = "NetworkError";
  }
}

export function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

function isNetworkFailure(error: unknown): boolean {
  if (error instanceof NetworkError) return true;
  if (!(error instanceof TypeError)) return false;
  return /failed to fetch|load failed|networkerror|network request failed/i.test(error.message);
}

export function readableErrorMessage(error: unknown, fallback: string): string {
  if (isNetworkFailure(error)) return "Connection interrupted. Check your network and try again.";
  return error instanceof Error ? error.message : fallback;
}

async function fetchWithRetry(input: string, init: RequestInit, retries = 1): Promise<Response> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await fetch(input, { credentials: "same-origin", ...init });
    } catch (caught) {
      if (isAbortError(caught)) throw caught;
      if (attempt < retries && isNetworkFailure(caught) && !init.signal?.aborted) {
        await new Promise((resolve) => setTimeout(resolve, 350));
        continue;
      }
      if (isNetworkFailure(caught)) throw new NetworkError();
      throw caught;
    }
  }
}

export async function getState(agentId?: string, options?: { signal?: AbortSignal }): Promise<AppState> {
  const query = agentId ? `?agent=${encodeURIComponent(agentId)}` : "";
  const response = await fetchWithRetry(`/api/state${query}`, { signal: options?.signal }, 1);
  if (response.status === 401) throw new Unauthorized("unauthorized");
  if (!response.ok) throw new Error(`State request failed: ${response.status}`);
  return response.json() as Promise<AppState>;
}

export async function getSettingsState(options?: { signal?: AbortSignal }): Promise<SettingsState> {
  const response = await fetchWithRetry("/api/settings/state", { signal: options?.signal }, 1);
  if (response.status === 401) throw new Unauthorized("unauthorized");
  if (!response.ok) throw new Error(`Settings request failed: ${response.status}`);
  return response.json() as Promise<SettingsState>;
}

export async function getHealth(): Promise<Health> {
  const response = await fetchWithRetry("/api/health", {}, 0);
  if (!response.ok) throw new Error(`Health check failed: ${response.status}`);
  return response.json() as Promise<Health>;
}

export async function signOut(): Promise<void> {
  const response = await fetch("/api/logout", { method: "POST" });
  const body = response.ok ? ((await response.json()) as { redirect?: string }) : {};
  window.location.assign(body.redirect ?? "/login");
}

export async function sendMessage(
  agentId: string,
  text: string,
  mode: MessageSubmitMode = "queue",
): Promise<{ taskId: string }> {
  const response = await fetchWithRetry(
    "/api/messages",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ agentId, text, mode }),
    },
    1,
  );
  if (response.status === 401) throw new Unauthorized("unauthorized");
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? `Message failed: ${response.status}`);
  }
  return response.json() as Promise<{ taskId: string }>;
}

async function jsonRequest<T>(url: string, init: RequestInit): Promise<T> {
  const method = (init.method ?? "GET").toUpperCase();
  const response = await fetchWithRetry(url, init, method === "GET" ? 1 : 0);
  if (response.status === 401) throw new Unauthorized("unauthorized");
  const body = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(body.error ?? `Request failed: ${response.status}`);
  return body;
}

export function getUpdateStatus(force = false): Promise<UpdateStatus> {
  return jsonRequest(`/api/update${force ? "?force=1" : ""}`, { method: "GET" });
}

export function triggerUpdate(): Promise<{ ok: boolean; updating: boolean; targetVersion: string | null }> {
  return jsonRequest("/api/update", { method: "POST" });
}

export type ProviderResult = { provider: Provider; models: ModelInfo[] };

export function testNewProvider(
  body: { baseUrl: string; key: string },
): Promise<{ ok: boolean; count?: number; error?: string }> {
  return jsonRequest("/api/providers/test", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function testProvider(
  id: string,
  body: { baseUrl?: string; key?: string },
): Promise<{ ok: boolean; count?: number; error?: string }> {
  return jsonRequest(`/api/providers/${encodeURIComponent(id)}/test`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function saveProvider(
  id: string,
  body: { name?: string; baseUrl?: string; key?: string },
): Promise<ProviderResult> {
  return jsonRequest(`/api/providers/${encodeURIComponent(id)}`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function createProvider(body: { name: string; baseUrl: string; key: string }): Promise<ProviderResult> {
  return jsonRequest("/api/providers", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function refreshProvider(id: string): Promise<ProviderResult> {
  return jsonRequest(`/api/providers/${encodeURIComponent(id)}/refresh`, { method: "POST" });
}

export function deleteProvider(id: string): Promise<{ ok: boolean }> {
  return jsonRequest(`/api/providers/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export function saveDefaultModel(providerId: string, modelId: string): Promise<{ ok: boolean }> {
  return jsonRequest("/api/models/default", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ providerId, modelId }),
  });
}

export function createAgent(body: {
  name: string;
  purpose?: string;
  instructions?: string;
  avatar?: string;
  faceShape?: string;
  faceColor?: string;
  eyeColor?: string;
  skin?: string | null;
  reasoning?: ReasoningLevel;
  modelProvider?: string | null;
  modelId?: string | null;
}): Promise<{ agent: unknown }> {
  return jsonRequest("/api/agents", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function deleteAgent(id: string): Promise<{ ok: boolean }> {
  return jsonRequest(`/api/agents/${id}`, { method: "DELETE" });
}

export function updateAgent(
  id: string,
  body: {
    name?: string;
    purpose?: string;
    instructions?: string;
    avatar?: string;
    faceShape?: string;
    faceColor?: string;
    eyeColor?: string;
    skin?: string | null;
    reasoning?: ReasoningLevel;
    modelProvider?: string | null;
    modelId?: string | null;
  },
): Promise<{ agent: unknown }> {
  return jsonRequest(`/api/agents/${id}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function updateMemory(
  id: string,
  body: { text?: string; category?: string; confidence?: number },
): Promise<{ fact: unknown }> {
  return jsonRequest(`/api/memory/${id}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function deleteMemory(id: string): Promise<{ ok: boolean }> {
  return jsonRequest(`/api/memory/${id}`, { method: "DELETE" });
}

export function stopChain(rootTaskId: string): Promise<{ ok: boolean }> {
  return jsonRequest(`/api/chains/${rootTaskId}/stop`, { method: "POST" });
}

export function updateGeneralSettings(body: {
  name?: string;
  timezone?: string;
  startPage?: "lead" | "last" | "settings";
  reduceMotion?: boolean;
}): Promise<{ general: unknown }> {
  return jsonRequest("/api/settings/general", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function updateAppearance(body: {
  mode?: "light" | "dark" | "system";
  family?: string;
}): Promise<{ appearance: unknown }> {
  return jsonRequest("/api/settings/appearance", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

const APPEARANCE_STORAGE = "piko.appearance";

export function applyAppearance(appearance: AppearanceSettings): void {
  document.documentElement.dataset.mode = appearance.mode;
  document.documentElement.dataset.family = appearance.family;
  const dark =
    appearance.mode === "dark" ||
    (appearance.mode === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
  try {
    window.localStorage.setItem(APPEARANCE_STORAGE, JSON.stringify(appearance));
  } catch {
    // Blocked storage should not break theme changes.
  }
}

export function applyStoredAppearance(): void {
  try {
    const raw = window.localStorage.getItem(APPEARANCE_STORAGE);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Partial<AppearanceSettings>;
    if (parsed.mode !== "light" && parsed.mode !== "dark" && parsed.mode !== "system") return;
    if (typeof parsed.family !== "string" || !parsed.family) return;
    applyAppearance({ mode: parsed.mode, family: parsed.family });
  } catch {
    // No usable stored appearance.
  }
}
