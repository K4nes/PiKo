import type { BuiltinProviderId, ReasoningLevel } from "../shared/types.ts";
import { modelCapabilities } from "../shared/model-capabilities.ts";

export type ModelSummary = {
  id: string;
  name: string;
  contextWindow: number | null;
  reasoning: boolean;
  efforts: ReasoningLevel[];
};

export type BuiltinProvider = {
  id: BuiltinProviderId;
  name: string;
  baseUrl: string;
};

// Built-in providers are fixed. Custom providers live in SQLite with ids like custom-<slug>-<hex>.
export const BUILTIN_PROVIDERS: readonly BuiltinProvider[] = [
  { id: "openrouter", name: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1" },
];

const builtinById = new Map<string, BuiltinProvider>(BUILTIN_PROVIDERS.map((provider) => [provider.id, provider]));

export function isBuiltinProvider(id: string): id is BuiltinProviderId {
  return builtinById.has(id);
}

export function getBuiltinProvider(id: string): BuiltinProvider | null {
  return builtinById.get(id) ?? null;
}

type CatalogModel = {
  id: string;
  name?: string;
  context_length?: number;
  context_window?: number;
  max_context_length?: number;
  max_input_tokens?: number;
  top_provider?: {
    context_length?: number;
    context_window?: number;
  };
};

const PROVIDER_TIMEOUT_MS = 12_000;

function isCatalogModel(value: unknown): value is CatalogModel {
  if (!value || typeof value !== "object" || !("id" in value)) return false;
  return typeof value.id === "string" && value.id.trim().length > 0;
}

function toCatalogModel(value: unknown): CatalogModel | null {
  if (typeof value === "string" && value.trim()) return { id: value.trim() };
  if (!isCatalogModel(value)) return null;
  return { ...value, id: value.id.trim() };
}

function positive(value: unknown): number | null {
  const number = typeof value === "number" ? value : typeof value === "string" ? Number(value) : Number.NaN;
  return Number.isFinite(number) && number > 0 ? number : null;
}

function contextWindow(model: CatalogModel): number | null {
  return positive(model.top_provider?.context_length)
    ?? positive(model.top_provider?.context_window)
    ?? positive(model.context_length)
    ?? positive(model.context_window)
    ?? positive(model.max_context_length)
    ?? positive(model.max_input_tokens);
}

// Accepts { data: [...] }, { models: [...] }, and top-level array payloads.
function catalogFromPayload(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== "object") return [];
  const body = value as { data?: unknown; models?: unknown };
  if (Array.isArray(body.data)) return body.data;
  if (Array.isArray(body.models)) return body.models;
  return [];
}

function normalizeModels(payload: unknown): ModelSummary[] {
  const seen = new Set<string>();
  const models: ModelSummary[] = [];
  for (const raw of catalogFromPayload(payload)) {
    const model = toCatalogModel(raw);
    if (!model || seen.has(model.id)) continue;
    seen.add(model.id);
    models.push({
      id: model.id,
      name: model.name?.trim() || model.id,
      contextWindow: contextWindow(model),
      ...modelCapabilities(model.id, model),
    });
  }
  return models;
}

export async function listModels(baseUrl: string, apiKey: string): Promise<ModelSummary[]> {
  const response = await fetch(`${baseUrl.replace(/\/+$/, "")}/models`, {
    headers: { authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`Model catalog failed (${response.status})`);
  const payload = await response.json().catch(() => null);
  return normalizeModels(payload);
}

export async function testProvider(id: string, baseUrl: string, apiKey: string): Promise<{ count: number | null }> {
  const url = id === "openrouter"
    ? "https://openrouter.ai/api/v1/key"
    : `${baseUrl.replace(/\/+$/, "")}/models`;
  const response = await fetch(url, {
    headers: { authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
  });
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 300);
    throw new Error(`Connection failed (${response.status})${detail ? `: ${detail}` : ""}`);
  }
  const payload = await response.json().catch(() => null);
  if (id === "openrouter") return { count: null };
  if (payload === null) throw new Error("Connection failed: endpoint did not return JSON.");
  const count = normalizeModels(payload).length;
  if (count === 0) throw new Error("The endpoint returned no models.");
  return { count };
}
