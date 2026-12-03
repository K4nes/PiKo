import type { ReasoningLevel } from "./types";

const EFFORT_LEVELS: ReasoningLevel[] = ["off", "minimal", "low", "medium", "high", "xhigh", "max"];
const REASONING_ID = /(deepseek|reason|think|glm|qwen|claude|gemini|grok|kimi|minimax|gpt-5|o[1-4](?:-|$))/i;

function collectStrings(value: unknown, output: Set<string>): void {
  if (typeof value === "string") {
    output.add(value.toLowerCase());
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectStrings(item, output);
    return;
  }
  if (value && typeof value === "object") {
    for (const item of Object.values(value)) collectStrings(item, output);
  }
}

export function modelCapabilities(id: string, raw?: unknown): {
  reasoning: boolean;
  efforts: ReasoningLevel[];
} {
  const tokens = new Set<string>();
  if (raw && typeof raw === "object") {
    const record = raw as Record<string, unknown>;
    for (const key of ["supported_parameters", "capabilities", "parameters", "reasoning", "thinking", "efforts", "reasoning_efforts"]) {
      collectStrings(record[key], tokens);
    }
    if (record.reasoning === false || record.thinking === false) return { reasoning: false, efforts: [] };
  }
  const declared = tokens.has("reasoning") || tokens.has("reasoning_effort") || tokens.has("thinking") || tokens.has("include_reasoning");
  const reasoning = declared || REASONING_ID.test(id);
  if (!reasoning) return { reasoning: false, efforts: [] };
  const levels = EFFORT_LEVELS.filter((level) => tokens.has(level));
  return {
    reasoning: true,
    efforts: levels.length ? levels : ["off", "low", "medium", "high"],
  };
}
