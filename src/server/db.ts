import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { resolve } from "node:path";
import type {
  Agent,
  AgentSkill,
  AgentState,
  AppSettings,
  FaceShape,
  MemoryFact,
  ModelInfo,
  Provider,
  ReasoningLevel,
  Task,
} from "../shared/types.ts";
import { AVATARS, FACE_SHAPES, randomAppearance } from "../shared/appearance.ts";
import { modelCapabilities } from "../shared/model-capabilities.ts";
import { getBuiltinProvider, isBuiltinProvider } from "./providers.ts";

export type AgentRow = {
  id: string;
  name: string;
  purpose: string;
  instructions: string;
  avatar: string;
  face_shape: FaceShape;
  face_color: string;
  eye_color: string;
  skin: string | null;
  reasoning: ReasoningLevel;
  lead: number;
  model_provider: string | null;
  model_id: string | null;
  created_at: number;
  updated_at: number;
};

export type TaskRow = {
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
  submission_id: string | null;
  pi_task_id: string | null;
  created_at: number;
  updated_at: number;
};

export type ProviderRow = {
  id: string;
  name: string;
  base_url: string;
  sealed_key: string;
  updated_at: number;
};

export type ModelRow = {
  provider_id: string;
  model_id: string;
  name: string;
  context_window: number | null;
  reasoning: number | null;
  efforts: string | null;
};

export type MemoryRow = {
  id: string;
  agent_id: string;
  text: string;
  category: string;
  confidence: number;
  created_at: number;
  updated_at: number;
};

const REASONING_LEVELS: ReasoningLevel[] = ["auto", "off", "minimal", "low", "medium", "high", "xhigh", "max"];
const FAMILIES = ["pi", "catppuccin", "tokyo", "nord", "gruvbox", "rose", "kanagawa", "solarized", "dracula", "everforest", "ayu", "onedark"];

const SKILLS: AgentSkill[] = [
  { name: "remember", description: "Store one durable fact for later turns." },
  { name: "recall", description: "Search the facts this agent has stored." },
  { name: "handoff", description: "Give a self-contained task to another agent and return its result." },
  { name: "list_agents", description: "List the agent team and each role." },
  { name: "bash", description: "Run a shell command in this agent's workspace." },
  { name: "read", description: "Read a file from this agent's workspace." },
  { name: "write", description: "Write a file in this agent's workspace." },
  { name: "edit", description: "Replace text in a workspace file." },
  { name: "fetch_url", description: "Fetch a web page as text." },
  { name: "web_search", description: "Search the web." },
];
const LEAD_SKILL: AgentSkill = {
  name: "create_agent",
  description: "Create a specialist agent when the user explicitly asks for one.",
  leadOnly: true,
};

function detectSystemTimezone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz) {
      new Intl.DateTimeFormat("en-US", { timeZone: tz });
      return tz;
    }
  } catch {
    // Fall back to UTC if system timezone cannot be resolved.
  }
  return "UTC";
}

const DEFAULT_SETTINGS: AppSettings = {
  general: { name: "PiKo", timezone: detectSystemTimezone(), startPage: "last", reduceMotion: false },
  appearance: { mode: "dark", family: "pi" },
  models: { defaultProvider: null, defaultModel: null },
};

export const LEAD_ID = "pi";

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

function reasoningLevel(value: unknown, fallback: ReasoningLevel): ReasoningLevel {
  return typeof value === "string" && REASONING_LEVELS.includes(value as ReasoningLevel)
    ? (value as ReasoningLevel)
    : fallback;
}

function skinValue(value: unknown, fallback: string | null): string | null {
  if (value === null) return null;
  return typeof value === "string" && /^\d{3,4}$/.test(value) ? value : fallback;
}

function parseJson<T>(value: string | null, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export class AppDatabase {
  readonly path: string;
  readonly db: DatabaseSync;
  #statements = new Map<string, ReturnType<DatabaseSync["prepare"]>>();

  constructor(dataDir: string) {
    this.path = resolve(dataDir, "app.sqlite");
    this.db = new DatabaseSync(this.path);
    this.db.exec("PRAGMA journal_mode = WAL");
    this.db.exec("PRAGMA synchronous = NORMAL");
    this.db.exec("PRAGMA foreign_keys = ON");
    this.migrate();
  }

  #statement(sql: string): ReturnType<DatabaseSync["prepare"]> {
    const found = this.#statements.get(sql);
    if (found) return found;
    const statement = this.db.prepare(sql);
    this.#statements.set(sql, statement);
    return statement;
  }

  #all<T>(sql: string, ...params: SQLInputValue[]): T[] {
    return this.#statement(sql).all(...params) as T[];
  }

  #get<T>(sql: string, ...params: SQLInputValue[]): T | undefined {
    return this.#statement(sql).get(...params) as T | undefined;
  }

  #run(sql: string, ...params: SQLInputValue[]): void {
    this.#statement(sql).run(...params);
  }

  migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS agents (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        purpose TEXT NOT NULL DEFAULT '',
        instructions TEXT NOT NULL DEFAULT '',
        avatar TEXT NOT NULL DEFAULT 'amber',
        face_shape TEXT NOT NULL DEFAULT 'round',
        face_color TEXT NOT NULL DEFAULT '#e7a23c',
        eye_color TEXT NOT NULL DEFAULT '#0b0b0b',
        skin TEXT,
        reasoning TEXT NOT NULL DEFAULT 'auto',
        lead INTEGER NOT NULL DEFAULT 0,
        model_provider TEXT,
        model_id TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS memory (
        id TEXT PRIMARY KEY,
        agent_id TEXT NOT NULL,
        text TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'general',
        confidence REAL NOT NULL DEFAULT 0.7,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS memory_agent ON memory(agent_id);
      CREATE TABLE IF NOT EXISTS tasks (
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
        submission_id TEXT,
        pi_task_id TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS tasks_status ON tasks(status, created_at);
      CREATE INDEX IF NOT EXISTS tasks_agent ON tasks(recipient_agent_id, status);
      CREATE UNIQUE INDEX IF NOT EXISTS tasks_root_recipient ON tasks(root_task_id, recipient_agent_id);
      CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS providers (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        base_url TEXT NOT NULL,
        sealed_key TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS models (
        provider_id TEXT NOT NULL,
        model_id TEXT NOT NULL,
        name TEXT NOT NULL,
        context_window INTEGER,
        reasoning INTEGER,
        efforts TEXT,
        PRIMARY KEY (provider_id, model_id)
      );
      CREATE TABLE IF NOT EXISTS agent_sessions (
        agent_id TEXT PRIMARY KEY,
        conversation_id INTEGER NOT NULL UNIQUE,
        created_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    `);
    if (!this.#get<{ value: string }>("SELECT value FROM meta WHERE key = ?", "reasoning_auto_default")) {
      this.#run("UPDATE agents SET reasoning = 'auto' WHERE reasoning = 'off'");
      this.#run("INSERT INTO meta (key, value) VALUES (?, ?)", "reasoning_auto_default", "1");
    }
    for (const statement of [
      "ALTER TABLE agents ADD COLUMN face_shape TEXT NOT NULL DEFAULT 'round'",
      "ALTER TABLE agents ADD COLUMN face_color TEXT NOT NULL DEFAULT '#e7a23c'",
      "ALTER TABLE agents ADD COLUMN eye_color TEXT NOT NULL DEFAULT '#0b0b0b'",
      "ALTER TABLE agents ADD COLUMN skin TEXT",
      "ALTER TABLE agents ADD COLUMN reasoning TEXT NOT NULL DEFAULT 'auto'",
      "ALTER TABLE providers ADD COLUMN name TEXT NOT NULL DEFAULT 'Custom'",
      "ALTER TABLE models ADD COLUMN reasoning INTEGER",
      "ALTER TABLE models ADD COLUMN efforts TEXT",
      "ALTER TABLE tasks ADD COLUMN submission_id TEXT",
      "ALTER TABLE tasks ADD COLUMN pi_task_id TEXT",
    ]) {
      try {
        this.db.exec(statement);
      } catch {
        // Column already exists.
      }
    }
  }

  seed(): void {
    const now = Date.now();
    this.#run(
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
      const seededValue = key === "general"
        ? { ...DEFAULT_SETTINGS.general, timezone: detectSystemTimezone() }
        : value;
      this.#run("INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)", key, JSON.stringify(seededValue));
    }
    const general = this.#get<{ value: string }>("SELECT value FROM settings WHERE key = ?", "general");
    if (general) {
      const value = parseJson<AppSettings["general"]>(general.value, DEFAULT_SETTINGS.general);
      if (value.name !== "PiKo" || value.startPage !== "last") {
        this.#run(
          "UPDATE settings SET value = ? WHERE key = ?",
          JSON.stringify({ ...value, name: "PiKo", startPage: "last" }),
          "general",
        );
      }
    }
  }

  reset(): void {
    this.db.exec("BEGIN");
    try {
      for (const table of ["memory", "tasks", "providers", "models", "settings", "agents", "agent_sessions", "meta"]) {
        this.db.exec(`DELETE FROM ${table}`);
      }
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
    this.#statements.clear();
    this.seed();
  }

  close(): void {
    this.#statements.clear();
    this.db.close();
  }

  settings(): AppSettings {
    const rows = this.#all<{ key: string; value: string }>("SELECT key, value FROM settings");
    const map = new Map(rows.map((row) => [row.key, row.value]));
    const general = parseJson(map.get("general") ?? null, DEFAULT_SETTINGS.general);
    const systemTz = detectSystemTimezone();
    const effectiveTz = !this.meta("timezone_customized") && general.timezone === "UTC" && systemTz !== "UTC"
      ? systemTz
      : general.timezone;
    return {
      general: { ...general, name: "PiKo", timezone: effectiveTz, startPage: "last" },
      appearance: parseJson(map.get("appearance") ?? null, DEFAULT_SETTINGS.appearance),
      models: parseJson(map.get("models") ?? null, DEFAULT_SETTINGS.models),
    };
  }

  saveSetting(key: "general" | "appearance" | "models", value: unknown): void {
    this.#run(
      "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      key,
      JSON.stringify(value),
    );
  }

  agentRows(): AgentRow[] {
    return this.#all<AgentRow>("SELECT * FROM agents ORDER BY lead DESC, created_at ASC");
  }

  agentRow(id: string): AgentRow | null {
    return this.#get<AgentRow>("SELECT * FROM agents WHERE id = ?", id) ?? null;
  }

  agentByName(name: string): AgentRow | null {
    return this.#get<AgentRow>(
      "SELECT * FROM agents WHERE lower(name) = lower(?) ORDER BY lead DESC LIMIT 1",
      name.trim(),
    ) ?? null;
  }

  agentFromRow(row: AgentRow, status: { state: AgentState; task: string | null }): Agent {
    return {
      id: row.id,
      name: row.name,
      purpose: row.purpose,
      instructions: row.instructions,
      avatar: row.avatar,
      faceShape: row.face_shape ?? "round",
      faceColor: row.face_color ?? "#e7a23c",
      eyeColor: row.eye_color ?? "#0b0b0b",
      skin: row.skin ?? null,
      reasoning: reasoningLevel(row.reasoning, "auto"),
      lead: row.lead === 1,
      modelProvider: row.model_provider,
      modelId: row.model_id,
      state: status.state,
      task: status.task,
      skills: agentSkills(row.lead === 1),
    };
  }

  createAgent(body: {
    name?: string;
    purpose?: string;
    instructions?: string;
    avatar?: string;
    faceShape?: FaceShape;
    faceColor?: string;
    eyeColor?: string;
    skin?: string | null;
    reasoning?: ReasoningLevel;
    modelProvider?: string | null;
    modelId?: string | null;
  }): AgentRow {
    const name = (body.name ?? "").trim();
    if (!name) throw new Error("Name is required.");
    if (name.length > 60) throw new Error("Name must be 60 characters or fewer.");
    if (this.agentByName(name)) throw new Error(`An agent named ${name} already exists.`);
    const settings = this.settings();
    const provider = body.modelProvider || settings.models.defaultProvider;
    const model = body.modelId || settings.models.defaultModel || null;
    if (provider && model && !this.model(provider, model)) throw new Error("That model is not available.");
    const now = Date.now();
    const id = crypto.randomUUID();
    const lead = this.agentRow(LEAD_ID);
    const fallback = randomAppearance(lead
      ? {
          avatar: lead.avatar,
          faceShape: lead.face_shape,
          faceColor: lead.face_color,
          eyeColor: lead.eye_color,
          skin: lead.skin,
        }
      : undefined);
    const avatar = AVATARS.includes(body.avatar ?? "") ? body.avatar! : fallback.avatar;
    let shape = body.faceShape === undefined ? fallback.faceShape : faceShape(body.faceShape, fallback.faceShape);
    const color = body.faceColor === undefined ? fallback.faceColor : faceColor(body.faceColor, fallback.faceColor);
    const eyes = body.eyeColor === undefined ? fallback.eyeColor : faceColor(body.eyeColor, fallback.eyeColor);
    const skin = body.skin === undefined ? fallback.skin : skinValue(body.skin, fallback.skin);
    if (lead
      && avatar === lead.avatar
      && shape === lead.face_shape
      && color === lead.face_color
      && eyes === lead.eye_color
      && skin === lead.skin) {
      const alt = FACE_SHAPES.find((value) => value !== shape) ?? shape;
      shape = alt;
    }
    const reasoning = reasoningLevel(body.reasoning, "auto");
    this.#run(
      `INSERT INTO agents (id, name, purpose, instructions, avatar, face_shape, face_color, eye_color, skin, reasoning, lead, model_provider, model_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`,
      id,
      name,
      (body.purpose ?? "").trim(),
      (body.instructions ?? "").trim(),
      avatar,
      shape,
      color,
      eyes,
      skin,
      reasoning,
      provider ?? null,
      model,
      now,
      now,
    );
    return this.agentRow(id)!;
  }

  updateAgent(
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
      reasoning?: ReasoningLevel;
      modelProvider?: string | null;
      modelId?: string | null;
    },
  ): AgentRow {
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
      ? existing.face_color
      : faceColor(body.faceColor, existing.face_color);
    const eyes = body.eyeColor === undefined
      ? existing.eye_color
      : faceColor(body.eyeColor, existing.eye_color);
    const skin = body.skin === undefined
      ? (existing.skin ?? null)
      : skinValue(body.skin, existing.skin ?? null);
    const reasoning = body.reasoning === undefined
      ? reasoningLevel(existing.reasoning, "auto")
      : reasoningLevel(body.reasoning, "auto");
    const modelProvider = body.modelProvider === undefined ? existing.model_provider : body.modelProvider;
    const modelId = body.modelId === undefined ? existing.model_id : body.modelId;
    if (modelProvider && modelId && !this.model(modelProvider, modelId)) throw new Error("That model is not available.");
    const purpose = body.purpose === undefined ? existing.purpose : body.purpose.trim();
    const instructions = body.instructions === undefined ? existing.instructions : body.instructions;
    this.#run(
      `UPDATE agents SET name = ?, purpose = ?, instructions = ?, avatar = ?, face_shape = ?, face_color = ?, eye_color = ?, skin = ?, reasoning = ?, model_provider = ?, model_id = ?, updated_at = ? WHERE id = ?`,
      name,
      purpose,
      instructions,
      avatar,
      shape,
      color,
      eyes,
      skin,
      reasoning,
      modelProvider,
      modelId,
      Date.now(),
      id,
    );
    return this.agentRow(id)!;
  }

  deleteAgent(id: string): AgentRow {
    const agent = this.agentRow(id);
    if (!agent) throw new Error("Agent not found.");
    if (agent.lead === 1) throw new Error("The lead agent cannot be deleted.");
    if (this.agentRows().length <= 1) throw new Error("At least one agent must remain.");
    this.db.exec("BEGIN");
    try {
      this.#run("DELETE FROM memory WHERE agent_id = ?", id);
      this.#run("DELETE FROM agent_sessions WHERE agent_id = ?", id);
      this.#run(
        "DELETE FROM tasks WHERE recipient_agent_id = ? OR caller_agent_id = ? OR origin_agent_id = ?",
        id,
        id,
        id,
      );
      this.#run("DELETE FROM agents WHERE id = ?", id);
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
    return agent;
  }

  tasks(): TaskRow[] {
    return this.#all<TaskRow>("SELECT * FROM tasks ORDER BY created_at ASC");
  }

  stateTasks(): TaskRow[] {
    return this.#all<TaskRow>(
      `SELECT * FROM tasks
       WHERE status IN ('queued', 'running')
          OR id IN (SELECT id FROM tasks ORDER BY created_at DESC LIMIT 200)
       ORDER BY created_at ASC`,
    );
  }

  task(id: string): TaskRow | null {
    return this.#get<TaskRow>("SELECT * FROM tasks WHERE id = ?", id) ?? null;
  }

  taskFromRow(row: TaskRow): Task {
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

  agentState(agentId: string): { state: AgentState; task: string | null } {
    const running = this.#get<TaskRow>(
      "SELECT * FROM tasks WHERE recipient_agent_id = ? AND status = 'running' ORDER BY created_at ASC LIMIT 1",
      agentId,
    );
    if (running) return { state: "working", task: running.instruction };
    const queued = this.#get<TaskRow>(
      "SELECT * FROM tasks WHERE recipient_agent_id = ? AND status = 'queued' ORDER BY created_at ASC LIMIT 1",
      agentId,
    );
    if (queued) return { state: "queued", task: queued.instruction };
    return { state: "idle", task: null };
  }

  createTask(input: {
    id?: string;
    rootTaskId?: string;
    parentTaskId?: string | null;
    originAgentId: string;
    callerAgentId?: string | null;
    recipientAgentId: string;
    instruction: string;
    context?: string;
    visited: string[];
  }): TaskRow {
    const now = Date.now();
    const id = input.id ?? crypto.randomUUID();
    const root = input.rootTaskId ?? id;
    const existing = this.#get<TaskRow>(
      "SELECT * FROM tasks WHERE root_task_id = ? AND recipient_agent_id = ?",
      root,
      input.recipientAgentId,
    );
    if (existing) return existing;
    this.#run(
      `INSERT INTO tasks (id, root_task_id, parent_task_id, origin_agent_id, caller_agent_id,
        recipient_agent_id, instruction, context, visited, status, result, error, stop, submission_id, pi_task_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'queued', NULL, NULL, 0, NULL, NULL, ?, ?)`,
      id,
      root,
      input.parentTaskId ?? null,
      input.originAgentId,
      input.callerAgentId ?? null,
      input.recipientAgentId,
      input.instruction,
      input.context ?? "",
      JSON.stringify(input.visited),
      now,
      now,
    );
    return this.task(id)!;
  }

  setTaskSubmission(id: string, submissionId: string): void {
    this.#run("UPDATE tasks SET submission_id = ?, updated_at = ? WHERE id = ?", submissionId, Date.now(), id);
  }

  setTaskPiTask(id: string, piTaskId: string): void {
    this.#run("UPDATE tasks SET pi_task_id = ?, updated_at = ? WHERE id = ?", piTaskId, Date.now(), id);
  }

  setTaskStatus(
    id: string,
    status: Task["status"],
    result: string | null = null,
    error: string | null = null,
  ): void {
    this.#run(
      "UPDATE tasks SET status = ?, result = ?, error = ?, updated_at = ? WHERE id = ?",
      status,
      result,
      error,
      Date.now(),
      id,
    );
  }

  stopChain(rootTaskId: string): TaskRow[] {
    const now = Date.now();
    const running = this.#all<TaskRow>(
      "SELECT * FROM tasks WHERE root_task_id = ? AND status IN ('queued', 'running')",
      rootTaskId,
    );
    this.#run("UPDATE tasks SET stop = 1, updated_at = ? WHERE root_task_id = ?", now, rootTaskId);
    this.#run(
      "UPDATE tasks SET status = 'stopped', updated_at = ? WHERE root_task_id = ? AND status = 'queued'",
      now,
      rootTaskId,
    );
    return running;
  }

  taskByRootRecipient(rootTaskId: string, recipientAgentId: string): TaskRow | null {
    return this.#get<TaskRow>(
      "SELECT * FROM tasks WHERE root_task_id = ? AND recipient_agent_id = ?",
      rootTaskId,
      recipientAgentId,
    ) ?? null;
  }

  taskByPiTask(piTaskId: string): TaskRow | null {
    return this.#get<TaskRow>("SELECT * FROM tasks WHERE pi_task_id = ?", piTaskId) ?? null;
  }

  taskBySubmission(submissionId: string): TaskRow | null {
    return this.#get<TaskRow>("SELECT * FROM tasks WHERE submission_id = ?", submissionId) ?? null;
  }

  memory(agentId?: string): MemoryRow[] {
    return agentId
      ? this.#all<MemoryRow>("SELECT * FROM memory WHERE agent_id = ? ORDER BY updated_at DESC", agentId)
      : this.#all<MemoryRow>("SELECT * FROM memory ORDER BY updated_at DESC");
  }

  stateMemory(): MemoryRow[] {
    return this.#all<MemoryRow>("SELECT * FROM memory ORDER BY updated_at DESC LIMIT 500");
  }

  memoryFromRow(row: MemoryRow): MemoryFact {
    return {
      id: row.id,
      agentId: row.agent_id,
      text: row.text,
      category: row.category,
      confidence: row.confidence,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  remember(agentId: string, text: string, category: string, confidence: number): MemoryRow {
    const now = Date.now();
    const existing = this.#get<MemoryRow>(
      "SELECT * FROM memory WHERE agent_id = ? AND lower(text) = lower(?)",
      agentId,
      text,
    );
    if (existing) {
      this.#run(
        "UPDATE memory SET category = ?, confidence = ?, updated_at = ? WHERE id = ?",
        category,
        Math.max(existing.confidence, confidence),
        now,
        existing.id,
      );
      return this.#get<MemoryRow>("SELECT * FROM memory WHERE id = ?", existing.id)!;
    }
    const id = crypto.randomUUID();
    this.#run(
      `INSERT INTO memory (id, agent_id, text, category, confidence, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      id,
      agentId,
      text,
      category,
      confidence,
      now,
      now,
    );
    return this.#get<MemoryRow>("SELECT * FROM memory WHERE id = ?", id)!;
  }

  updateMemory(id: string, body: { text?: string; category?: string; confidence?: number }): MemoryRow {
    const existing = this.#get<MemoryRow>("SELECT * FROM memory WHERE id = ?", id);
    if (!existing) throw new Error("Fact not found.");
    const text = body.text === undefined ? existing.text : body.text.trim();
    if (!text) throw new Error("Fact text is required.");
    const category = body.category === undefined ? existing.category : body.category.trim() || "general";
    const confidence = body.confidence === undefined
      ? existing.confidence
      : Math.min(1, Math.max(0, body.confidence));
    this.#run(
      "UPDATE memory SET text = ?, category = ?, confidence = ?, updated_at = ? WHERE id = ?",
      text,
      category,
      confidence,
      Date.now(),
      id,
    );
    return this.#get<MemoryRow>("SELECT * FROM memory WHERE id = ?", id)!;
  }

  deleteMemory(id: string): MemoryRow {
    const existing = this.#get<MemoryRow>("SELECT * FROM memory WHERE id = ?", id);
    if (!existing) throw new Error("Fact not found.");
    this.#run("DELETE FROM memory WHERE id = ?", id);
    return existing;
  }

  providers(): ProviderRow[] {
    return this.#all<ProviderRow>("SELECT * FROM providers ORDER BY id");
  }

  provider(id: string): ProviderRow | null {
    return this.#get<ProviderRow>("SELECT * FROM providers WHERE id = ?", id) ?? null;
  }

  providerModels(): ModelRow[] {
    return this.#all<ModelRow>("SELECT * FROM models ORDER BY provider_id, model_id");
  }

  model(providerId: string, modelId: string): ModelRow | null {
    return this.#get<ModelRow>(
      "SELECT * FROM models WHERE provider_id = ? AND model_id = ?",
      providerId,
      modelId,
    ) ?? null;
  }

  saveProvider(id: string, name: string, baseUrl: string, sealedKey: string, models: ModelInfo[]): void {
    const now = Date.now();
    this.db.exec("BEGIN");
    try {
      this.#run(
        `INSERT INTO providers (id, name, base_url, sealed_key, updated_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, base_url = excluded.base_url, sealed_key = excluded.sealed_key, updated_at = excluded.updated_at`,
        id,
        name,
        baseUrl,
        sealedKey,
        now,
      );
      this.#run("DELETE FROM models WHERE provider_id = ?", id);
      for (const model of models) {
        this.#run(
          "INSERT OR REPLACE INTO models (provider_id, model_id, name, context_window, reasoning, efforts) VALUES (?, ?, ?, ?, ?, ?)",
          id,
          model.id,
          model.name,
          model.contextWindow,
          model.reasoning ? 1 : 0,
          JSON.stringify(model.efforts),
        );
      }
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  deleteProvider(id: string): void {
    this.db.exec("BEGIN");
    try {
      const settings = this.settings();
      this.#run("DELETE FROM models WHERE provider_id = ?", id);
      this.#run("DELETE FROM providers WHERE id = ?", id);
      this.#run("UPDATE agents SET model_provider = NULL, model_id = NULL WHERE model_provider = ?", id);
      if (settings.models.defaultProvider === id) {
        this.saveSetting("models", { defaultProvider: null, defaultModel: null });
      }
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  providerFromRow(row: ProviderRow): Provider {
    const builtin = getBuiltinProvider(row.id);
    return {
      id: row.id,
      name: builtin ? builtin.name : row.name.trim() || "Custom",
      baseUrl: row.base_url,
      builtin: isBuiltinProvider(row.id),
      hasKey: row.sealed_key.length > 0,
      connected: row.sealed_key.length > 0,
      updatedAt: row.updated_at,
    };
  }

  models(): ModelInfo[] {
    return this.providerModels().map((row) => {
      const stored = row.efforts === null ? null : parseJson<ReasoningLevel[]>(row.efforts, []);
      const capabilities = stored === null ? modelCapabilities(row.model_id) : null;
      return {
        providerId: row.provider_id,
        id: row.model_id,
        name: row.name,
        contextWindow: row.context_window,
        reasoning: capabilities ? capabilities.reasoning : row.reasoning === 1,
        efforts: capabilities ? capabilities.efforts : (stored ?? []),
      };
    });
  }

  session(agentId: string): number | null {
    const row = this.#get<{ conversation_id: number }>(
      "SELECT conversation_id FROM agent_sessions WHERE agent_id = ?",
      agentId,
    );
    return row?.conversation_id ?? null;
  }

  saveSession(agentId: string, conversationId: number): void {
    this.#run(
      "INSERT INTO agent_sessions (agent_id, conversation_id, created_at) VALUES (?, ?, ?) ON CONFLICT(agent_id) DO UPDATE SET conversation_id = excluded.conversation_id",
      agentId,
      conversationId,
      Date.now(),
    );
  }

  agentIdForConversation(conversationId: number): string | null {
    const row = this.#get<{ agent_id: string }>(
      "SELECT agent_id FROM agent_sessions WHERE conversation_id = ?",
      conversationId,
    );
    return row?.agent_id ?? null;
  }

  updateGeneral(body: {
    name?: string;
    timezone?: string;
    startPage?: "lead" | "last" | "settings";
    reduceMotion?: boolean;
  }): AppSettings["general"] {
    const current = this.settings();
    const timezone = body.timezone ?? current.general.timezone;
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: timezone });
    } catch {
      throw new Error("Timezone is not valid.");
    }
    if (body.timezone !== undefined) this.setMeta("timezone_customized", "1");
    const general: AppSettings["general"] = {
      name: "PiKo",
      timezone,
      startPage: "last",
      reduceMotion: body.reduceMotion ?? current.general.reduceMotion,
    };
    this.saveSetting("general", general);
    return general;
  }

  updateAppearance(body: {
    mode?: "light" | "dark" | "system";
    family?: string;
  }): AppSettings["appearance"] {
    const current = this.settings();
    const mode = body.mode ?? current.appearance.mode;
    if (!["light", "dark", "system"].includes(mode)) throw new Error("Mode is not valid.");
    const family = body.family ?? current.appearance.family;
    if (!FAMILIES.includes(family)) throw new Error("Theme family is not valid.");
    const appearance = { mode, family };
    this.saveSetting("appearance", appearance);
    return appearance;
  }

  setDefaultModel(providerId: string, modelId: string): void {
    if (!this.model(providerId, modelId)) throw new Error("That model is not in a connected provider's catalog.");
    this.saveSetting("models", { defaultProvider: providerId, defaultModel: modelId });
  }

  meta(key: string): string | null {
    const row = this.#get<{ value: string }>("SELECT value FROM meta WHERE key = ?", key);
    return row?.value ?? null;
  }

  setMeta(key: string, value: string): void {
    this.#run(
      "INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      key,
      value,
    );
  }
}

