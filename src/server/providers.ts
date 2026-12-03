import type { ReasoningLevel } from "../shared/types.ts";
import { modelCapabilities } from "../shared/model-capabilities.ts";

export type ModelSummary = {
  id: string;
  name: string;
  contextWindow: number | null;
  reasoning: boolean;
  efforts: ReasoningLevel[];
};

export async function listModels(baseUrl: string, apiKey: string): Promise<ModelSummary[]> {
  const response = await fetch(`${baseUrl.replace(/\/+$/, "")}/models`, {
    headers: { authorization: `Bearer ${apiKey}` },
  });
  if (!response.ok) throw new Error(`Model catalog failed (${response.status})`);
  const body = (await response.json()) as { data?: unknown[] };
  return (body.data ?? [])
    .filter((model): model is { id: string; name?: string; context_length?: number; context_window?: number } =>
      Boolean(model && typeof model === "object" && typeof (model as { id?: unknown }).id === "string"),
    )
    .map((model) => ({
      id: model.id,
      name: model.name ?? model.id,
      contextWindow: model.context_length ?? model.context_window ?? null,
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
