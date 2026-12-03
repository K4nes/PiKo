import { createModels, createProvider, type Model, type Models, type Provider } from "@earendil-works/pi-ai";
import { openAICompletionsApi } from "@earendil-works/pi-ai/api/openai-completions.lazy";
import type { AppDatabase, ModelRow, ProviderRow } from "./db.ts";
import { openSecret } from "./secrets.ts";
import { modelCapabilities } from "../shared/model-capabilities.ts";

function modelFromRow(row: ModelRow, baseUrl: string): Model<"openai-completions"> {
  const capabilities = row.efforts === null ? modelCapabilities(row.model_id) : null;
  const reasoning = capabilities ? capabilities.reasoning : row.reasoning === 1;
  return {
    id: row.model_id,
    name: row.name,
    api: "openai-completions",
    provider: row.provider_id,
    baseUrl,
    reasoning,
    input: ["text"],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: row.context_window ?? 0,
    maxTokens: 32_768,
    compat: {
      supportsDeveloperRole: false,
      supportsReasoningEffort: reasoning,
    },
  };
}

function providerFromRows(
  db: AppDatabase,
  row: ProviderRow,
  models: ModelRow[],
  secret: string,
): Provider<"openai-completions"> {
  return createProvider({
    id: row.id,
    name: row.id === "openrouter" ? "OpenRouter" : row.name.trim() || "Custom",
    baseUrl: row.base_url,
    auth: {
      apiKey: {
        name: row.id === "openrouter" ? "OpenRouter API key" : `${row.name.trim() || "Custom"} API key`,
        resolve: async () => {
          const current = db.provider(row.id);
          if (!current || !current.sealed_key) return undefined;
          const apiKey = await openSecret(current.sealed_key, secret);
          return { auth: { apiKey }, source: "Stored key" };
        },
      },
    },
    models: models.map((model) => modelFromRow(model, row.base_url)),
    api: openAICompletionsApi(),
  });
}

export function buildModels(db: AppDatabase, secret: string): Models {
  const models = createModels();
  const referenced = new Map<string, Set<string>>();
  for (const agent of db.agentRows()) {
    if (!agent.model_provider || !agent.model_id) continue;
    const set = referenced.get(agent.model_provider) ?? new Set<string>();
    set.add(agent.model_id);
    referenced.set(agent.model_provider, set);
  }
  for (const provider of db.providers()) {
    const rows = db.providerModels().filter((row) => row.provider_id === provider.id);
    const known = new Set(rows.map((row) => row.model_id));
    for (const modelId of referenced.get(provider.id) ?? []) {
      if (known.has(modelId)) continue;
      rows.push({ provider_id: provider.id, model_id: modelId, name: modelId, context_window: null, reasoning: null, efforts: null });
    }
    if (rows.length === 0) continue;
    models.setProvider(providerFromRows(db, provider, rows, secret));
  }
  return models;
}
