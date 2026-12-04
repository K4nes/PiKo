import type { AppState, ModelInfo, Provider, ReasoningLevel } from "../shared/types";

export class Unauthorized extends Error {}

export async function getState(agentId?: string): Promise<AppState> {
  const query = agentId ? `?agent=${encodeURIComponent(agentId)}` : "";
  const response = await fetch(`/api/state${query}`, { credentials: "same-origin" });
  if (response.status === 401) throw new Unauthorized("unauthorized");
  if (!response.ok) throw new Error(`State request failed: ${response.status}`);
  return response.json() as Promise<AppState>;
}

export async function signOut(): Promise<void> {
  const response = await fetch("/api/logout", { method: "POST" });
  const body = response.ok ? ((await response.json()) as { redirect?: string }) : {};
  window.location.assign(body.redirect ?? "/login");
}

export async function sendMessage(agentId: string, text: string): Promise<{ taskId: string }> {
  const response = await fetch("/api/messages", {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ agentId, text }),
  });
  if (response.status === 401) throw new Unauthorized("unauthorized");
  if (!response.ok) throw new Error(`Message failed: ${response.status}`);
  return response.json() as Promise<{ taskId: string }>;
}

async function jsonRequest<T>(url: string, init: RequestInit): Promise<T> {
  const response = await fetch(url, { credentials: "same-origin", ...init });
  if (response.status === 401) throw new Unauthorized("unauthorized");
  const body = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(body.error ?? `Request failed: ${response.status}`);
  return body;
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

export function applyAppearance(appearance: { mode: string; family: string }): void {
  document.documentElement.dataset.mode = appearance.mode;
  document.documentElement.dataset.family = appearance.family;
  const dark =
    appearance.mode === "dark" ||
    (appearance.mode === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
}
