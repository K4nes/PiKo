import {
  Bot,
  Brain,
  Check,
  ChevronDown,
  ChevronUp,
  LogOut,
  Menu,
  Plus,
  Search,
  Settings as SettingsIcon,
  Wrench,
} from "lucide-react";
import { type WheelEvent, memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Agent, AppState, Entry, MessageSubmitMode, ReasoningLevel, Task } from "../shared/types";
import {
  applyAppearance,
  getState,
  isAbortError,
  NetworkError,
  readableErrorMessage,
  sendMessage,
  signOut,
  stopChain,
  Unauthorized,
  updateAgent,
} from "./api";
import { AgentFace } from "./AgentFace";
import { BotSettings } from "./BotSettings";
import { NewAgent } from "./NewAgent";
import { providerLabel } from "./providerLabel";
import { navigate } from "./router";
import { cacheWorkspaceState, readWorkspaceState } from "./stateCache";
import { UpdateToast, useUpdateMonitor } from "./UpdateToast";
import { Button } from "@/components/motion/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/motion/dropdown-menu";
import { Drawer } from "@/components/motion/drawer";
import { Input } from "@/components/motion/input";
import { AgentActivity, type AgentActivityItem } from "@/components/agents/agent-activity";
import { AgentProgress } from "@/components/agents/loading-states/agent-progress";
import { ThinkingShimmer } from "@/components/agents/loading-states/thinking-shimmer";
import { Message, MessageContent, MessageGroup } from "@/components/agents/message";
import { MessageBubble, MessageBubbleContent } from "@/components/agents/message-bubble";
import { MessageScroller } from "@/components/agents/message-scroller";
import { PromptInput } from "@/components/agents/prompt-input";
import { StreamingResponse } from "@/components/agents/streaming-response";

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setMatches(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [query]);
  return matches;
}

const ACTIVE_AGENT_STORAGE = "piko.activeAgent";
const LEGACY_ACTIVE_AGENT_STORAGE = "pi.activeAgent";

function activeAgentFromStorage(): string | null {
  const current = window.localStorage.getItem(ACTIVE_AGENT_STORAGE);
  if (current) return current;
  const legacy = window.localStorage.getItem(LEGACY_ACTIVE_AGENT_STORAGE);
  if (legacy) window.localStorage.setItem(ACTIVE_AGENT_STORAGE, legacy);
  return legacy;
}

function useElapsed(active: boolean): number {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!active) {
      setElapsed(0);
      return;
    }
    const started = performance.now();
    const timer = window.setInterval(() => setElapsed((performance.now() - started) / 1000), 500);
    return () => window.clearInterval(timer);
  }, [active]);
  return elapsed;
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

function time(value: number): string {
  return new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(value);
}

const REASONING_LABELS: Record<ReasoningLevel, string> = {
  auto: "Auto",
  off: "Off",
  minimal: "Minimal",
  low: "Low",
  medium: "Medium",
  high: "High",
  xhigh: "XHigh",
  max: "Max",
};

function ReasoningControl({
  value,
  options,
  onChange,
  disabled,
}: {
  value: ReasoningLevel;
  options: ReasoningLevel[];
  onChange: (value: ReasoningLevel) => void;
  disabled?: boolean;
}) {
  const current = options.includes(value) ? value : options[0] ?? "auto";
  const label = REASONING_LABELS[current] ?? "Auto";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger>
        <button
          type="button"
          disabled={disabled}
          aria-label={`Reasoning effort: ${label}`}
          className="flex h-8 items-center gap-1.5 rounded-full border border-border px-2 text-[11px] text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
        >
          <Brain className="size-3.5" />
          <span>{label}</span>
          <ChevronDown className="size-3" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-44">
        <DropdownMenuLabel>Reasoning effort</DropdownMenuLabel>
        {options.map((option) => (
          <DropdownMenuItem
            key={option}
            textValue={REASONING_LABELS[option]}
            onSelect={() => onChange(option)}
          >
            <span className="flex-1">{REASONING_LABELS[option]}</span>
            {option === current ? <Check className="size-3.5" /> : null}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function UserAvatar({ name, size = 28 }: { name: string; size?: number }) {
  return (
    <span
      className="grid shrink-0 place-items-center rounded-full bg-muted font-medium text-muted-foreground"
      style={{ width: size, height: size, fontSize: Math.max(9, Math.round(size * 0.36)) }}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  );
}

function AccountMenu({
  user,
  compact = false,
  onSettings,
}: {
  user: AppState["user"];
  compact?: boolean;
  onSettings: () => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger>
        <button
          type="button"
          className="flex w-full items-center gap-2 rounded-xl p-2 text-left outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring"
          aria-label="Account menu"
        >
          <UserAvatar name={user.name} size={compact ? 26 : 30} />
          {compact ? null : (
            <span className="min-w-0 flex-1">
              <span className="block truncate text-xs font-medium text-foreground">{user.name}</span>
              <span className="block truncate text-[11px] text-muted-foreground">{user.email}</span>
            </span>
          )}
          {compact ? null : <ChevronUp className="size-3.5 text-muted-foreground" />}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-64">
        <DropdownMenuLabel>
          <span className="block text-xs font-medium text-foreground">{user.name}</span>
          <span className="mt-0.5 block text-[11px] font-normal text-muted-foreground">{user.email}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onSettings}>
          <SettingsIcon aria-hidden="true" className="size-3.5" />
          Settings
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem tone="destructive" onSelect={() => void signOut()}>
          <LogOut aria-hidden="true" className="size-3.5" />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function AgentRow({
  agent,
  selected,
  onSelect,
}: {
  agent: Agent;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <Button
      variant="ghost"
      className={`h-auto w-full justify-start gap-2.5 rounded-2xl border px-2.5 py-2 text-left transition-all ${
        selected
          ? "piko-card border-border bg-card text-foreground hover:bg-card"
          : "border-transparent bg-transparent hover:bg-card/60"
      }`}
      aria-pressed={selected}
      aria-label={`${agent.name} ${agent.state === "idle" ? "Idle" : agent.state === "working" ? "Working" : agent.state === "queued" ? "Queued" : "Waiting"}`}
      onClick={onSelect}
    >
      <span className="relative shrink-0">
        <AgentFace agent={agent} size={32} />
        <span
          className={`absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full border-2 ${
            selected ? "border-card" : "border-background"
          } ${
            agent.state === "working"
              ? "animate-pulse bg-warning"
              : agent.state === "queued"
                ? "bg-primary"
                : "bg-success"
          }`}
        />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="truncate text-xs font-semibold text-foreground">{agent.name}</span>
          {agent.state === "working" || agent.state === "queued" ? (
            <span className="ml-auto shrink-0 text-[10px] text-muted-foreground">{time(Date.now())}</span>
          ) : null}
        </span>
        <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
          {agent.task ?? (agent.lead ? "Orchestrator" : agent.purpose || "Idle")}
        </span>
      </span>
    </Button>
  );
}

function ChainBar({
  state,
  onOpen,
  onChanged,
}: {
  state: AppState;
  onOpen: (id: string) => void;
  onChanged: () => void;
}) {
  const chain = useMemo(() => {
    const withChildren = state.tasks.filter((task) =>
      state.tasks.some((child) => child.rootTaskId === task.rootTaskId && child.id !== task.id),
    );
    const latest = withChildren
      .filter((task) => !task.parentTaskId)
      .sort((a, b) => b.createdAt - a.createdAt)[0];
    if (!latest) return null;
    return {
      root: latest,
      tasks: state.tasks.filter((task) => task.rootTaskId === latest.rootTaskId),
    };
  }, [state.tasks]);
  if (!chain) return null;

  const active = chain.tasks.find((task) => task.status === "running")
    ?? chain.tasks.find((task) => task.status === "queued");
  const failed = chain.tasks.find((task) => task.status === "failed");
  const stopped = chain.tasks.every((task) => task.status === "stopped" || task.status === "done")
    && chain.tasks.some((task) => task.status === "stopped");
  const recipients = [...new Map(
    chain.tasks
      .filter((task) => task.callerAgentId)
      .map((task) => {
        const agent = state.agents.find((item) => item.id === task.recipientAgentId);
        return [task.recipientAgentId, agent] as const;
      })
      .filter(([, agent]) => Boolean(agent)),
  ).values()].filter((agent): agent is Agent => Boolean(agent));
  const recipient = active ? state.agents.find((agent) => agent.id === active.recipientAgentId) : undefined;
  const label = failed
    ? `Branch failed at ${state.agents.find((agent) => agent.id === failed.recipientAgentId)?.name ?? "agent"}`
    : stopped
      ? "Chain stopped"
      : active
        ? `${recipient?.name ?? "Agent"} is ${active.status === "running" ? "working" : "queued"}`
        : "Chain complete";

  return (
    <div
      className={`chat-column mb-2 flex min-h-9 flex-wrap items-center gap-2 rounded-2xl border px-3.5 py-1.5 text-xs ${
        failed
          ? "border-destructive/35 bg-destructive/10 text-destructive"
          : active
            ? "border-warning/35 bg-warning/10 text-foreground"
            : "border-border bg-background/80 text-muted-foreground"
      }`}
      data-testid="chain-bar"
      data-failed={failed ? "yes" : "no"}
    >
      <span
        className={`size-2 rounded-full ${
          failed
            ? "bg-destructive"
            : active
              ? "animate-pulse bg-warning"
              : "bg-success"
        }`}
      />
      <span className="truncate font-medium">{label}</span>
      <span className="flex flex-wrap gap-1">
        {recipients.map((agent) => (
          <button
            key={agent.id}
            type="button"
            className="rounded-full border border-border/80 bg-card/80 px-2 py-0.5 text-[11px] font-medium text-foreground transition-colors hover:bg-card"
            aria-label={`Open ${agent.name} thread`}
            onClick={() => onOpen(agent.id)}
          >
            {agent.name}
          </button>
        ))}
      </span>
      {active ? (
        <Button
          size="sm"
          variant="ghost"
          className="ml-auto h-7 rounded-full px-2.5 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
          aria-label="Stop chain"
          onClick={() => void stopChain(chain.root.rootTaskId).then(onChanged)}
        >
          Stop
        </Button>
      ) : null}
    </div>
  );
}

function Markdown({ children }: { children: string }) {
  return (
    <div className="md-content text-sm leading-6 text-foreground">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ children: value, ...props }) => (
            <a {...props} target="_blank" rel="noreferrer noopener" className="text-primary underline underline-offset-2">
              {value}
            </a>
          ),
          p: ({ children: value }) => <p className="mb-2 last:mb-0">{value}</p>,
          ul: ({ children: value }) => <ul className="mb-2 list-disc pl-5 last:mb-0">{value}</ul>,
          ol: ({ children: value }) => <ol className="mb-2 list-decimal pl-5 last:mb-0">{value}</ol>,
          li: ({ children: value }) => <li className="mb-0.5">{value}</li>,
          code: ({ children: value, className }) =>
            className ? (
              <code className={className}>{value}</code>
            ) : (
              <code className="rounded bg-muted px-1 py-0.5 font-mono text-[0.85em]">{value}</code>
            ),
          pre: ({ children: value }) => (
            <pre className="mb-2 overflow-x-auto rounded-lg border border-border bg-background p-3 font-mono text-xs leading-5 last:mb-0">{value}</pre>
          ),
          h1: ({ children: value }) => <h1 className="mb-2 text-base font-semibold">{value}</h1>,
          h2: ({ children: value }) => <h2 className="mb-2 text-sm font-semibold">{value}</h2>,
          h3: ({ children: value }) => <h3 className="mb-1.5 text-sm font-medium">{value}</h3>,
          blockquote: ({ children: value }) => <blockquote className="mb-2 border-l-2 border-border pl-3 text-muted-foreground last:mb-0">{value}</blockquote>,
          table: ({ children: value }) => <div className="mb-2 overflow-x-auto"><table className="w-full border-collapse text-xs">{value}</table></div>,
          th: ({ children: value }) => <th className="border-b border-border px-2 py-1 text-left font-medium">{value}</th>,
          td: ({ children: value }) => <td className="border-b border-border/60 px-2 py-1">{value}</td>,
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}

function activityItems(entries: Entry[]): AgentActivityItem[] {
  const items: AgentActivityItem[] = [];
  for (const entry of entries) {
    if (entry.kind === "reasoning") {
      const text = String(entry.data.text ?? "").trim();
      if (text) items.push({ id: entry.id, type: "text", content: text });
    } else if (entry.kind === "tool") {
      const name = String(entry.data.name ?? "tool");
      const args = String(entry.data.arguments ?? "").trim();
      const content = String(entry.data.content ?? "").trim();
      const isError = entry.data.isError === true;
      items.push({
        id: entry.id,
        type: "trace",
        kind: "run",
        label: name,
        detail: `${args}${content ? `\n${content}` : ""}${isError ? "\nFailed" : ""}`,
        icon: <Wrench className="size-3" />,
      });
    }
  }
  return items;
}

type ChatBlock =
  | { kind: "entries"; key: string; entries: Entry[] }
  | { kind: "activity"; key: string; entries: Entry[] };

function chatBlocks(entries: Entry[]): ChatBlock[] {
  const blocks: ChatBlock[] = [];
  let activity: Entry[] = [];
  const flush = () => {
    if (!activity.length) return;
    blocks.push({ kind: "activity", key: `activity-${activity[0]!.id}`, entries: activity });
    activity = [];
  };
  for (const entry of entries) {
    if (entry.kind === "reasoning" || entry.kind === "tool") {
      activity.push(entry);
      continue;
    }
    flush();
    if (entry.kind === "assistant" && !String(entry.data.text ?? "").trim()) continue;
    blocks.push({ kind: "entries", key: entry.id, entries: [entry] });
  }
  flush();
  return blocks;
}

function HandoffCard({
  entry,
  task,
  agent,
  targetAgent,
  onOpen,
}: {
  entry: Entry;
  task?: Task;
  agent?: Agent;
  targetAgent?: Agent;
  onOpen?: (id: string) => void;
}) {
  const toName = String(entry.data.toName ?? "agent");
  const instruction = String(entry.data.instruction ?? "");
  const status = task?.status ?? String(entry.data.status ?? "queued");
  const label =
    status === "running" ? "Working" : status === "queued" ? "Queued" : status === "done" ? "Done" : status === "failed" ? "Failed" : status === "stopped" ? "Stopped" : "Queued";
  const badgeClass =
    status === "running"
      ? "bg-warning/15 text-warning"
      : status === "done"
        ? "bg-success/15 text-success"
        : status === "failed"
          ? "bg-destructive/15 text-destructive"
          : "bg-muted text-muted-foreground";
  return (
    <div
      className="piko-card w-full max-w-[560px] overflow-hidden rounded-2xl border border-border bg-background/70"
      data-testid="handoff-card"
      data-status={status}
    >
      <div className="flex items-center gap-2 border-b border-border bg-card px-3.5 py-2.5 text-xs text-muted-foreground">
        {agent ? <AgentFace agent={agent} size={20} /> : null}
        <span className="font-semibold text-foreground">{agent?.name ?? "Agent"}</span>
        <span aria-hidden="true">→</span>
        {targetAgent ? <AgentFace agent={targetAgent} size={20} /> : null}
        <span className="truncate font-semibold text-foreground">{toName}</span>
        <span className={`ml-auto inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${badgeClass}`}>
          {status === "running" ? <span className="size-1.5 animate-pulse rounded-full bg-warning" /> : null}
          {label}
        </span>
      </div>
      <div className="px-3.5 py-3">
        <p className="text-sm leading-6 text-foreground">{instruction}</p>
        {targetAgent && onOpen ? (
          <div className="mt-2.5 flex justify-end">
            <button
              type="button"
              className="text-xs font-medium text-primary underline-offset-4 hover:underline"
              onClick={() => onOpen(targetAgent.id)}
            >
              Open thread →
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function ResultCard({ entry }: { entry: Entry }) {
  const from = String(entry.data.from ?? "agent");
  const text = String(entry.data.text ?? "");
  const isError = entry.data.error === true;
  return (
    <div
      className={`piko-card w-full max-w-[560px] overflow-hidden rounded-2xl border ${
        isError ? "border-destructive/40 bg-destructive/10" : "border-border bg-background/70"
      }`}
      data-testid="result-card"
      data-error={isError ? "yes" : "no"}
    >
      <div className={`border-b px-3.5 py-2 text-[10px] font-semibold uppercase tracking-[0.14em] ${
        isError ? "border-destructive/25 text-destructive" : "border-border bg-card text-muted-foreground"
      }`}>
        Result from {from}
      </div>
      <p className="px-3.5 py-3 text-sm leading-6 text-foreground">{text}</p>
    </div>
  );
}

function friendlyError(raw: string): string {
  const status = raw.match(/\b(4\d{2}|5\d{2})\b/)?.[1];
  const lower = raw.toLowerCase();
  if (status === "429" || lower.includes("rate limit") || lower.includes("rate_limit")) {
    return "Model request failed: the provider is rate-limiting requests. Try again in a moment, or add your own API key.";
  }
  if (status === "401" || status === "403") {
    return "Model request failed: the provider rejected the API key. Check the key in Settings, then retry.";
  }
  if (status === "404") {
    return "Model request failed: the selected model is not available from this provider.";
  }
  if (lower.includes("context length") || lower.includes("too many tokens")) {
    return "Model request failed: this conversation is too long for the selected model.";
  }
  if (status) return `Model request failed (${status}). Try again in a moment.`;
  return "Model request failed. Try again in a moment.";
}

function AvatarForMessage({ agent }: { agent: Agent }) {
  return <AgentFace agent={agent} size={26} />;
}

const PersistedEntry = memo(function PersistedEntry({
  entry,
  agents,
  tasksById,
  activeAgent,
  onOpenAgent,
}: {
  entry: Entry;
  agents: Agent[];
  tasksById: Map<string, Task>;
  activeAgent: Agent;
  onOpenAgent: (id: string) => void;
}) {
  if (entry.kind === "user") {
    const from = typeof entry.data.from === "string" ? entry.data.from : "";
    return (
      <Message from="user">
        <MessageContent>
          <MessageBubble variant={from ? "tint" : "soft"} animateIn data-testid={from ? "task-message" : undefined}>
            <MessageBubbleContent className="reading-prose">
              {from ? <span className="mb-1 block text-[10px] uppercase tracking-[0.14em] opacity-70">Task from {from}</span> : null}
              <span className="whitespace-pre-wrap">{String(entry.data.text ?? "")}</span>
            </MessageBubbleContent>
          </MessageBubble>
        </MessageContent>
      </Message>
    );
  }
  if (entry.kind === "assistant") {
    const text = String(entry.data.text ?? "");
    if (!text) return null;
    return (
      <Message from="assistant">
        <AvatarForMessage agent={activeAgent} />
        <MessageContent>
          <StreamingResponse status="complete" copyText={text}>
            <div className="reading-prose" data-testid="assistant-bubble"><Markdown>{text}</Markdown></div>
          </StreamingResponse>
        </MessageContent>
      </Message>
    );
  }
  if (entry.kind === "handoff") {
    const task = tasksById.get(String(entry.data.taskId));
    const targetAgent = agents.find(
      (item) => item.id === task?.recipientAgentId || item.name === entry.data.toName,
    );
    return (
      <Message from="assistant">
        <AvatarForMessage agent={activeAgent} />
        <MessageContent>
          <HandoffCard
            entry={entry}
            task={task}
            agent={activeAgent}
            targetAgent={targetAgent}
            onOpen={onOpenAgent}
          />
        </MessageContent>
      </Message>
    );
  }
  if (entry.kind === "result") {
    return (
      <Message from="assistant">
        <AvatarForMessage agent={activeAgent} />
        <MessageContent>
          <ResultCard entry={entry} />
        </MessageContent>
      </Message>
    );
  }
  if (entry.kind === "error") {
    return (
      <Message from="assistant">
        <AvatarForMessage agent={activeAgent} />
        <MessageContent>
          <div className="reading-prose w-full max-w-[560px] min-w-0 overflow-hidden break-words rounded-2xl border border-destructive/50 bg-destructive/10 p-3.5 text-destructive" role="alert">
            {friendlyError(String(entry.data.text ?? "Something went wrong."))}
          </div>
        </MessageContent>
      </Message>
    );
  }
  if (entry.kind === "system") {
    return <div className="py-1 text-center text-[11px] text-muted-foreground">{String(entry.data.text ?? "")}</div>;
  }
  return null;
});

function ActivityBlock({ entries, live }: { entries: Entry[]; live?: boolean }) {
  const items = activityItems(entries);
  if (!items.length) return null;
  return (
    <Message from="assistant">
      <MessageContent className="w-full">
        <AgentActivity
          items={items}
          status={live ? "working" : "complete"}
          duration={Math.max(0, (entries.at(-1)?.createdAt ?? 0) - (entries[0]?.createdAt ?? 0)) / 1000}
          maxHeight={220}
          summary={`${items.length} ${items.length === 1 ? "step" : "steps"}`}
          className="max-w-[560px]"
        />
      </MessageContent>
    </Message>
  );
}

function LoadingRow({ elapsed }: { elapsed: number }) {
  return (
    <Message from="assistant">
      <MessageContent>
        <div className="flex min-h-8 items-center text-sm text-muted-foreground">
          {elapsed >= 8 ? (
            <AgentProgress label="Working" elapsedSeconds={elapsed} />
          ) : (
            <ThinkingShimmer>Thinking…</ThinkingShimmer>
          )}
        </div>
      </MessageContent>
    </Message>
  );
}

function AgentsSheet({
  open,
  onOpenChange,
  state,
  activeId,
  onSelect,
  onNew,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  state: AppState;
  activeId: string;
  onSelect: (id: string) => void;
  onNew: () => void;
}) {
  return (
    <Drawer open={open} onOpenChange={onOpenChange} side="left" ariaLabel="Agents" className="w-[min(320px,90vw)] gap-0 p-0">
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <h2 className="text-sm font-semibold">Agents</h2>
        <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>Close</Button>
      </div>
      <div className="flex-1 overflow-y-auto p-2">
        {state.agents.map((agent) => (
          <AgentRow
            key={agent.id}
            agent={agent}
            selected={agent.id === activeId}
            onSelect={() => {
              onSelect(agent.id);
              onOpenChange(false);
            }}
          />
        ))}
      </div>
      <div className="space-y-2 border-t border-border p-3">
        <Button
          variant="outline"
          className="piko-card h-9 w-full justify-center gap-1.5 rounded-2xl border-border bg-card text-xs font-semibold hover:bg-card/80"
          onClick={() => {
            onOpenChange(false);
            onNew();
          }}
        >
          <Plus aria-hidden="true" className="size-3.5" /> New agent
        </Button>
        <AccountMenu
          user={state.user}
          onSettings={() => {
            onOpenChange(false);
            navigate("/settings");
          }}
        />
      </div>
    </Drawer>
  );
}

export default function Workspace() {
  const [state, setState] = useState<AppState | null>(readWorkspaceState);
  const [activeId, setActiveId] = useState<string | null>(() => readWorkspaceState()?.activeAgentId ?? null);
  const [agentQuery, setAgentQuery] = useState("");
  const [draft, setDraft] = useState("");
  const [chatModel, setChatModel] = useState("");
  const [chatReasoning, setChatReasoning] = useState<ReasoningLevel>("auto");
  const [liveText, setLiveText] = useState("");
  const [liveActivity, setLiveActivity] = useState<AgentActivityItem[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [agentsOpen, setAgentsOpen] = useState(false);
  const [botSettingsOpen, setBotSettingsOpen] = useState(false);
  const activeRef = useRef<string | null>(null);
  const lastAssistantRef = useRef<string | null>(null);
  const scrollRef = useRef<HTMLElement | null>(null);
  const loadAbortRef = useRef<AbortController | null>(null);
  const pollFailuresRef = useRef(0);
  const streamOpenRef = useRef(false);
  const changeTimerRef = useRef<number | null>(null);
  const wide = useMediaQuery("(min-width: 900px)");
  const updateController = useUpdateMonitor();

  const load = useCallback(async (agentId?: string | null, options?: { silent?: boolean }) => {
    const silent = Boolean(options?.silent);
    if (silent && typeof document !== "undefined" && document.visibilityState === "hidden") return;
    if (silent && typeof navigator !== "undefined" && navigator.onLine === false) return;

    loadAbortRef.current?.abort();
    const controller = new AbortController();
    loadAbortRef.current = controller;

    const previousActive = activeRef.current;
    try {
      let next = await getState(agentId ?? activeAgentFromStorage() ?? undefined, { signal: controller.signal });
      if (!agentId && next.settings.general.startPage === "settings") {
        navigate("/settings");
        return;
      }
      if (!agentId && next.settings.general.startPage === "lead") {
        const lead = next.agents.find((agent) => agent.lead);
        if (lead) next = await getState(lead.id, { signal: controller.signal });
      }
      if (controller.signal.aborted) return;
      pollFailuresRef.current = 0;
      setState(next);
      cacheWorkspaceState(next);
      setActiveId(next.activeAgentId);
      activeRef.current = next.activeAgentId;
      localStorage.setItem(ACTIVE_AGENT_STORAGE, next.activeAgentId);
      document.documentElement.dataset.reduceMotion = String(next.settings.general.reduceMotion);
      applyAppearance(next.settings.appearance);
      document.title = next.settings.general.name;
      const agent = next.agents.find((item) => item.id === next.activeAgentId);
      const lastAssistant = [...next.entries]
        .reverse()
        .find((entry) => entry.agentId === next.activeAgentId && entry.kind === "assistant");
      const lastAssistantId = lastAssistant?.id ?? null;
      const working = agent?.state === "working" || agent?.state === "queued";
      if (previousActive !== next.activeAgentId || !working || lastAssistantId !== lastAssistantRef.current) {
        if (!working) {
          setLiveText("");
          setLiveActivity([]);
        }
      }
      lastAssistantRef.current = lastAssistantId;
      if (!working) setSending(false);
      setError(null);
    } catch (caught) {
      if (isAbortError(caught) || controller.signal.aborted) return;
      if (caught instanceof Unauthorized) {
        window.location.assign("/login");
        return;
      }
      if (silent && caught instanceof NetworkError) {
        pollFailuresRef.current += 1;
        if (pollFailuresRef.current < 2) return;
      }
      setError(readableErrorMessage(caught, "The workspace could not load."));
    }
  }, []);

  useEffect(() => void load(), [load]);

  useEffect(() => {
    const events = new EventSource("/api/stream");
    const scheduleLoad = () => {
      if (changeTimerRef.current !== null) window.clearTimeout(changeTimerRef.current);
      changeTimerRef.current = window.setTimeout(() => {
        changeTimerRef.current = null;
        void load(activeRef.current, { silent: true });
      }, 250);
    };
    events.onmessage = (message) => {
      let event: {
        type?: string;
        agentId?: string;
        text?: string;
        taskId?: string;
        id?: string;
        name?: string;
        arguments?: string;
        content?: string;
        isError?: boolean;
      };
      try {
        event = JSON.parse(message.data) as typeof event;
      } catch {
        return;
      }
      if (event.agentId && event.agentId !== activeRef.current) return;
      if (event.type === "delta") {
        setLiveText((current) => current + (event.text ?? ""));
        return;
      }
      if (event.type === "reasoning") {
        setLiveActivity((current) => {
          const existing = current.find((item) => item.id === "live-reasoning");
          const prior = existing?.type === "text" ? String(existing.content ?? "") : "";
          return [
            ...current.filter((item) => item.id !== "live-reasoning"),
            { id: "live-reasoning", type: "text" as const, content: `${prior}${event.text ?? ""}` },
          ];
        });
        return;
      }
      if (event.type === "tool-delta" || event.type === "tool-start" || event.type === "tool-end") {
        const id = `live-tool-${event.id ?? event.name ?? "tool"}`;
        setLiveActivity((current) => {
          const detail = [event.arguments, event.type === "tool-end" ? event.content : ""].filter(Boolean).join("\n");
          const item: AgentActivityItem = {
            id,
            type: "trace",
            kind: "run",
            label: event.name ?? "tool",
            detail,
            icon: <Wrench className="size-3" />,
          };
          const exists = current.some((entry) => entry.id === id);
          return exists ? current.map((entry) => (entry.id === id ? item : entry)) : [...current, item];
        });
        return;
      }
      if (event.type === "change") scheduleLoad();
    };
    events.onopen = () => {
      streamOpenRef.current = true;
      setLiveText("");
      setLiveActivity([]);
      pollFailuresRef.current = 0;
    };
    events.onerror = () => {
      if (!streamOpenRef.current) return;
      streamOpenRef.current = false;
      void load(activeRef.current, { silent: true });
    };
    return () => {
      streamOpenRef.current = false;
      if (changeTimerRef.current !== null) window.clearTimeout(changeTimerRef.current);
      events.close();
    };
  }, [load]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (!streamOpenRef.current) void load(activeRef.current, { silent: true });
    }, 4000);
    const refresh = () => {
      if (document.visibilityState === "visible") void load(activeRef.current, { silent: true });
    };
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", refresh);
      loadAbortRef.current?.abort();
    };
  }, [load]);

  const activeAgent = state?.agents.find((agent) => agent.id === activeId) ?? state?.agents[0];
  const busy = sending || activeAgent?.state === "working" || activeAgent?.state === "queued";
  const elapsed = useElapsed(Boolean(activeAgent?.state === "working" || activeAgent?.state === "queued"));
  const working = activeAgent?.state === "working" || activeAgent?.state === "queued";
  const blocks = useMemo(() => (state ? chatBlocks(state.entries) : []), [state]);
  const tasksById = useMemo(() => new Map((state?.tasks ?? []).map((task) => [task.id, task])), [state?.tasks]);
  const activeAgentTasks = (state?.tasks ?? []).filter(
    (task) => task.recipientAgentId === activeAgent?.id && (task.status === "running" || task.status === "queued"),
  );
  const queuedMessages = activeAgentTasks.filter((task) => !task.callerAgentId && task.status === "queued");
  const activeTask = activeAgentTasks.find((task) => task.status === "running") ?? activeAgentTasks[0];
  const effectiveModel = activeAgent?.modelProvider && activeAgent.modelId
    ? `${activeAgent.modelProvider}|${activeAgent.modelId}`
    : state?.settings.models.defaultProvider && state.settings.models.defaultModel
      ? `${state.settings.models.defaultProvider}|${state.settings.models.defaultModel}`
      : "";

  const selectedModel = state?.models.find((model) => `${model.providerId}|${model.id}` === chatModel);
  const reasoningOptions = useMemo(
    () => ["auto", ...(selectedModel?.reasoning ? selectedModel.efforts : [])] as ReasoningLevel[],
    [selectedModel],
  );

  useEffect(() => {
    setChatModel(effectiveModel);
  }, [activeAgent?.id, effectiveModel]);

  useEffect(() => {
    setChatReasoning(activeAgent?.reasoning ?? "auto");
  }, [activeAgent?.id, activeAgent?.reasoning]);

  const promptModels = useMemo(
    () => (state?.models ?? []).map((model) => ({
      value: `${model.providerId}|${model.id}`,
      label: `${providerLabel(model.providerId, state?.providers ?? [])} / ${model.name}`,
    })),
    [state?.models, state?.providers],
  );

  function handleChatWheel(event: WheelEvent<HTMLElement>) {
    if (!event.deltaY) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target.closest('[data-slot="message-scroller"], .prompt-input')) return;
    if (scrollRef.current) scrollRef.current.scrollTop += event.deltaY;
  }

  async function changeReasoning(value: ReasoningLevel) {
    if (!activeAgent) return;
    const previous = chatReasoning;
    setChatReasoning(value);
    setError(null);
    try {
      await updateAgent(activeAgent.id, { reasoning: value });
      await load(activeAgent.id);
    } catch (caught) {
      setChatReasoning(previous);
      setError(caught instanceof Error ? caught.message : "Reasoning effort could not be changed.");
    }
  }

  async function changeModel(value: string) {
    if (!activeAgent) return;
    const previous = chatModel;
    const previousReasoning = chatReasoning;
    const nextModel = state?.models.find((model) => `${model.providerId}|${model.id}` === value);
    const nextReasoning: ReasoningLevel = chatReasoning === "auto"
      || (Boolean(nextModel?.reasoning) && Boolean(nextModel?.efforts.includes(chatReasoning)))
      ? chatReasoning
      : "auto";
    setChatModel(value);
    setChatReasoning(nextReasoning);
    setError(null);
    try {
      const [providerId, modelId] = value.split("|");
      await updateAgent(activeAgent.id, {
        modelProvider: value ? providerId || null : null,
        modelId: value ? modelId || null : null,
        ...(nextReasoning === chatReasoning ? {} : { reasoning: nextReasoning }),
      });
      await load(activeAgent.id);
    } catch (caught) {
      setChatModel(previous);
      setChatReasoning(previousReasoning);
      setError(caught instanceof Error ? caught.message : "The model could not be changed.");
    }
  }

  const selectAgent = useCallback((id: string) => {
    activeRef.current = id;
    setActiveId(id);
    setLiveText("");
    setLiveActivity([]);
    void load(id);
  }, [load]);

  async function send(text: string, mode: MessageSubmitMode = "queue") {
    if (!activeAgent || !text) return;
    if (!working) {
      setLiveText("");
      setLiveActivity([]);
    }
    setDraft("");
    setSending(true);
    setError(null);
    try {
      await sendMessage(activeAgent.id, text, mode);
      await load(activeAgent.id);
    } catch (caught) {
      setError(readableErrorMessage(caught, "The message could not be sent."));
    } finally {
      setSending(false);
    }
  }

  if (error && !state) {
    return (
      <div className="grid min-h-dvh place-items-center bg-background text-sm text-muted-foreground">
        <div className="grid gap-3 text-center">
          <p role="alert">{error}</p>
          <Button variant="outline" onClick={() => window.location.reload()}>Retry</Button>
        </div>
      </div>
    );
  }
  if (!state || !activeAgent) {
    return (
      <div className="grid min-h-dvh place-items-center bg-background text-sm text-muted-foreground" aria-busy="true">
        <div className="grid gap-2 text-center">
          <span className="mx-auto grid size-10 place-items-center rounded-full bg-muted text-lg">π</span>
          <p>Opening your workspace…</p>
        </div>
      </div>
    );
  }

  const liveToolIds = new Set(
    liveActivity
      .filter((item) => item.id.startsWith("live-tool-"))
      .map((item) => item.id.slice("live-tool-".length)),
  );
  const lastBlock = blocks.at(-1);
  const visibleBlocks = blocks.filter((block) => {
    if (block.kind !== "activity" || !working || !liveActivity.length) return true;
    if (block.entries.some((entry) => entry.kind === "tool" && liveToolIds.has(String(entry.data.toolCallId ?? "")))) {
      return false;
    }
    return !(block === lastBlock && block.entries.some((entry) => entry.kind === "tool" || entry.kind === "reasoning"));
  });

  const normalizedQuery = agentQuery.trim().toLowerCase();
  const filteredAgents = normalizedQuery
    ? state.agents.filter(
        (agent) =>
          agent.name.toLowerCase().includes(normalizedQuery) ||
          agent.purpose.toLowerCase().includes(normalizedQuery),
      )
    : state.agents;
  const leadAgents = filteredAgents.filter((agent) => agent.lead);
  const specialistAgents = filteredAgents.filter((agent) => !agent.lead);
  const runningSpecialists = state.agents.filter(
    (agent) => !agent.lead && (agent.state === "working" || agent.state === "queued"),
  ).length;
  const brandName = state.settings.general.name;

  return (
    <div className="flex h-dvh min-h-0 w-full flex-col overflow-hidden bg-background text-foreground" data-testid="app-shell">
      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-border bg-card/80 px-3 backdrop-blur-sm md:hidden">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <Button variant="ghost" size="icon" className="size-8 shrink-0" aria-label="Agents" onClick={() => setAgentsOpen(true)}>
            <Menu className="size-4" />
          </Button>
          <span className="grid size-6 shrink-0 place-items-center rounded-lg bg-primary text-xs font-bold text-primary-foreground">π</span>
          <span className="truncate text-sm font-semibold">{brandName}</span>
          <div className="flex min-w-0 items-center gap-1.5">
            {!activeAgent.lead ? (
              <>
                <span className="size-1.5 shrink-0 rounded-full bg-success" />
                <span className="truncate text-xs font-medium text-muted-foreground">{activeAgent.name}</span>
              </>
            ) : null}
            <span className="shrink-0 rounded-full bg-accent px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.12em] text-accent-foreground">
              {activeAgent.lead ? "Lead" : "Agent"}
            </span>
          </div>
        </div>
        <div className="ml-auto flex shrink-0 items-center">
          <Button
            variant="ghost"
            size="icon"
            className="size-8"
            aria-label="Bot settings"
            onClick={() => setBotSettingsOpen(true)}
          >
            <Bot className="size-4" />
          </Button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <aside className="hidden w-64 shrink-0 flex-col bg-background p-3 md:flex">
          <div className="mb-3 flex items-center justify-between px-1">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-primary text-sm font-bold text-primary-foreground shadow-xs">
                π
              </span>
              <div className="min-w-0">
                <div className="truncate text-sm font-bold leading-none tracking-tight text-foreground">{brandName}</div>
                <div className="mt-1 text-[10px] font-medium text-muted-foreground">
                  {state.agents.length} {state.agents.length === 1 ? "agent" : "agents"} ready
                </div>
              </div>
            </div>
          </div>

          <div className="mb-3">
            <Input
              aria-label="Search agents"
              placeholder="Search agents"
              value={agentQuery}
              onChange={setAgentQuery}
              leftIcon={<Search className="size-3.5" />}
            />
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto pr-0.5">
            {leadAgents.length ? (
              <div className="space-y-1">
                <div className="px-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  Lead
                </div>
                {leadAgents.map((agent) => (
                  <AgentRow key={agent.id} agent={agent} selected={agent.id === activeAgent.id} onSelect={() => selectAgent(agent.id)} />
                ))}
              </div>
            ) : null}

            {specialistAgents.length ? (
              <div className="space-y-1">
                <div className="flex items-center justify-between px-2">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                    Specialists
                  </span>
                  {runningSpecialists > 0 ? (
                    <span className="rounded-full bg-warning/15 px-1.5 py-0.5 text-[10px] font-medium text-warning">
                      {runningSpecialists} running
                    </span>
                  ) : null}
                </div>
                {specialistAgents.map((agent) => (
                  <AgentRow key={agent.id} agent={agent} selected={agent.id === activeAgent.id} onSelect={() => selectAgent(agent.id)} />
                ))}
              </div>
            ) : null}

            {!filteredAgents.length ? (
              <p className="px-2 py-4 text-center text-xs text-muted-foreground">No matching agents.</p>
            ) : null}
          </div>

          <div className="mt-3 space-y-2 border-t border-border pt-3">
            <Button
              variant="outline"
              className="piko-card h-9 w-full justify-center gap-1.5 rounded-2xl border-border bg-card text-xs font-semibold hover:bg-card/80"
              onClick={() => setNewOpen(true)}
            >
              <Plus className="size-3.5" />
              New agent
            </Button>
            <AccountMenu user={state.user} onSettings={() => navigate("/settings")} />
          </div>
        </aside>

        <main className="flex min-w-0 flex-1 flex-col overflow-hidden bg-background md:p-2.5 md:pl-0" onWheel={handleChatWheel}>
          <div className="piko-canvas flex min-h-0 flex-1 flex-col overflow-hidden bg-card md:rounded-[20px] md:border md:border-border">
            <header className="hidden h-14 shrink-0 items-center justify-between gap-3 border-b border-border px-4 md:flex">
              <div className="flex min-w-0 items-center gap-3">
                <AgentFace agent={activeAgent} size={32} />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-semibold text-foreground">{activeAgent.name}</span>
                    <span className="rounded-full bg-accent px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-accent-foreground">
                      {activeAgent.lead ? "Lead" : "Specialist"}
                    </span>
                  </div>
                  <p className="truncate text-[11px] text-muted-foreground">
                    {activeAgent.purpose && !(activeAgent.lead && activeAgent.purpose.trim().toLowerCase() === "lead")
                      ? activeAgent.purpose
                      : activeAgent.lead
                        ? "Orchestrates tasks and delegates to specialists"
                        : "Ready to assist"}
                  </p>
                </div>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="h-8 gap-1.5 rounded-xl border-border bg-background/60 px-3 text-xs font-medium"
                aria-label="Bot settings"
                onClick={() => setBotSettingsOpen(true)}
              >
                <Bot className="size-3.5" />
                <span>Bot settings</span>
              </Button>
            </header>

            <MessageScroller
              className="min-h-0 w-full flex-1 bg-card"
              viewportRef={scrollRef}
              label={`${activeAgent.name} thread`}
              busy={working}
              navigation={wide ? "rail" : undefined}
              followOutput
              viewportClassName="px-3 py-4 sm:px-6"
              contentClassName="flex min-h-full flex-col gap-3"
            >
              <MessageGroup
                spacing="default"
                className={`mx-auto w-full max-w-3xl px-1 py-2 sm:px-2${!state.entries.length && !working ? " min-h-[calc(100dvh-12rem)]" : ""}`}
              >
                {visibleBlocks.map((block) =>
                  block.kind === "activity" ? (
                    <ActivityBlock key={block.key} entries={block.entries} />
                  ) : (
                    block.entries.map((entry) => (
                      <PersistedEntry
                        key={entry.id}
                        entry={entry}
                        agents={state.agents}
                        tasksById={tasksById}
                        activeAgent={activeAgent}
                        onOpenAgent={selectAgent}
                      />
                    ))
                  ),
                )}
                {working && liveActivity.length ? (
                  <div className="mt-1 w-full max-w-[560px]">
                    <AgentActivity
                      items={liveActivity}
                      status="working"
                      defaultOpen
                      renderWorkingStatus={({ label }) => (
                        elapsed >= 8 ? <AgentProgress label="Working" elapsedSeconds={elapsed} /> : <ThinkingShimmer>{label}</ThinkingShimmer>
                      )}
                      maxHeight={220}
                      summary={`${liveActivity.length} ${liveActivity.length === 1 ? "step" : "steps"}`}
                    />
                  </div>
                ) : null}
                {working && !liveActivity.length && !liveText ? <LoadingRow elapsed={elapsed} /> : null}
                {working && liveText ? (
                  <Message from="assistant">
                    <AvatarForMessage agent={activeAgent} />
                    <MessageContent className="w-full">
                      <StreamingResponse status="streaming" copyText={liveText} showActions={false} className="max-w-[560px]">
                        <div className="reading-prose" data-testid="assistant-bubble"><Markdown>{liveText}</Markdown></div>
                      </StreamingResponse>
                    </MessageContent>
                  </Message>
                ) : null}
                {!state.entries.length && !working ? (
                  <div className="grid min-h-60 flex-1 place-items-center text-center">
                    <div className="flex max-w-sm flex-col items-center">
                      <div className="piko-stage grid size-24 place-items-center rounded-3xl">
                        <AgentFace agent={activeAgent} size={64} />
                      </div>
                      <h1 className="mt-4 text-base font-semibold tracking-tight">Start with {activeAgent.name}</h1>
                      <p className="mt-1 text-sm text-muted-foreground">Ask a question, set a task, or ask for a specialist agent.</p>
                    </div>
                  </div>
                ) : null}
              </MessageGroup>
            </MessageScroller>

            {error ? <p className="chat-column mb-2 text-sm text-destructive" role="alert">{error}</p> : null}
            {queuedMessages.length > 0 ? (
              <div className="chat-column mb-2 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground" aria-live="polite">
                <span className="rounded-full bg-warning/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-warning">
                  {queuedMessages.length} queued
                </span>
                {queuedMessages.map((task) => (
                  <span key={task.id} className="max-w-xs truncate rounded-full border border-border bg-background/70 px-2.5 py-0.5 text-[11px] text-foreground">
                    {task.instruction}
                  </span>
                ))}
              </div>
            ) : null}
            <ChainBar state={state} onOpen={selectAgent} onChanged={() => void load(activeRef.current)} />
            <PromptInput
              className="prompt-input chat-column chat-composer"
              value={draft}
              onValueChange={setDraft}
              models={promptModels}
              model={chatModel}
              onModelChange={(value) => void changeModel(value)}
              leadingAction={(
                <ReasoningControl
                  value={chatReasoning}
                  options={reasoningOptions}
                  onChange={(value) => void changeReasoning(value)}
                  disabled={Boolean(busy) || !selectedModel?.reasoning}
                />
              )}
              onSubmit={(value) => void send(value, "queue")}
              onSteer={(value) => void send(value, "steer")}
              loading={Boolean(busy)}
              onStop={() => {
                if (activeAgentTasks.length > 0) {
                  void Promise.all(activeAgentTasks.map((task) => stopChain(task.rootTaskId)))
                    .then(() => void load(activeRef.current));
                } else if (activeTask) {
                  void stopChain(activeTask.rootTaskId).then(() => void load(activeRef.current));
                }
              }}
              aria-label={`Message ${activeAgent.name}`}
              placeholder={`Message ${activeAgent.name}`}
              labels={{ send: "Send message", queue: "Queue next", steer: "Steer now", chooseModel: "Model" }}
              minRows={1}
              maxRows={12}
            />
          </div>
        </main>
      </div>

      <AgentsSheet
        open={agentsOpen}
        onOpenChange={setAgentsOpen}
        state={state}
        activeId={activeAgent.id}
        onSelect={selectAgent}
        onNew={() => setNewOpen(true)}
      />
      <NewAgent open={newOpen} onOpenChange={setNewOpen} state={state} onCreated={selectAgent} />
      <BotSettings
        open={botSettingsOpen}
        onOpenChange={setBotSettingsOpen}
        agent={activeAgent}
        state={state}
        onSaved={() => void load(activeAgent.id)}
        onDeleted={() => {
          const lead = state.agents.find((agent) => agent.lead);
          if (!lead) return;
          activeRef.current = lead.id;
          setActiveId(lead.id);
          localStorage.setItem(ACTIVE_AGENT_STORAGE, lead.id);
          setLiveText("");
          setLiveActivity([]);
          void load(lead.id);
        }}
      />
      <UpdateToast controller={updateController} />
    </div>
  );
}
