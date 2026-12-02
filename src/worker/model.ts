export type ChatMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string; tool_calls?: ToolCall[] }
  | { role: "tool"; content: string; tool_call_id: string };

export type ToolCall = {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
};

export type ToolDefinition = {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
};

export type StreamResult = {
  text: string;
  reasoning: string;
  toolCalls: ToolCall[];
  finishReason: string | null;
  usage: { promptTokens: number; completionTokens: number } | null;
};

export type ModelTarget = {
  baseUrl: string;
  apiKey: string;
  modelId: string;
};

type Delta = {
  content?: string | null;
  reasoning?: string | null;
  reasoning_content?: string | null;
  reasoning_details?: { text?: string | null }[] | null;
  tool_calls?: {
    index: number;
    id?: string;
    type?: "function";
    function?: { name?: string; arguments?: string };
  }[];
};

type Chunk = {
  choices?: {
    delta?: Delta;
    finish_reason?: string | null;
  }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
};

const decoder = new TextDecoder();

function endpoint(baseUrl: string): string {
  return `${baseUrl.replace(/\/+$/, "")}/chat/completions`;
}

export async function streamChat(
  target: ModelTarget,
  messages: ChatMessage[],
  tools: ToolDefinition[],
  onDelta: (text: string) => void,
  onReasoning?: (text: string) => void,
  onToolDelta?: (call: ToolCall) => void,
): Promise<StreamResult> {
  const response = await fetch(endpoint(target.baseUrl), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${target.apiKey}`,
      ...(target.baseUrl.includes("openrouter.ai")
        ? { "http-referer": "https://pi-companion.local", "x-title": "Pi Companion" }
        : {}),
    },
    body: JSON.stringify({
      model: target.modelId,
      messages,
      tools: tools.length > 0 ? tools : undefined,
      tool_choice: tools.length > 0 ? "auto" : undefined,
      stream: true,
      stream_options: { include_usage: true },
    }),
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Model request failed (${response.status}): ${detail.slice(0, 500)}`);
  }
  if (!response.body) throw new Error("Model response had no body.");

  const reader = response.body.getReader();
  const calls = new Map<number, ToolCall>();
  let text = "";
  let reasoning = "";
  let finishReason: string | null = null;
  let usage: StreamResult["usage"] = null;
  let buffer = "";

  const handleLine = (line: string) => {
    if (!line.startsWith("data:")) return;
    const data = line.slice(5).trim();
    if (!data || data === "[DONE]") return;
    let chunk: Chunk;
    try {
      chunk = JSON.parse(data) as Chunk;
    } catch {
      return;
    }
    if (chunk.usage) {
      usage = {
        promptTokens: chunk.usage.prompt_tokens ?? 0,
        completionTokens: chunk.usage.completion_tokens ?? 0,
      };
    }
    const choice = chunk.choices?.[0];
    if (!choice) return;
    const delta = choice.delta;
    if (delta?.content) {
      text += delta.content;
      onDelta(delta.content);
    }
    const reasoningDelta =
      delta?.reasoning ??
      delta?.reasoning_content ??
      (Array.isArray(delta?.reasoning_details)
        ? delta.reasoning_details.map((detail) => detail.text ?? "").join("")
        : "");
    if (reasoningDelta) {
      reasoning += reasoningDelta;
      onReasoning?.(reasoningDelta);
    }
    for (const partial of delta?.tool_calls ?? []) {
      const existing =
        calls.get(partial.index) ??
        ({
          id: "",
          type: "function",
          function: { name: "", arguments: "" },
        } satisfies ToolCall);
      if (partial.id) existing.id = partial.id;
      if (partial.function?.name) existing.function.name += partial.function.name;
      if (partial.function?.arguments) existing.function.arguments += partial.function.arguments;
      calls.set(partial.index, existing);
      if (existing.function.name) {
        onToolDelta?.({
          ...existing,
          function: { ...existing.function },
        });
      }
    }
    if (choice.finish_reason) finishReason = choice.finish_reason;
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");
    let index = buffer.indexOf("\n\n");
    while (index !== -1) {
      const block = buffer.slice(0, index);
      buffer = buffer.slice(index + 2);
      for (const line of block.split("\n")) handleLine(line);
      index = buffer.indexOf("\n\n");
    }
  }
  buffer += decoder.decode();
  for (const line of buffer.split("\n")) handleLine(line);

  return {
    text,
    reasoning,
    toolCalls: [...calls.entries()]
      .sort(([a], [b]) => a - b)
      .map(([, call]) => call)
      .filter((call) => call.function.name),
    finishReason,
    usage,
  };
}

export async function listModels(baseUrl: string, apiKey: string): Promise<{
  id: string;
  name: string;
  contextWindow: number | null;
}[]> {
  const response = await fetch(`${baseUrl.replace(/\/+$/, "")}/models`, {
    headers: { authorization: `Bearer ${apiKey}` },
  });
  if (!response.ok) throw new Error(`Model catalog failed (${response.status})`);
  const body = (await response.json()) as {
    data?: { id?: string; name?: string; context_length?: number; context_window?: number }[];
  };
  return (body.data ?? [])
    .filter((model): model is { id: string; name?: string; context_length?: number; context_window?: number } =>
      typeof model.id === "string",
    )
    .map((model) => ({
      id: model.id,
      name: model.name ?? model.id,
      contextWindow: model.context_length ?? model.context_window ?? null,
    }));
}

export async function testProvider(
  id: string,
  baseUrl: string,
  apiKey: string,
): Promise<void> {
  const url = id === "openrouter"
    ? "https://openrouter.ai/api/v1/key"
    : `${baseUrl.replace(/\/+$/, "")}/models`;
  const response = await fetch(url, {
    headers: { authorization: `Bearer ${apiKey}` },
  });
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 300);
    throw new Error(`Connection failed (${response.status})${detail ? `: ${detail}` : ""}`);
  }
}
