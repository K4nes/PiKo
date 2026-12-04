import type { Provider } from "../shared/types";

const BUILTIN_LABELS: Record<string, string> = {
  openrouter: "OpenRouter",
};

export function providerLabel(id: string, providers: Provider[]): string {
  return providers.find((provider) => provider.id === id)?.name
    ?? BUILTIN_LABELS[id]
    ?? (id === "custom" ? "Custom" : id);
}
