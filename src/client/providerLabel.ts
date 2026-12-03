import type { Provider } from "../shared/types";

export function providerLabel(id: string, providers: Provider[]): string {
  return providers.find((provider) => provider.id === id)?.name
    ?? (id === "openrouter" ? "OpenRouter" : id === "custom" ? "Custom" : id);
}
