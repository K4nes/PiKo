export type AuthUser = {
  email: string;
  name: string;
};

export type AgentState = "idle" | "working" | "queued" | "waiting";

export type FaceShape = "flat" | "soft" | "round" | "squared" | "3d";

export type ReasoningLevel = "auto" | "off" | "minimal" | "low" | "medium" | "high" | "xhigh" | "max";

export type AgentSkill = {
  name: string;
  description: string;
  leadOnly?: boolean;
};

export type Agent = {
  id: string;
  name: string;
  purpose: string;
  instructions: string;
  avatar: string;
  faceShape: FaceShape;
  faceColor: string;
  eyeColor: string;
  skin: string | null;
  reasoning: ReasoningLevel;
  lead: boolean;
  modelProvider: string | null;
  modelId: string | null;
  state: AgentState;
  task: string | null;
  skills: AgentSkill[];
};

export type EntryKind =
  | "user"
  | "assistant"
  | "reasoning"
  | "tool"
  | "handoff"
  | "result"
  | "error"
  | "system";

export type ToolCall = {
  id: string;
  name: string;
  arguments: string;
};

export type Entry = {
  id: string;
  agentId: string;
  kind: EntryKind;
  data: Record<string, unknown>;
  createdAt: number;
};

export type TaskStatus = "queued" | "running" | "done" | "failed" | "stopped";

export type Task = {
  id: string;
  rootTaskId: string;
  parentTaskId: string | null;
  originAgentId: string;
  callerAgentId: string | null;
  recipientAgentId: string;
  instruction: string;
  context: string;
  status: TaskStatus;
  result: string | null;
  error: string | null;
  stop: boolean;
  createdAt: number;
  updatedAt: number;
};

export type BuiltinProviderId = "openrouter";

export type Provider = {
  id: string;
  name: string;
  baseUrl: string;
  builtin: boolean;
  hasKey: boolean;
  connected: boolean;
  updatedAt: number | null;
};

export type ModelInfo = {
  providerId: string;
  id: string;
  name: string;
  contextWindow: number | null;
  reasoning: boolean;
  efforts: ReasoningLevel[];
};

export type MemoryFact = {
  id: string;
  agentId: string;
  text: string;
  category: string;
  confidence: number;
  createdAt: number;
  updatedAt: number;
};

export type GeneralSettings = {
  name: string;
  timezone: string;
  startPage: "lead" | "last" | "settings";
  reduceMotion: boolean;
};

export type AppearanceSettings = {
  mode: "light" | "dark" | "system";
  family: string;
};

export type ModelSettings = {
  defaultProvider: string | null;
  defaultModel: string | null;
};

export type AppSettings = {
  general: GeneralSettings;
  appearance: AppearanceSettings;
  models: ModelSettings;
};

export type AppState = {
  agents: Agent[];
  activeAgentId: string;
  entries: Entry[];
  tasks: Task[];
  memory: MemoryFact[];
  settings: AppSettings;
  providers: Provider[];
  models: ModelInfo[];
  user: AuthUser;
  runtime: {
    build: string;
    runtime: string;
    storage: string;
  };
};

export type SettingsState = Omit<AppState, "entries" | "tasks">;

export type MessageSubmitMode = "queue" | "steer";

export type UpdateStatus = {
  currentVersion: string;
  latestVersion: string | null;
  updateAvailable: boolean;
  releaseUrl: string | null;
  checkedAt: number;
  canSelfUpdate: boolean;
  updating: boolean;
  error: string | null;
};

export type AuthMode = "dev" | "password";

export type Health = {
  ok: boolean;
  authMode: AuthMode;
  version?: string;
};
