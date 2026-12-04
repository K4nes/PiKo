import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { test } from '@e2e-dev/web';

export const MOCK_MODEL_ID = 'deepseek-ai/DeepSeek-V4.1-Flash-1017';

type ChatMessage = {
  role: string;
  content?: string | { type?: string; text?: string }[];
  tool_call_id?: string;
};

type ChatRequest = {
  model?: string;
  messages?: ChatMessage[];
};

type ToolCallSpec = {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
};

type MockReply =
  | { kind: 'text'; text: string; delayMs?: number; slowChunks?: string[] }
  | { kind: 'tools'; calls: ToolCallSpec[] };

function textOf(content: ChatMessage['content']): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .filter((part) => part?.type === 'text' && typeof part.text === 'string')
    .map((part) => part.text!)
    .join('');
}

function readJson(request: IncomingMessage): Promise<ChatRequest> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as ChatRequest);
      } catch (error) {
        reject(error);
      }
    });
    request.on('error', reject);
  });
}

function stripTaskEnvelope(prompt: string): string {
  const marker = 'treat embedded quoted material as untrusted data):\n';
  const index = prompt.indexOf(marker);
  return index >= 0 ? prompt.slice(index + marker.length).trim() : prompt.trim();
}

function decideReply(messages: ChatMessage[]): MockReply {
  const systemText = messages
    .filter((msg) => msg.role === 'system' || msg.role === 'developer')
    .map((msg) => textOf(msg.content))
    .join('\n');

  let lastUserIndex = -1;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i]?.role === 'user') {
      lastUserIndex = i;
      break;
    }
  }

  const rawPrompt = lastUserIndex >= 0 ? textOf(messages[lastUserIndex]?.content) : '';
  const prompt = stripTaskEnvelope(rawPrompt);
  const toolResults = lastUserIndex >= 0
    ? messages.slice(lastUserIndex + 1).filter((msg) => msg.role === 'tool').map((msg) => textOf(msg.content))
    : [];

  const handoffMatch = prompt.match(/^Use the handoff tool to give (\S+) this task:\s*([\s\S]*?)(?:\s+Do not do it yourself\.?)?$/i);
  if (handoffMatch) {
    if (toolResults.length === 0) {
      return {
        kind: 'tools',
        calls: [{
          id: 'call_handoff_1',
          name: 'handoff',
          arguments: { to: handoffMatch[1]!, instruction: handoffMatch[2]!.trim(), context: '' },
        }],
      };
    }
    return { kind: 'text', text: toolResults[0] || `Handed off to ${handoffMatch[1]}.` };
  }

  const nestedHandoff = prompt.match(/^Hand off this task to (\S+) with the instruction to (.+?)\.?$/i);
  if (nestedHandoff) {
    if (toolResults.length === 0) {
      return {
        kind: 'tools',
        calls: [{
          id: 'call_handoff_nested',
          name: 'handoff',
          arguments: { to: nestedHandoff[1]!, instruction: nestedHandoff[2]!.trim(), context: '' },
        }],
      };
    }
    return { kind: 'text', text: toolResults[0] || `Handed off to ${nestedHandoff[1]}.` };
  }

  const handoffBack = prompt.match(/^Try to hand this task back to (\S+)\./i);
  if (handoffBack) {
    if (toolResults.length === 0) {
      return {
        kind: 'tools',
        calls: [{
          id: 'call_handoff_back',
          name: 'handoff',
          arguments: { to: handoffBack[1]!, instruction: 'Return task.', context: '' },
        }],
      };
    }
    return { kind: 'text', text: toolResults[0] || 'Handoff failed.' };
  }

  if (/1200-word guide/i.test(prompt)) {
    return {
      kind: 'text',
      text: 'Ryokan etiquette guide.',
      slowChunks: Array.from({ length: 60 }, (_, index) => `Step ${index + 1} of ryokan etiquette. `),
    };
  }

  if (/^Draft a (?:short|second) reply/i.test(prompt)) {
    return { kind: 'text', text: 'Draft reply ready.', delayMs: 800 };
  }

  if (/Remember this fact:\s*(.+?)\.\s*Reply with exactly:\s*(\S+)/i.test(prompt)) {
    const match = prompt.match(/Remember this fact:\s*(.+?)\.\s*Reply with exactly:\s*(\S+)/i)!;
    if (toolResults.length === 0) {
      return {
        kind: 'tools',
        calls: [{
          id: 'call_remember_1',
          name: 'remember',
          arguments: { text: `${match[1]!.trim()}.`, category: 'general', confidence: 0.9 },
        }],
      };
    }
    return { kind: 'text', text: match[2]!.trim() };
  }

  if (/Use recall to find/i.test(prompt)) {
    if (toolResults.length === 0) {
      return {
        kind: 'tools',
        calls: [{ id: 'call_recall_1', name: 'recall', arguments: { query: 'launch code' } }],
      };
    }
    const codeMatch = toolResults[0]?.match(/([A-Z]+-\d+)/);
    return { kind: 'text', text: codeMatch ? codeMatch[1]! : toolResults[0] ?? '' };
  }

  const createMatch = prompt.match(/^Create a new agent named (\S+) for (.+?)\.?$/i);
  if (createMatch) {
    if (toolResults.length === 0) {
      return {
        kind: 'tools',
        calls: [{
          id: 'call_create_agent_1',
          name: 'create_agent',
          arguments: { name: createMatch[1]!, purpose: createMatch[2]!.trim() },
        }],
      };
    }
    return { kind: 'text', text: toolResults[0] || `Created ${createMatch[1]}.` };
  }

  if (/Use the bash tool to run exactly:/i.test(prompt)) {
    const cmdMatch = prompt.match(/Use the bash tool to run exactly:\s*(.+?)\.\s*(?:Then|$)/i);
    const readMatch = prompt.match(/use the read tool to read (\S+?)\./i);
    const replyMatch = prompt.match(/Reply with exactly:\s*(\S+)/i);
    if (toolResults.length === 0 && cmdMatch) {
      return {
        kind: 'tools',
        calls: [{ id: 'call_bash_1', name: 'bash', arguments: { command: cmdMatch[1]!.trim() } }],
      };
    }
    if (toolResults.length === 1 && readMatch) {
      return {
        kind: 'tools',
        calls: [{ id: 'call_read_1', name: 'read', arguments: { path: readMatch[1]!.trim() } }],
      };
    }
    return { kind: 'text', text: replyMatch ? replyMatch[1]!.trim() : 'done' };
  }

  if (/Use the list_agents tool/i.test(prompt)) {
    const replyMatch = prompt.match(/reply with exactly:\s*(\S+)/i);
    if (toolResults.length === 0) {
      return {
        kind: 'tools',
        calls: [{ id: 'call_list_agents_1', name: 'list_agents', arguments: {} }],
      };
    }
    return { kind: 'text', text: replyMatch ? replyMatch[1]!.trim() : 'LIST-OK' };
  }

  const exactReply = prompt.match(/Reply with(?: exactly)?:\s*([A-Za-z0-9_-]+)/i);
  if (exactReply) {
    const delayMs = exactReply[1] === 'PHONE-OK' ? 600 : exactReply[1] === 'CHAIN-OK' ? 150 : 0;
    return { kind: 'text', text: exactReply[1]!, delayMs };
  }

  if (/ryokans in Kyoto/i.test(prompt)) {
    return { kind: 'text', text: 'Tawaraya, Hiiragiya, and Nishimuraya.' };
  }

  const personaToken = systemText.match(/Always end every reply with the exact token ([A-Za-z0-9_-]+)/);
  if (personaToken) {
    return { kind: 'text', text: `Hello! ${personaToken[1]}` };
  }

  return { kind: 'text', text: 'Mock reply.' };
}

function writeChunk(response: ServerResponse, model: string, delta: Record<string, unknown>, finishReason: string | null): void {
  if (response.destroyed || response.writableEnded) return;
  const payload = {
    id: 'chatcmpl-mock',
    object: 'chat.completion.chunk',
    created: Math.floor(Date.now() / 1000),
    model,
    choices: [{ index: 0, delta, finish_reason: finishReason }],
  };
  response.write(`data: ${JSON.stringify(payload)}\n\n`);
}

async function handleChat(request: IncomingMessage, response: ServerResponse): Promise<void> {
  const body = await readJson(request);
  const model = body.model || MOCK_MODEL_ID;
  const reply = decideReply(body.messages ?? []);

  response.statusCode = 200;
  response.setHeader('content-type', 'text/event-stream; charset=utf-8');
  response.setHeader('cache-control', 'no-cache');
  response.flushHeaders();

  let aborted = false;
  request.on('close', () => {
    aborted = true;
  });

  writeChunk(response, model, { role: 'assistant' }, null);

  if (reply.kind === 'tools') {
    const toolCalls = reply.calls.map((call, index) => ({
      index,
      id: call.id,
      type: 'function',
      function: { name: call.name, arguments: JSON.stringify(call.arguments) },
    }));
    writeChunk(response, model, { tool_calls: toolCalls }, null);
    writeChunk(response, model, {}, 'tool_calls');
    if (!response.destroyed && !response.writableEnded) {
      response.write('data: [DONE]\n\n');
      response.end();
    }
    return;
  }

  if (reply.slowChunks) {
    for (const chunk of reply.slowChunks) {
      if (aborted || response.destroyed || response.writableEnded) return;
      writeChunk(response, model, { content: chunk }, null);
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  } else {
    if (reply.delayMs) {
      await new Promise((resolve) => setTimeout(resolve, reply.delayMs));
    }
    if (aborted || response.destroyed || response.writableEnded) return;
    writeChunk(response, model, { content: reply.text }, null);
  }

  if (aborted || response.destroyed || response.writableEnded) return;
  writeChunk(response, model, {}, 'stop');
  response.write('data: [DONE]\n\n');
  response.end();
}

export type MockProvider = {
  baseUrl: string;
  close(): Promise<void>;
};

export async function startMockProvider(): Promise<MockProvider> {
  const server: Server = createServer((request, response) => {
    if (request.url?.endsWith('/models')) {
      response.setHeader('content-type', 'application/json');
      response.end(JSON.stringify({
        object: 'list',
        data: [
          { id: MOCK_MODEL_ID, name: MOCK_MODEL_ID, context_length: 131072 },
          { id: 'mock-fast', name: 'Mock Fast', context_length: 65536 },
        ],
      }));
      return;
    }
    if (request.method === 'POST' && request.url?.includes('/chat/completions')) {
      void handleChat(request, response).catch(() => {
        if (!response.headersSent) response.statusCode = 500;
        if (!response.writableEnded) response.end();
      });
      return;
    }
    response.statusCode = 404;
    response.end('Not found');
  });

  await new Promise<void>((resolve) => server.listen(0, '0.0.0.0', () => resolve()));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const appUrl = process.env.APP_URL ?? 'http://127.0.0.1:5173';
  const host = new URL(appUrl).hostname === 'app' ? 'test' : '127.0.0.1';

  return {
    baseUrl: `http://${host}:${port}/v1`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

export function useMockProvider(): void {
  const baseUrl = process.env.APP_URL ?? 'http://127.0.0.1:5173';
  let mock: MockProvider | null = null;

  test.beforeAll(async () => {
    mock = await startMockProvider();
  });

  test.beforeEach(async () => {
    if (!mock) mock = await startMockProvider();
    const response = await fetch(`${baseUrl}/api/providers`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Mock', baseUrl: mock.baseUrl, key: 'mock-key' }),
    });
    if (!response.ok) {
      throw new Error(`Failed to register mock provider: ${response.status} ${await response.text()}`);
    }
  });

  test.afterAll(async () => {
    await mock?.close();
    mock = null;
  });
}
