import { DurableObject } from "cloudflare:workers";
import type {
  Agent,
  AgentSkill,
  AgentState,
  AppSettings,
  Entry,
  FaceShape,
  MemoryFact,
  ModelInfo,
  Provider,
  Task,
} from "../shared/types";
import { listModels, streamChat, testProvider, type ChatMessage, type ToolCall, type ToolDefinition } from "./model";
import { openSecret, sealSecret } from "./secrets";

type AgentRow = {
  id: string;
  name: string;
  purpose: string;
  instructions: string;
  avatar: string;
  face_shape: FaceShape;
  face_color: string;
  eye_color: string;
  skin: string | null;
  lead: number;
  model_provider: string | null;
  model_id: string | null;
  created_at: number;
  updated_at: number;
};

type EntryRow = {
  id: string;
  agent_id: string;
  kind: Entry["kind"];
  data: string;
  created_at: number;
};

type TaskRow = {
  id: string;
  root_task_id: string;
  parent_task_id: string | null;
  origin_agent_id: string;
  caller_agent_id: string | null;
  recipient_agent_id: string;
  instruction: string;
  context: string;
  visited: string;
  status: Task["status"];
  result: string | null;
  error: string | null;
  stop: number;
  created_at: number;
  updated_at: number;
};

type ProviderRow = {
  id: string;
  base_url: string;
  sealed_key: string;
  updated_at: number;
};

type ModelRow = {
  provider_id: string;
  model_id: string;
  name: string;
  context_window: number | null;
};

type SettingRow = {
  key: string;
  value: string;
};

type MemoryRow = {
  id: string;
  agent_id: string;
  text: string;
  category: string;
  confidence: number;
  created_at: number;
  updated_at: number;
};

const AVATARS = ["amber", "teal", "violet", "blue", "rose", "green"];

const FACE_SHAPES: FaceShape[] = ["flat", "soft", "round", "squared", "3d"];
const DEFAULT_FACE_COLOR = "#e7a23c";
const DEFAULT_EYE_COLOR = "#0b0b0b";

const SKILLS: AgentSkill[] = [
  { name: "remember", description: "Store one durable fact for later turns." },
  { name: "recall", description: "Search the facts this agent has stored." },
  { name: "handoff", description: "Give a self-contained task to another agent and return its result." },
];
const LEAD_SKILL: AgentSkill = {
  name: "create_agent",
  description: "Create a specialist agent when the user explicitly asks for one.",
  leadOnly: true,
};

function agentSkills(lead: boolean): AgentSkill[] {
  return lead ? [...SKILLS, LEAD_SKILL] : SKILLS;
}

function faceShape(value: unknown, fallback: FaceShape): FaceShape {
  return typeof value === "string" && FACE_SHAPES.includes(value as FaceShape)
    ? (value as FaceShape)
    : fallback;
}

function faceColor(value: unknown, fallback: string): string {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
}

function skinValue(value: unknown, fallback: string | null): string | null {
  if (value === null) return null;
  return typeof value === "string" && /^\d{3,4}$/.test(value) ? value : fallback;
}
const FAMILIES = ["pi", "catppuccin", "tokyo", "nord", "gruvbox", "rose", "kanagawa", "solarized", "dracula", "everforest", "ayu", "onedark"];

const DEFAULT_SETTINGS: AppSettings = {
  general: { name: "Pi", timezone: "UTC", startPage: "last", reduceMotion: false },
  appearance: { mode: "dark", family: "pi" },
  models: { defaultProvider: null, defaultModel: null },
};

const LEAD_ID = "pi";
const textEncoder = new TextEncoder();

function parseJson<T>(value: string | null, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function agentState(tasks: Task[], agentId: string): { state: AgentState; task: string | null } {
  const running = tasks.find((task) => task.recipientAgentId === agentId && task.status === "running");
  if (running) return { state: "working", task: running.instruction };
  const queued = tasks.find((task) => task.recipientAgentId === agentId && task.status === "queued");
  if (queued) return { state: "queued", task: queued.instruction };
  return { state: "idle", task: null };
}

function toolError(message: string): { content: string; isError: boolean } {
  return { content: message, isError: true };
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function asNumber(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

export class CompanionDO extends DurableObject<Env> {
  private subscribers = new Set<ReadableStreamDefaultController<Uint8Array>>();
  private processing = false;
  private runningAgents = new Set<string>();
  private lastEntryAt = 0;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    void ctx.blockConcurrencyWhile(async () => {
      this.migrate();
      this.seed();
      this.ctx.storage.sql.exec(
        `UPDATE tasks SET status = 'queued' WHERE status = 'running'`,
      );
      await this.schedule();
    });
  }

  private sql<T>(query: string, ...bindings: (string | number | null)[]): T[] {
    return this.ctx.storage.sql.exec(query, ...bindings).toArray() as T[];
  }

  private migrate(): void {
    const statements = [
      `CREATE TABLE IF NOT EXISTS agents (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        purpose TEXT NOT NULL DEFAULT '',
        instructions TEXT NOT NULL DEFAULT '',
        avatar TEXT NOT NULL DEFAULT 'amber',
        face_shape TEXT NOT NULL DEFAULT 'round',
        face_color TEXT NOT NULL DEFAULT '#e7a23c',
        eye_color TEXT NOT NULL DEFAULT '#0b0b0b',
        skin TEXT,
        lead INTEGER NOT NULL DEFAULT 0,
        model_provider TEXT,
        model_id TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS entries (
        id TEXT PRIMARY KEY,
        agent_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        data TEXT NOT NULL,
        created_at INTEGER NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS entries_agent_created ON entries(agent_id, created_at)`,
      `CREATE TABLE IF NOT EXISTS memory (
        id TEXT PRIMARY KEY,
        agent_id TEXT NOT NULL,
        text TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'general',
        confidence REAL NOT NULL DEFAULT 0.7,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS memory_agent ON memory(agent_id)`,
      `CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY,
        root_task_id TEXT NOT NULL,
        parent_task_id TEXT,
        origin_agent_id TEXT NOT NULL,
        caller_agent_id TEXT,
        recipient_agent_id TEXT NOT NULL,
        instruction TEXT NOT NULL,
        context TEXT NOT NULL DEFAULT '',
        visited TEXT NOT NULL,
        status TEXT NOT NULL,
        result TEXT,
        error TEXT,
        stop INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS tasks_status ON tasks(status, created_at)`,
      `CREATE INDEX IF NOT EXISTS tasks_agent ON tasks(recipient_agent_id, status)`,
      `CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS providers (
        id TEXT PRIMARY KEY,
        base_url TEXT NOT NULL,
        sealed_key TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS models (
        provider_id TEXT NOT NULL,
        model_id TEXT NOT NULL,
        name TEXT NOT NULL,
        context_window INTEGER,
        PRIMARY KEY (provider_id, model_id)
      )`,
    ];
    for (const statement of statements) this.ctx.storage.sql.exec(statement);
    for (const statement of [
      `ALTER TABLE agents ADD COLUMN face_shape TEXT NOT NULL DEFAULT 'round'`,
      `ALTER TABLE agents ADD COLUMN face_color TEXT NOT NULL DEFAULT '#e7a23c'`,
      `ALTER TABLE agents ADD COLUMN eye_color TEXT NOT NULL DEFAULT '#0b0b0b'`,
      `ALTER TABLE agents ADD COLUMN skin TEXT`,
    ]) {
      try {
        this.ctx.storage.sql.exec(statement);
      } catch {
        // Column already exists.
      }
    }
  }

  private seed(): void {
    const now = Date.now();
    this.ctx.storage.sql.exec(
      `INSERT OR IGNORE INTO agents
        (id, name, purpose, instructions, avatar, lead, model_provider, model_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 1, NULL, NULL, ?, ?)`,
      LEAD_ID,
      "Pi",
      "Lead",
      "",
      "amber",
      now,
      now,
    );
    for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
      this.ctx.storage.sql.exec(
        `INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)`,
        key,
        JSON.stringify(value),
      );
    }
  }

  private settings(): AppSettings {
    const rows = this.sql<SettingRow>(`SELECT key, value FROM settings`);
    const map = new Map(rows.map((row) => [row.key, row.value]));
    return {
      general: parseJson(map.get("general") ?? null, DEFAULT_SETTINGS.general),
      appearance: parseJson(map.get("appearance") ?? null, DEFAULT_SETTINGS.appearance),
      models: parseJson(map.get("models") ?? null, DEFAULT_SETTINGS.models),
    };
  }

  private agentRows(): AgentRow[] {
    return this.sql<AgentRow>(`SELECT * FROM agents ORDER BY lead DESC, created_at ASC`);
  }

  private agentRow(id: string): AgentRow | null {
    return this.sql<AgentRow>(`SELECT * FROM agents WHERE id = ?`, id)[0] ?? null;
  }

  private agentByName(name: string): AgentRow | null {
    return this.sql<AgentRow>(
      `SELECT * FROM agents WHERE lower(name) = lower(?) ORDER BY lead DESC LIMIT 1`,
      name.trim(),
    )[0] ?? null;
  }

  private tasks(): Task[] {
    return this.sql<TaskRow>(
      `SELECT * FROM tasks ORDER BY created_at ASC`,
    ).map((row) => this.taskFromRow(row));
  }

  private taskFromRow(row: TaskRow): Task {
    return {
      id: row.id,
      rootTaskId: row.root_task_id,
      parentTaskId: row.parent_task_id,
      originAgentId: row.origin_agent_id,
      callerAgentId: row.caller_agent_id,
      recipientAgentId: row.recipient_agent_id,
      instruction: row.instruction,
      context: row.context,
      status: row.status,
      result: row.result,
      error: row.error,
      stop: row.stop === 1,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  private state(activeAgentId?: string): {
    agents: Agent[];
    activeAgentId: string;
    entries: Entry[];
    tasks: Task[];
    memory: MemoryFact[];
    settings: AppSettings;
    providers: Provider[];
    models: ModelInfo[];
  } {
    const tasks = this.tasks();
    const rows = this.agentRows();
    const agents = rows.map((row) => this.agentFromRow(row, agentState(tasks, row.id)));
    const active = activeAgentId && agents.some((agent) => agent.id === activeAgentId)
      ? activeAgentId
      : (agents.find((agent) => agent.lead)?.id ?? agents[0]?.id ?? LEAD_ID);
    const entries = this.sql<EntryRow>(
      `SELECT * FROM entries WHERE agent_id = ? ORDER BY created_at ASC LIMIT 500`,
      active,
    ).map((row) => ({
      id: row.id,
      agentId: row.agent_id,
      kind: row.kind,
      data: parseJson(row.data, {}),
      createdAt: row.created_at,
    }));
    const providers = this.sql<ProviderRow>(`SELECT * FROM providers ORDER BY id`).map((row) => ({
      id: row.id as Provider["id"],
      baseUrl: row.base_url,
      hasKey: row.sealed_key.length > 0,
      connected: row.sealed_key.length > 0,
      updatedAt: row.updated_at,
    }));
    const models = this.sql<ModelRow>(
      `SELECT * FROM models ORDER BY provider_id, model_id`,
    ).map((row) => ({
      providerId: row.provider_id,
      id: row.model_id,
      name: row.name,
      contextWindow: row.context_window,
    }));
    const memory = this.sql<MemoryRow>(
      `SELECT * FROM memory ORDER BY updated_at DESC`,
    ).map((row) => ({
      id: row.id,
      agentId: row.agent_id,
      text: row.text,
      category: row.category,
      confidence: row.confidence,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
    return {
      agents,
      activeAgentId: active,
      entries,
      tasks,
      memory,
      settings: this.settings(),
      providers,
      models,
    };
  }

  private json(value: unknown, status = 200): Response {
    return new Response(JSON.stringify(value), {
      status,
      headers: { "content-type": "application/json; charset=utf-8" },
    });
  }

  private broadcast(event: Record<string, unknown>): void {
    const payload = textEncoder.encode(`data: ${JSON.stringify(event)}\n\n`);
    for (const subscriber of this.subscribers) {
      try {
        subscriber.enqueue(payload);
      } catch {
        this.subscribers.delete(subscriber);
      }
    }
  }

  private changed(agentId?: string): void {
    this.broadcast({ type: "change", agentId });
  }

  private addEntry(agentId: string, kind: Entry["kind"], data: Record<string, unknown>): Entry {
    const now = Math.max(Date.now(), this.lastEntryAt + 1);
    this.lastEntryAt = now;
    const entry: Entry = {
      id: crypto.randomUUID(),
      agentId,
      kind,
      data,
      createdAt: now,
    };
    this.ctx.storage.sql.exec(
      `INSERT INTO entries (id, agent_id, kind, data, created_at) VALUES (?, ?, ?, ?, ?)`,
      entry.id,
      entry.agentId,
      entry.kind,
      JSON.stringify(entry.data),
      entry.createdAt,
    );
    this.changed(agentId);
    return entry;
  }

  private createTask(input: {
    rootTaskId?: string;
    parentTaskId?: string | null;
    originAgentId: string;
    callerAgentId?: string | null;
    recipientAgentId: string;
    instruction: string;
    context?: string;
    visited: string[];
  }): Task {
    const now = Date.now();
    const id = crypto.randomUUID();
    const task: Task = {
      id,
      rootTaskId: input.rootTaskId ?? id,
      parentTaskId: input.parentTaskId ?? null,
      originAgentId: input.originAgentId,
      callerAgentId: input.callerAgentId ?? null,
      recipientAgentId: input.recipientAgentId,
      instruction: input.instruction,
      context: input.context ?? "",
      status: "queued",
      result: null,
      error: null,
      stop: false,
      createdAt: now,
      updatedAt: now,
    };
    this.ctx.storage.sql.exec(
      `INSERT INTO tasks (id, root_task_id, parent_task_id, origin_agent_id, caller_agent_id,
        recipient_agent_id, instruction, context, visited, status, result, error, stop, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'queued', NULL, NULL, 0, ?, ?)`,
      task.id,
      task.rootTaskId,
      task.parentTaskId,
      task.originAgentId,
      task.callerAgentId,
      task.recipientAgentId,
      task.instruction,
      task.context,
      JSON.stringify(input.visited),
      task.createdAt,
      task.updatedAt,
    );
    this.changed(task.recipientAgentId);
    void this.schedule();
    return task;
  }

  private async schedule(): Promise<void> {
    const rows = this.sql<{ n: number }>(`SELECT COUNT(*) AS n FROM tasks WHERE status = 'queued'`);
    if ((rows[0]?.n ?? 0) === 0) return;
    const current = await this.ctx.storage.getAlarm();
    if (current === null) await this.ctx.storage.setAlarm(Date.now() + 50);
  }

  private async sendMessage(agentId: string, text: string): Promise<{ taskId: string }> {
    const agent = this.agentRow(agentId);
    if (!agent) throw new Error("Agent not found.");
    const trimmed = text.trim();
    if (!trimmed) throw new Error("Message is empty.");
    this.addEntry(agentId, "user", { text: trimmed });
    const task = this.createTask({
      originAgentId: agentId,
      recipientAgentId: agentId,
      instruction: trimmed,
      visited: [agentId],
    });
    return { taskId: task.id };
  }

  private agentFromRow(
    row: AgentRow,
    status: { state: AgentState; task: string | null },
  ): Agent {
    return {
      id: row.id,
      name: row.name,
      purpose: row.purpose,
      instructions: row.instructions,
      avatar: row.avatar,
      faceShape: row.face_shape ?? "round",
      faceColor: row.face_color ?? DEFAULT_FACE_COLOR,
      eyeColor: row.eye_color ?? DEFAULT_EYE_COLOR,
      skin: row.skin ?? null,
      lead: row.lead === 1,
      modelProvider: row.model_provider,
      modelId: row.model_id,
      state: status.state,
      task: status.task,
      skills: agentSkills(row.lead === 1),
    };
  }

  private createAgent(body: {
    name?: string;
    purpose?: string;
    instructions?: string;
    avatar?: string;
    faceShape?: FaceShape;
    faceColor?: string;
    eyeColor?: string;
    skin?: string | null;
    modelProvider?: string | null;
    modelId?: string | null;
  }): Agent {
    const name = (body.name ?? "").trim();
    if (!name) throw new Error("Name is required.");
    if (name.length > 60) throw new Error("Name must be 60 characters or fewer.");
    if (this.agentByName(name)) throw new Error(`An agent named ${name} already exists.`);
    const settings = this.settings();
    const provider = body.modelProvider || settings.models.defaultProvider;
    const model = body.modelId || settings.models.defaultModel || this.env.MODEL_ID || null;
    if (provider && model) {
      const found = this.sql<ModelRow>(
        `SELECT * FROM models WHERE provider_id = ? AND model_id = ?`,
        provider,
        model,
      )[0];
      if (!found) throw new Error("That model is not available.");
    }
    const now = Date.now();
    const id = crypto.randomUUID();
    const avatar = AVATARS.includes(body.avatar ?? "") ? body.avatar! : "teal";
    const shape = faceShape(body.faceShape, "round");
    const color = faceColor(body.faceColor, DEFAULT_FACE_COLOR);
    const eyes = faceColor(body.eyeColor, DEFAULT_EYE_COLOR);
    const skin = skinValue(body.skin, null);
    this.ctx.storage.sql.exec(
      `INSERT INTO agents (id, name, purpose, instructions, avatar, face_shape, face_color, eye_color, skin, lead, model_provider, model_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`,
      id,
      name,
      (body.purpose ?? "").trim(),
      (body.instructions ?? "").trim(),
      avatar,
      shape,
      color,
      eyes,
      skin,
      provider ?? null,
      model,
      now,
      now,
    );
    this.changed();
    return {
      id,
      name,
      purpose: (body.purpose ?? "").trim(),
      instructions: (body.instructions ?? "").trim(),
      avatar,
      faceShape: shape,
      faceColor: color,
      eyeColor: eyes,
      skin,
      lead: false,
      modelProvider: provider ?? null,
      modelId: model,
      state: "idle",
      task: null,
      skills: agentSkills(false),
    };
  }

  private updateAgent(
    id: string,
    body: {
      name?: string;
      purpose?: string;
      instructions?: string;
      avatar?: string;
      faceShape?: FaceShape;
      faceColor?: string;
      eyeColor?: string;
      skin?: string | null;
      modelProvider?: string | null;
      modelId?: string | null;
    },
  ): Agent {
    const existing = this.agentRow(id);
    if (!existing) throw new Error("Agent not found.");
    const name = body.name === undefined ? existing.name : body.name.trim();
    if (!name) throw new Error("Name is required.");
    if (name.length > 60) throw new Error("Name must be 60 characters or fewer.");
    const duplicate = this.agentByName(name);
    if (duplicate && duplicate.id !== id) throw new Error(`An agent named ${name} already exists.`);
    const avatar = body.avatar === undefined
      ? existing.avatar
      : AVATARS.includes(body.avatar) ? body.avatar : existing.avatar;
    const shape = body.faceShape === undefined
      ? (existing.face_shape ?? "round")
      : faceShape(body.faceShape, existing.face_shape ?? "round");
    const color = body.faceColor === undefined
      ? (existing.face_color ?? DEFAULT_FACE_COLOR)
      : faceColor(body.faceColor, existing.face_color ?? DEFAULT_FACE_COLOR);
    const eyes = body.eyeColor === undefined
      ? (existing.eye_color ?? DEFAULT_EYE_COLOR)
      : faceColor(body.eyeColor, existing.eye_color ?? DEFAULT_EYE_COLOR);
    const skin = body.skin === undefined
      ? (existing.skin ?? null)
      : skinValue(body.skin, existing.skin ?? null);
    const modelProvider = body.modelProvider === undefined ? existing.model_provider : body.modelProvider;
    const modelId = body.modelId === undefined ? existing.model_id : body.modelId;
    if (modelProvider && modelId) {
      const found = this.sql<ModelRow>(
        `SELECT * FROM models WHERE provider_id = ? AND model_id = ?`,
        modelProvider,
        modelId,
      )[0];
      if (!found) throw new Error("That model is not available.");
    }
    const purpose = body.purpose === undefined ? existing.purpose : body.purpose.trim();
    const instructions = body.instructions === undefined ? existing.instructions : body.instructions;
    this.ctx.storage.sql.exec(
      `UPDATE agents SET name = ?, purpose = ?, instructions = ?, avatar = ?, face_shape = ?, face_color = ?, eye_color = ?, skin = ?, model_provider = ?, model_id = ?, updated_at = ? WHERE id = ?`,
      name,
      purpose,
      instructions,
      avatar,
      shape,
      color,
      eyes,
      skin,
      modelProvider,
      modelId,
      Date.now(),
      id,
    );
    this.changed(id);
    const tasks = this.tasks();
    const status = agentState(tasks, id);
    return {
      id,
      name,
      purpose,
      instructions,
      avatar,
      faceShape: shape,
      faceColor: color,
      eyeColor: eyes,
      skin,
      lead: existing.lead === 1,
      modelProvider,
      modelId,
      state: status.state,
      task: status.task,
      skills: agentSkills(existing.lead === 1),
    };
  }

  private async keysForModel(agent: AgentRow): Promise<{
    baseUrl: string;
    apiKey: string;
    modelId: string;
  }> {
    if (agent.model_provider && agent.model_id) {
      const provider = this.sql<ProviderRow>(
        `SELECT * FROM providers WHERE id = ?`,
        agent.model_provider,
      )[0];
      if (provider) {
        return {
          baseUrl: provider.base_url,
          apiKey: await openSecret(provider.sealed_key, this.env.KEY_ENCRYPTION_SECRET),
          modelId: agent.model_id,
        };
      }
    }
    const settings = this.settings();
    if (settings.models.defaultProvider && settings.models.defaultModel) {
      const provider = this.sql<ProviderRow>(
        `SELECT * FROM providers WHERE id = ?`,
        settings.models.defaultProvider,
      )[0];
      if (provider) {
        return {
          baseUrl: provider.base_url,
          apiKey: await openSecret(provider.sealed_key, this.env.KEY_ENCRYPTION_SECRET),
          modelId: settings.models.defaultModel,
        };
      }
    }
    if (this.env.MODEL_BASE_URL && this.env.MODEL_ID) {
      return {
        baseUrl: this.env.MODEL_BASE_URL,
        apiKey: this.env.MODEL_API_KEY ?? this.env.OPENROUTER_API_KEY ?? "local",
        modelId: this.env.MODEL_ID,
      };
    }
    if (this.env.OPENROUTER_API_KEY) {
      return {
        baseUrl: "https://openrouter.ai/api/v1",
        apiKey: this.env.OPENROUTER_API_KEY,
        modelId: this.env.MODEL_ID ?? "openai/gpt-4.1-mini",
      };
    }
    throw new Error("No model is configured. Open Settings → Models and connect a provider.");
  }

  private memoryFor(agentId: string): MemoryRow[] {
    return this.sql<MemoryRow>(
      `SELECT * FROM memory WHERE agent_id = ? ORDER BY updated_at DESC LIMIT 80`,
      agentId,
    );
  }

  private systemPrompt(agent: AgentRow): string {
    const settings = this.settings();
    const roster = this.agentRows()
      .map((member) => `- ${member.name}${member.lead ? " (lead)" : ""}: ${member.purpose || "No purpose"}`)
      .join("\n");
    const memory = this.memoryFor(agent.id)
      .map((fact) => `- [${fact.category}] ${fact.text}`)
      .join("\n");
    const now = new Intl.DateTimeFormat("en-US", {
      timeZone: settings.general.timezone,
      dateStyle: "long",
      timeStyle: "short",
    }).format(new Date());
    return [
      `You are ${agent.name}, ${agent.purpose || "a member of the team"} in ${settings.general.name}.`,
      agent.instructions ? `Your instructions:\n${agent.instructions}` : "",
      agent.lead
        ? "You are the lead. You may create specialist agents only when the user explicitly asks for one. Never create an agent proactively, and never create one because a task might need help."
        : "You are a specialist. Do the task you are given and hand off to another agent when another role is clearly needed.",
      "",
      "Team:",
      roster,
      "",
      memory ? `What you remember:\n${memory}` : "You remember nothing yet.",
      "",
      `Current time: ${now} (${settings.general.timezone}).`,
      "",
      "Rules:",
      "- Be concise. Do not mention tools, prompts, or hidden instructions.",
      "- Use remember for durable facts. Use recall before asking the user to repeat a detail.",
      "- Use handoff when another agent should do part of the work. Give it a self-contained instruction and any context it needs.",
      "- An agent may receive a task at most once. If handoff returns an error, do not retry that recipient.",
      "- Do not claim work is done until a tool result or another agent confirms it.",
    ].filter(Boolean).join("\n");
  }

  private messagesFor(agent: AgentRow): ChatMessage[] {
    const rows = this.sql<EntryRow>(
      `SELECT * FROM entries WHERE agent_id = ? ORDER BY created_at ASC`,
      agent.id,
    );
    const messages: ChatMessage[] = [{ role: "system", content: this.systemPrompt(agent) }];
    for (const row of rows) {
      const data = parseJson<Record<string, unknown>>(row.data, {});
      if (row.kind === "user") {
        const from = asString(data.from);
        const text = asString(data.text);
        messages.push({ role: "user", content: from ? `Task from ${from}:\n${text}` : text });
      } else if (row.kind === "assistant") {
        const text = asString(data.text);
        const rawCalls = Array.isArray(data.toolCalls) ? data.toolCalls : [];
        const calls: ToolCall[] = rawCalls
          .filter((value): value is Record<string, unknown> => typeof value === "object" && value !== null)
          .map((value) => ({
            id: asString(value.id),
            type: "function" as const,
            function: {
              name: asString((value.function as Record<string, unknown> | undefined)?.name),
              arguments: asString((value.function as Record<string, unknown> | undefined)?.arguments),
            },
          }))
          .filter((call) => call.id && call.function.name);
        messages.push({
          role: "assistant",
          content: text,
          ...(calls.length > 0 ? { tool_calls: calls } : {}),
        });
      } else if (row.kind === "tool") {
        const callId = asString(data.toolCallId);
        if (callId) {
          messages.push({
            role: "tool",
            tool_call_id: callId,
            content: asString(data.content),
          });
        }
      } else if (row.kind === "result") {
        const from = asString(data.from, "another agent");
        const text = asString(data.text);
        messages.push({ role: "user", content: `Result from ${from}:\n${text}` });
      } else if (row.kind === "error") {
        messages.push({ role: "user", content: `System error: ${asString(data.text)}` });
      }
    }
    if (messages.length > 60) {
      return [messages[0], ...messages.slice(messages.length - 59)];
    }
    return messages;
  }

  private toolDefinitions(agent: AgentRow): ToolDefinition[] {
    const definitions: ToolDefinition[] = [
      {
        type: "function",
        function: {
          name: "remember",
          description: "Store one durable fact that will help on later turns.",
          parameters: {
            type: "object",
            properties: {
              text: { type: "string", description: "The fact, stated plainly." },
              category: { type: "string", description: "Short category, for example preference." },
              confidence: { type: "number", minimum: 0, maximum: 1 },
            },
            required: ["text"],
          },
        },
      },
      {
        type: "function",
        function: {
          name: "recall",
          description: "Search the facts this agent has stored.",
          parameters: {
            type: "object",
            properties: { query: { type: "string" } },
            required: ["query"],
          },
        },
      },
      {
        type: "function",
        function: {
          name: "handoff",
          description:
            "Give a self-contained task to another agent. The recipient returns its result to this thread. A recipient can receive this task only once.",
          parameters: {
            type: "object",
            properties: {
              to: { type: "string", description: "The recipient agent's name." },
              instruction: { type: "string", description: "Exactly what the recipient should do." },
              context: { type: "string", description: "Background the recipient needs." },
            },
            required: ["to", "instruction"],
          },
        },
      },
    ];
    if (agent.lead === 1) {
      definitions.push({
        type: "function",
        function: {
          name: "create_agent",
          description:
            "Create a specialist agent. Call only when the user explicitly asks for a new agent. Never call it proactively.",
          parameters: {
            type: "object",
            properties: {
              name: { type: "string" },
              purpose: { type: "string" },
              instructions: { type: "string" },
              avatar: { type: "string", enum: AVATARS },
              faceShape: { type: "string", enum: FACE_SHAPES },
              faceColor: { type: "string", description: "Six-digit hex face color." },
              eyeColor: { type: "string", description: "Six-digit hex eye color." },
              model: { type: "string", description: "Optional model id from the configured catalog." },
            },
            required: ["name"],
          },
        },
      });
    }
    return definitions;
  }

  private async executeTool(
    task: TaskRow,
    agent: AgentRow,
    call: ToolCall,
  ): Promise<{ content: string; isError: boolean }> {
    let args: Record<string, unknown> = {};
    try {
      args = JSON.parse(call.function.arguments || "{}") as Record<string, unknown>;
    } catch {
      return toolError("The tool arguments were not valid JSON.");
    }

    if (call.function.name === "remember") {
      const text = asString(args.text).trim();
      if (!text) return toolError("Nothing to remember.");
      const category = asString(args.category, "general").trim() || "general";
      const confidence = Math.min(1, Math.max(0, asNumber(args.confidence, 0.7)));
      const now = Date.now();
      const existing = this.sql<MemoryRow>(
        `SELECT * FROM memory WHERE agent_id = ? AND lower(text) = lower(?)`,
        agent.id,
        text,
      )[0];
      if (existing) {
        this.ctx.storage.sql.exec(
          `UPDATE memory SET category = ?, confidence = ?, updated_at = ? WHERE id = ?`,
          category,
          Math.max(existing.confidence, confidence),
          now,
          existing.id,
        );
      } else {
        this.ctx.storage.sql.exec(
          `INSERT INTO memory (id, agent_id, text, category, confidence, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          crypto.randomUUID(),
          agent.id,
          text,
          category,
          confidence,
          now,
          now,
        );
      }
      this.changed(agent.id);
      return { content: `Remembered: ${text}`, isError: false };
    }

    if (call.function.name === "recall") {
      const query = asString(args.query).trim().toLowerCase();
      if (!query) return toolError("No query given.");
      const facts = this.sql<MemoryRow>(
        `SELECT * FROM memory WHERE agent_id = ? ORDER BY updated_at DESC LIMIT 80`,
        agent.id,
      ).filter((fact) => `${fact.category} ${fact.text}`.toLowerCase().includes(query));
      if (facts.length === 0) return { content: "Nothing matches that in memory.", isError: false };
      return {
        content: facts.map((fact) => `- [${fact.category}] ${fact.text}`).join("\n"),
        isError: false,
      };
    }

    if (call.function.name === "create_agent") {
      if (agent.lead !== 1) return toolError("Only the lead can create agents.");
      const explicit = /(?:^|\b)(create|make|add|spawn|build|set up)\b[\s\S]{0,60}\b(agent|bot|specialist)\b/i.test(task.instruction)
        || /\bnew agent\b/i.test(task.instruction);
      if (!explicit) {
        return toolError("Only create an agent when the user explicitly asks for a new agent.");
      }
      const name = asString(args.name).trim();
      if (!name) return toolError("A name is required.");
      if (this.agentByName(name)) return toolError(`An agent named ${name} already exists.`);
      const avatar = AVATARS.includes(asString(args.avatar)) ? asString(args.avatar) : "teal";
      const shape = faceShape(args.faceShape, "round");
      const color = faceColor(args.faceColor, DEFAULT_FACE_COLOR);
      const eyes = faceColor(args.eyeColor, DEFAULT_EYE_COLOR);
      const skin = skinValue(args.skin, null);
      const now = Date.now();
      const settings = this.settings();
      const requestedModel = asString(args.model).trim();
      let modelProvider = settings.models.defaultProvider;
      let modelId = settings.models.defaultModel ?? this.env.MODEL_ID ?? null;
      if (requestedModel) {
        const found = this.sql<ModelRow>(
          `SELECT * FROM models WHERE model_id = ? LIMIT 1`,
          requestedModel,
        )[0];
        if (found) {
          modelProvider = found.provider_id;
          modelId = found.model_id;
        }
      }
      this.ctx.storage.sql.exec(
        `INSERT INTO agents (id, name, purpose, instructions, avatar, face_shape, face_color, eye_color, skin, lead, model_provider, model_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`,
        crypto.randomUUID(),
        name,
        asString(args.purpose).trim(),
        asString(args.instructions).trim(),
        avatar,
        shape,
        color,
        eyes,
        skin,
        modelProvider,
        modelId,
        now,
        now,
      );
      this.changed();
      return { content: `Created ${name}. Its thread is ready.`, isError: false };
    }

    if (call.function.name === "handoff") {
      const to = asString(args.to).trim();
      const instruction = asString(args.instruction).trim();
      if (!to || !instruction) return toolError("A recipient and instruction are required.");
      const recipient = this.agentByName(to);
      if (!recipient) {
        const names = this.agentRows().map((member) => member.name).join(", ");
        return toolError(`No agent named ${to}. Available agents: ${names}.`);
      }
      if (recipient.id === agent.id) return toolError("An agent cannot hand a task to itself.");
      const root = this.sql<TaskRow>(`SELECT * FROM tasks WHERE id = ?`, task.root_task_id)[0];
      if (!root) return toolError("The task is missing.");
      if (root.stop === 1) return toolError("This chain was stopped. No new handoffs are allowed.");
      const visited = parseJson<string[]>(task.visited, []);
      if (visited.includes(recipient.id)) {
        return toolError(`${recipient.name} already received this task. A task can visit each agent once.`);
      }
      const child = this.createTask({
        rootTaskId: task.root_task_id,
        parentTaskId: task.id,
        originAgentId: task.origin_agent_id,
        callerAgentId: agent.id,
        recipientAgentId: recipient.id,
        instruction,
        context: asString(args.context),
        visited: [...visited, recipient.id],
      });
      this.addEntry(agent.id, "handoff", {
        taskId: child.id,
        toAgentId: recipient.id,
        toName: recipient.name,
        instruction,
        status: "queued",
      });
      this.addEntry(recipient.id, "user", {
        text: instruction,
        from: agent.name,
        taskId: child.id,
        context: asString(args.context),
      });
      return { content: `Handed off to ${recipient.name}.`, isError: false };
    }

    return toolError(`Unknown tool: ${call.function.name}`);
  }

  private async finishTask(task: TaskRow, result: string, error?: string): Promise<void> {
    const current = this.sql<TaskRow>(`SELECT * FROM tasks WHERE id = ?`, task.id)[0];
    if (!current) return;
    const stopped = current.stop === 1;
    const status: Task["status"] = stopped ? "stopped" : error ? "failed" : "done";
    this.ctx.storage.sql.exec(
      `UPDATE tasks SET status = ?, result = ?, error = ?, updated_at = ? WHERE id = ?`,
      status,
      result,
      error ?? null,
      Date.now(),
      task.id,
    );
    if (status === "failed") {
      this.addEntry(task.recipient_agent_id, "error", {
        text: error ?? "The task failed.",
        taskId: task.id,
      });
    }
    if (current.caller_agent_id && status !== "stopped") {
      const recipient = this.agentRow(task.recipient_agent_id);
      this.addEntry(current.caller_agent_id, "result", {
        taskId: task.id,
        from: recipient?.name ?? "agent",
        fromAgentId: task.recipient_agent_id,
        text: error ? `Task failed: ${error}` : result,
        error: status === "failed",
      });
    }
    this.changed(task.recipient_agent_id);
    await this.schedule();
  }

  private async runTask(task: TaskRow): Promise<void> {
    const agent = this.agentRow(task.recipient_agent_id);
    if (!agent) {
      await this.finishTask(task, "", "The recipient agent no longer exists.");
      return;
    }
    let messages = this.messagesFor(agent);
    const tools = this.toolDefinitions(agent);
    let lastText = "";

    try {
      for (let turn = 0; turn < 20; turn += 1) {
        const current = this.sql<TaskRow>(`SELECT * FROM tasks WHERE id = ?`, task.id)[0];
        if (!current) return;
        if (current.stop === 1) {
          await this.finishTask(task, lastText);
          return;
        }
        const target = await this.keysForModel(agent);
        const streamed = await streamChat(
          target,
          messages,
          tools,
          (delta) => {
            this.broadcast({ type: "delta", agentId: agent.id, text: delta, taskId: task.id });
          },
          (text) => {
            this.broadcast({ type: "reasoning", agentId: agent.id, text, taskId: task.id });
          },
          (call) => {
            this.broadcast({
              type: "tool-delta",
              agentId: agent.id,
              taskId: task.id,
              id: call.id,
              name: call.function.name,
              arguments: call.function.arguments,
            });
          },
        );
        lastText = streamed.text;
        if (streamed.reasoning) {
          this.addEntry(agent.id, "reasoning", { text: streamed.reasoning, taskId: task.id });
        }
        const calls = streamed.toolCalls;
        if (streamed.text || calls.length > 0) {
          this.addEntry(agent.id, "assistant", {
            text: streamed.text,
            toolCalls: calls,
          });
          messages.push({
            role: "assistant",
            content: streamed.text,
            ...(calls.length > 0 ? { tool_calls: calls } : {}),
          });
        }
        if (calls.length === 0) {
          await this.finishTask(task, streamed.text);
          return;
        }
        for (const call of calls) {
          this.broadcast({
            type: "tool-start",
            agentId: agent.id,
            taskId: task.id,
            id: call.id,
            name: call.function.name,
            arguments: call.function.arguments,
          });
          const outcome = await this.executeTool(task, agent, call);
          this.broadcast({
            type: "tool-end",
            agentId: agent.id,
            taskId: task.id,
            id: call.id,
            name: call.function.name,
            arguments: call.function.arguments,
            content: outcome.content,
            isError: outcome.isError,
          });
          this.addEntry(agent.id, "tool", {
            taskId: task.id,
            toolCallId: call.id,
            name: call.function.name,
            arguments: call.function.arguments,
            content: outcome.content,
            isError: outcome.isError,
          });
          messages.push({ role: "tool", tool_call_id: call.id, content: outcome.content });
        }
      }
      await this.finishTask(task, lastText, "The agent reached its tool-round limit.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "The model request failed.";
      await this.finishTask(task, lastText, message);
    }
  }

  private async processQueue(): Promise<void> {
    if (this.processing) return;
    this.processing = true;
    try {
      while (true) {
        const queued = this.sql<TaskRow>(
          `SELECT * FROM tasks WHERE status = 'queued' ORDER BY created_at ASC LIMIT 100`,
        ).filter((task) => !this.runningAgents.has(task.recipient_agent_id));
        if (queued.length === 0) break;
        const selected: TaskRow[] = [];
        const seen = new Set<string>();
        for (const task of queued) {
          if (seen.has(task.recipient_agent_id)) continue;
          seen.add(task.recipient_agent_id);
          selected.push(task);
        }
        await Promise.all(
          selected.map(async (task) => {
            const updated = this.sql<TaskRow>(
              `UPDATE tasks SET status = 'running', updated_at = ? WHERE id = ? AND status = 'queued' RETURNING *`,
              Date.now(),
              task.id,
            )[0];
            if (!updated) return;
            this.runningAgents.add(updated.recipient_agent_id);
            this.changed(updated.recipient_agent_id);
            try {
              await this.runTask(updated);
            } finally {
              this.runningAgents.delete(updated.recipient_agent_id);
              this.changed(updated.recipient_agent_id);
            }
          }),
        );
      }
    } finally {
      this.processing = false;
      await this.schedule();
    }
  }

  private streamResponse(request: Request): Response {
    const stream = new ReadableStream<Uint8Array>({
      start: (controller) => {
        this.subscribers.add(controller);
        controller.enqueue(textEncoder.encode(`retry: 1000\n: connected\n\n`));
        const heartbeat = setInterval(() => {
          try {
            controller.enqueue(textEncoder.encode(`: ping\n\n`));
          } catch {
            clearInterval(heartbeat);
          }
        }, 20_000);
        request.signal.addEventListener("abort", () => {
          clearInterval(heartbeat);
          this.subscribers.delete(controller);
          try {
            controller.close();
          } catch {
            // Already closed.
          }
        });
      },
      cancel: (controller) => {
        this.subscribers.delete(controller);
      },
    });
    return new Response(stream, {
      headers: {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-cache, no-store, no-transform",
        "x-accel-buffering": "no",
        connection: "keep-alive",
      },
    });
  }

  private providerRow(id: string): ProviderRow | null {
    return this.sql<ProviderRow>(`SELECT * FROM providers WHERE id = ?`, id)[0] ?? null;
  }

  private async providerKey(id: string, incoming: string): Promise<string> {
    if (incoming.trim()) return incoming.trim();
    const existing = this.providerRow(id);
    if (!existing) throw new Error("API key required.");
    return openSecret(existing.sealed_key, this.env.KEY_ENCRYPTION_SECRET);
  }

  private async saveProvider(
    id: string,
    body: { baseUrl?: string; key?: string },
  ): Promise<{ provider: Provider; models: ModelInfo[] }> {
    if (id !== "openrouter" && id !== "custom") throw new Error("Unknown provider.");
    const baseUrl = id === "openrouter"
      ? "https://openrouter.ai/api/v1"
      : (body.baseUrl ?? "").trim();
    if (id === "custom") {
      let parsed: URL;
      try {
        parsed = new URL(baseUrl);
      } catch {
        throw new Error("Base URL must be a valid http(s) URL.");
      }
      if (!["http:", "https:"].includes(parsed.protocol)) {
        throw new Error("Base URL must be http or https.");
      }
    }
    const apiKey = await this.providerKey(id, body.key ?? "");
    if (id === "custom") {
      const models = await listModels(baseUrl, apiKey);
      if (models.length === 0) throw new Error("The endpoint returned no models.");
    }
    await testProvider(id, baseUrl, apiKey);
    const models = await listModels(
      id === "openrouter" ? "https://openrouter.ai/api/v1" : baseUrl,
      apiKey,
    );
    if (models.length === 0) throw new Error("The endpoint returned no models.");
    const sealed = await sealSecret(apiKey, this.env.KEY_ENCRYPTION_SECRET);
    const now = Date.now();
    this.ctx.storage.sql.exec(
      `INSERT INTO providers (id, base_url, sealed_key, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET base_url = excluded.base_url, sealed_key = excluded.sealed_key, updated_at = excluded.updated_at`,
      id,
      baseUrl,
      sealed,
      now,
    );
    this.ctx.storage.sql.exec(`DELETE FROM models WHERE provider_id = ?`, id);
    for (const model of models) {
      this.ctx.storage.sql.exec(
        `INSERT INTO models (provider_id, model_id, name, context_window) VALUES (?, ?, ?, ?)`,
        id,
        model.id,
        model.name,
        model.contextWindow,
      );
    }
    const settings = this.settings();
    let defaultProvider = settings.models.defaultProvider;
    let defaultModel = settings.models.defaultModel;
    if (!defaultProvider || !defaultModel) {
      defaultProvider = id;
      defaultModel = models[0]!.id;
    }
    this.ctx.storage.sql.exec(
      `INSERT INTO settings (key, value) VALUES ('models', ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      JSON.stringify({ defaultProvider, defaultModel }),
    );
    this.changed();
    return {
      provider: {
        id: id as Provider["id"],
        baseUrl,
        hasKey: true,
        connected: true,
        updatedAt: now,
      },
      models: models.map((model) => ({
        providerId: id,
        id: model.id,
        name: model.name,
        contextWindow: model.contextWindow,
      })),
    };
  }

  private async testSavedProvider(
    id: string,
    body: { baseUrl?: string; key?: string },
  ): Promise<{ ok: boolean; error?: string }> {
    try {
      const baseUrl = id === "openrouter"
        ? "https://openrouter.ai/api/v1"
        : (body.baseUrl ?? "").trim();
      if (!baseUrl) throw new Error("Base URL is required.");
      const apiKey = await this.providerKey(id, body.key ?? "");
      await testProvider(id, baseUrl, apiKey);
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "Connection failed." };
    }
  }

  private async setDefaultModel(providerId: string, modelId: string): Promise<void> {
    const model = this.sql<ModelRow>(
      `SELECT * FROM models WHERE provider_id = ? AND model_id = ?`,
      providerId,
      modelId,
    )[0];
    if (!model) throw new Error("That model is not in a connected provider's catalog.");
    const settings = this.settings();
    settings.models = { defaultProvider: providerId, defaultModel: modelId };
    this.ctx.storage.sql.exec(
      `INSERT INTO settings (key, value) VALUES ('models', ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      JSON.stringify(settings.models),
    );
    this.changed();
  }

  private updateMemory(
    id: string,
    body: { text?: string; category?: string; confidence?: number },
  ): MemoryFact {
    const existing = this.sql<MemoryRow>(`SELECT * FROM memory WHERE id = ?`, id)[0];
    if (!existing) throw new Error("Fact not found.");
    const text = body.text === undefined ? existing.text : body.text.trim();
    if (!text) throw new Error("Fact text is required.");
    const category = body.category === undefined ? existing.category : body.category.trim() || "general";
    const confidence = body.confidence === undefined
      ? existing.confidence
      : Math.min(1, Math.max(0, body.confidence));
    const updatedAt = Date.now();
    this.ctx.storage.sql.exec(
      `UPDATE memory SET text = ?, category = ?, confidence = ?, updated_at = ? WHERE id = ?`,
      text,
      category,
      confidence,
      updatedAt,
      id,
    );
    this.changed(existing.agent_id);
    return {
      id,
      agentId: existing.agent_id,
      text,
      category,
      confidence,
      createdAt: existing.created_at,
      updatedAt,
    };
  }

  private deleteMemory(id: string): void {
    const existing = this.sql<MemoryRow>(`SELECT * FROM memory WHERE id = ?`, id)[0];
    if (!existing) throw new Error("Fact not found.");
    this.ctx.storage.sql.exec(`DELETE FROM memory WHERE id = ?`, id);
    this.changed(existing.agent_id);
  }

  private updateGeneral(body: {
    name?: string;
    timezone?: string;
    startPage?: "lead" | "last" | "settings";
    reduceMotion?: boolean;
  }): AppSettings["general"] {
    const current = this.settings();
    const name = (body.name ?? current.general.name).trim();
    if (!name) throw new Error("App name is required.");
    if (name.length > 40) throw new Error("App name must be 40 characters or fewer.");
    const timezone = body.timezone ?? current.general.timezone;
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: timezone });
    } catch {
      throw new Error("Timezone is not valid.");
    }
    const startPage = body.startPage ?? current.general.startPage;
    if (!["lead", "last", "settings"].includes(startPage)) throw new Error("Start page is not valid.");
    const reduceMotion = body.reduceMotion ?? current.general.reduceMotion;
    const general = { name, timezone, startPage, reduceMotion };
    this.ctx.storage.sql.exec(
      `INSERT INTO settings (key, value) VALUES ('general', ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      JSON.stringify(general),
    );
    this.changed();
    return general;
  }

  private updateAppearance(body: {
    mode?: "light" | "dark" | "system";
    family?: string;
  }): AppSettings["appearance"] {
    const current = this.settings();
    const mode = body.mode ?? current.appearance.mode;
    if (!["light", "dark", "system"].includes(mode)) throw new Error("Mode is not valid.");
    const family = body.family ?? current.appearance.family;
    if (!FAMILIES.includes(family)) throw new Error("Theme family is not valid.");
    const appearance = { mode, family };
    this.ctx.storage.sql.exec(
      `INSERT INTO settings (key, value) VALUES ('appearance', ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      JSON.stringify(appearance),
    );
    this.changed();
    return appearance;
  }

  private resetAll(): void {
    for (const table of ["entries", "memory", "tasks", "providers", "models", "settings", "agents"]) {
      this.ctx.storage.sql.exec(`DELETE FROM ${table}`);
    }
    this.lastEntryAt = 0;
    this.seed();
    this.changed();
  }

  private async stopChain(rootTaskId: string): Promise<void> {
    const now = Date.now();
    this.sql(
      `UPDATE tasks SET stop = 1, updated_at = ? WHERE root_task_id = ?`,
      now,
      rootTaskId,
    );
    this.sql(
      `UPDATE tasks SET status = 'stopped', updated_at = ? WHERE root_task_id = ? AND status = 'queued'`,
      now,
      rootTaskId,
    );
    this.changed();
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/test/reset" && request.method === "POST") {
      this.resetAll();
      return this.json({ ok: true });
    }
    if (url.pathname === "/state" && request.method === "GET") {
      return this.json(this.state(url.searchParams.get("agent") ?? undefined));
    }
    if (url.pathname === "/stream" && request.method === "GET") {
      return this.streamResponse(request);
    }
    if (url.pathname === "/messages" && request.method === "POST") {
      const body = (await request.json()) as { agentId?: string; text?: string };
      if (!body.agentId || typeof body.text !== "string") {
        return this.json({ error: "agentId and text are required" }, 400);
      }
      const result = await this.sendMessage(body.agentId, body.text);
      return this.json(result, 202);
    }
    const stop = url.pathname.match(/^\/chains\/([^/]+)\/stop$/);
    if (stop && request.method === "POST") {
      await this.stopChain(decodeURIComponent(stop[1]!));
      return this.json({ ok: true });
    }
    const providerTest = url.pathname.match(/^\/providers\/([^/]+)\/test$/);
    if (providerTest && request.method === "POST") {
      const body = (await request.json().catch(() => ({}))) as { baseUrl?: string; key?: string };
      const result = await this.testSavedProvider(providerTest[1]!, body);
      return this.json(result, result.ok ? 200 : 400);
    }
    const providerSave = url.pathname.match(/^\/providers\/([^/]+)$/);
    if (providerSave && request.method === "PUT") {
      try {
        const body = (await request.json().catch(() => ({}))) as { baseUrl?: string; key?: string };
        const result = await this.saveProvider(providerSave[1]!, body);
        return this.json(result);
      } catch (error) {
        return this.json({ error: error instanceof Error ? error.message : "Save failed." }, 400);
      }
    }
    const agentUpdate = url.pathname.match(/^\/agents\/([^/]+)$/);
    if (agentUpdate && request.method === "PATCH") {
      try {
        const body = (await request.json()) as {
          name?: string;
          purpose?: string;
          instructions?: string;
          avatar?: string;
          modelProvider?: string | null;
          modelId?: string | null;
        };
        return this.json({ agent: this.updateAgent(decodeURIComponent(agentUpdate[1]!), body) });
      } catch (error) {
        return this.json({ error: error instanceof Error ? error.message : "Update failed." }, 400);
      }
    }
    if (url.pathname === "/agents" && request.method === "POST") {
      try {
        const body = (await request.json()) as {
          name?: string;
          purpose?: string;
          instructions?: string;
          avatar?: string;
          modelProvider?: string | null;
          modelId?: string | null;
        };
        return this.json({ agent: this.createAgent(body) }, 201);
      } catch (error) {
        return this.json({ error: error instanceof Error ? error.message : "Agent creation failed." }, 400);
      }
    }
    const memoryUpdate = url.pathname.match(/^\/memory\/([^/]+)$/);
    if (memoryUpdate && request.method === "PATCH") {
      try {
        const body = (await request.json()) as { text?: string; category?: string; confidence?: number };
        return this.json({ fact: this.updateMemory(decodeURIComponent(memoryUpdate[1]!), body) });
      } catch (error) {
        return this.json({ error: error instanceof Error ? error.message : "Update failed." }, 400);
      }
    }
    if (memoryUpdate && request.method === "DELETE") {
      try {
        this.deleteMemory(decodeURIComponent(memoryUpdate[1]!));
        return this.json({ ok: true });
      } catch (error) {
        return this.json({ error: error instanceof Error ? error.message : "Delete failed." }, 400);
      }
    }
    if (url.pathname === "/settings/appearance" && request.method === "PUT") {
      try {
        const body = (await request.json()) as { mode?: "light" | "dark" | "system"; family?: string };
        return this.json({ appearance: this.updateAppearance(body) });
      } catch (error) {
        return this.json({ error: error instanceof Error ? error.message : "Save failed." }, 400);
      }
    }
    if (url.pathname === "/settings/general" && request.method === "PUT") {
      try {
        const body = (await request.json()) as {
          name?: string;
          timezone?: string;
          startPage?: "lead" | "last" | "settings";
          reduceMotion?: boolean;
        };
        return this.json({ general: this.updateGeneral(body) });
      } catch (error) {
        return this.json({ error: error instanceof Error ? error.message : "Save failed." }, 400);
      }
    }
    if (url.pathname === "/models/default" && request.method === "PUT") {
      try {
        const body = (await request.json()) as { providerId?: string; modelId?: string };
        if (!body.providerId || !body.modelId) throw new Error("providerId and modelId are required.");
        await this.setDefaultModel(body.providerId, body.modelId);
        return this.json({ ok: true });
      } catch (error) {
        return this.json({ error: error instanceof Error ? error.message : "Save failed." }, 400);
      }
    }
    return this.json({ error: "not_found" }, 404);
  }

  async alarm(): Promise<void> {
    await this.processQueue();
  }
}
