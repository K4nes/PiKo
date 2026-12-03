import type { ReasoningLevel } from "../shared/types.ts";
import { modelCapabilities } from "../shared/model-capabilities.ts";

export type ModelSummary = {
  id: string;
  name: string;
  contextWindow: number | null;
  reasoning: boolean;
  efforts: ReasoningLevel[];
};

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

function isCatalogModel(value: unknown): value is CatalogModel {
  if (!value || typeof value !== "object" || !("id" in value)) return false;
  return typeof value.id === "string";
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

export async function listModels(baseUrl: string, apiKey: string): Promise<ModelSummary[]> {
  const response = await fetch(`${baseUrl.replace(/\/+$/, "")}/models`, {
    headers: { authorization: `Bearer ${apiKey}` },
  });
  if (!response.ok) throw new Error(`Model catalog failed (${response.status})`);
  const body = (await response.json()) as { data?: unknown[] };
  return (body.data ?? [])
    .filter(isCatalogModel)
    .map((model) => ({
      id: model.id,
      name: model.name ?? model.id,
      contextWindow: contextWindow(model),
      ...modelCapabilities(model.id, model),
    }));
}

export async function testProvider(id: string, baseUrl: string, apiKey: string): Promise<void> {
  const url = id === "openrouter"
    ? "https://openrouter.ai/api/v1/key"
    : `${baseUrl.replace(/\/+$/, "")}/models`;
  const response = await fetch(url, { headers: { authorization: `Bearer ${apiKey}` } });
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 300);
    throw new Error(`Connection failed (${response.status})${detail ? `: ${detail}` : ""}`);
  }
}
