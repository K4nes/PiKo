import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogTitle,
} from "@ui-sdk/react/dialog";
import type { Agent, AppState, Entry, Task } from "../shared/types";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs";
import { createAgent, getState, sendMessage, signOut, stopChain, Unauthorized, updateAgent } from "./api";
import Login from "./Login";
import Settings from "./Settings";
import { applyAppearance } from "./api";
import { MemoryList } from "./Memory";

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

function Avatar({ agent, size = 26 }: { agent: Pick<Agent, "name" | "avatar">; size?: number }) {
  return (
    <span
      className="avatar"
      data-tone={agent.avatar}
      style={{ width: size, height: size, fontSize: Math.max(9, Math.round(size * 0.38)) }}
      aria-hidden="true"
    >
      {initials(agent.name)}
    </span>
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
    <button
      type="button"
      className="agent-row"
      data-selected={selected ? "yes" : "no"}
      data-state={agent.state}
      onClick={onSelect}
    >
      <Avatar agent={agent} />
      <span className="agent-copy">
        <span className="agent-top">
          <span className="agent-name">{agent.name}</span>
          <span className="agent-time">{agent.state === "idle" ? "" : time(Date.now())}</span>
        </span>
        <span className="agent-state">
          <span className="state-dot" />
          <span className="agent-task">{agent.task ?? "Idle"}</span>
        </span>
      </span>
    </button>
  );
}

function ToolCard({ entry }: { entry: Entry }) {
  const name = String(entry.data.name ?? "tool");
  const content = String(entry.data.content ?? "");
  const isError = entry.data.isError === true;
  return (
    <div className="tool-card" data-error={isError ? "yes" : "no"} data-testid="tool-card">
      <div className="tool-head">
        <span className="tool-name">{name}</span>
        <span className="tool-kind">tool</span>
      </div>
      <p className="tool-result">{content}</p>
    </div>
  );
}

function HandoffCard({ entry, task, agent }: { entry: Entry; task?: Task; agent?: Agent }) {
  const toName = String(entry.data.toName ?? "agent");
  const instruction = String(entry.data.instruction ?? "");
  const status = task?.status ?? String(entry.data.status ?? "queued");
  const label =
    status === "running" ? "Working" : status === "queued" ? "Queued" : status === "done" ? "Done" : status === "failed" ? "Failed" : status === "stopped" ? "Stopped" : "Queued";
  return (
    <div className="handoff-card" data-status={status} data-testid="handoff-card">
      <div className="handoff-head">
        {agent ? <Avatar agent={agent} size={20} /> : null}
        <span className="handoff-from">{agent?.name ?? "Agent"}</span>
        <span className="handoff-arrow">→</span>
        <span className="handoff-to">{toName}</span>
        <span className="handoff-status">{label}</span>
      </div>
      <p>{instruction}</p>
    </div>
  );
}

function ResultCard({ entry }: { entry: Entry }) {
  const from = String(entry.data.from ?? "agent");
  const text = String(entry.data.text ?? "");
  const isError = entry.data.error === true;
  return (
    <div className="result-card" data-error={isError ? "yes" : "no"} data-testid="result-card">
      <span className="result-from">Result from {from}</span>
      <p>{text}</p>
    </div>
  );
}

function EntryView({ entry, state, activeAgent }: { entry: Entry; state: AppState; activeAgent: Agent }) {
  if (entry.kind === "user") {
    const from = typeof entry.data.from === "string" ? entry.data.from : "";
    return (
      <div className="message" data-tone={from ? "task" : "user"}>
        <div className="bubble" data-testid={from ? "task-message" : undefined}>
          {from ? <span className="task-from">Task from {from}</span> : null}
          {String(entry.data.text ?? "")}
        </div>
      </div>
    );
  }
  if (entry.kind === "assistant") {
    const text = String(entry.data.text ?? "");
    if (!text) return null;
    return (
      <div className="message">
        <div className="bubble" data-testid="assistant-bubble">{text}</div>
      </div>
    );
  }
  if (entry.kind === "tool") return <ToolCard entry={entry} />;
  if (entry.kind === "handoff") {
    const task = state.tasks.find((item) => item.id === entry.data.taskId);
    return <HandoffCard entry={entry} task={task} agent={activeAgent} />;
  }
  if (entry.kind === "result") return <ResultCard entry={entry} />;
  if (entry.kind === "error") {
    return (
      <div className="error-card" role="alert">
        {String(entry.data.text ?? "Something went wrong.")}
      </div>
    );
  }
  if (entry.kind === "system") {
    return <div className="system-line">{String(entry.data.text ?? "")}</div>;
  }
  return null;
}

const AVATAR_TONES = ["amber", "teal", "violet", "blue", "rose", "green"];

function NewAgentDialog({
  open,
  onOpenChange,
  state,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  state: AppState;
  onCreated: (id: string) => void;
}) {
  const [name, setName] = useState("");
  const [purpose, setPurpose] = useState("");
  const [avatar, setAvatar] = useState("teal");
  const [model, setModel] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName("");
    setPurpose("");
    setAvatar("teal");
    setModel(
      state.settings.models.defaultProvider && state.settings.models.defaultModel
        ? `${state.settings.models.defaultProvider}|${state.settings.models.defaultModel}`
        : "",
    );
    setError(null);
    setBusy(false);
  }, [open, state.settings.models.defaultProvider, state.settings.models.defaultModel]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim()) {
      setError("Name is required.");
      return;
    }
    setBusy(true);
    setError(null);
    const [providerId, modelId] = model.split("|");
    try {
      const result = (await createAgent({
        name,
        purpose,
        avatar,
        modelProvider: providerId || null,
        modelId: modelId || null,
      })) as { agent: { id: string } };
      onCreated(result.agent.id);
      onOpenChange(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Agent creation failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogBackdrop className="dialog-backdrop" />
      <DialogContent className="new-agent-dialog">
        <div className="dialog-head">
          <DialogTitle>New agent</DialogTitle>
          <DialogClose className="dialog-close" aria-label="Close">
            ×
          </DialogClose>
        </div>
        <form className="new-agent-form" onSubmit={(event) => void submit(event)}>
          <div className="avatar-preview">
            <Avatar agent={{ name: name || "New agent", avatar }} size={64} />
            <div className="avatar-tones" role="group" aria-label="Avatar tone">
              {AVATAR_TONES.map((tone) => (
                <button
                  key={tone}
                  type="button"
                  className="tone"
                  data-tone={tone}
                  data-selected={avatar === tone ? "yes" : "no"}
                  aria-label={`Avatar ${tone}`}
                  aria-pressed={avatar === tone}
                  onClick={() => setAvatar(tone)}
                />
              ))}
            </div>
          </div>
          <label className="field">
            <span>Name</span>
            <input
              aria-label="Name"
              className="settings-input"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Research"
              autoFocus
            />
          </label>
          <label className="field">
            <span>Purpose</span>
            <input
              aria-label="Purpose"
              className="settings-input"
              value={purpose}
              onChange={(event) => setPurpose(event.target.value)}
              placeholder="Finds and checks sources"
            />
          </label>
          <label className="field">
            <span>Model</span>
            <select
              className="settings-input"
              aria-label="Model"
              value={model}
              onChange={(event) => setModel(event.target.value)}
            >
              <option value="">App default</option>
              {state.models.map((item) => (
                <option key={`${item.providerId}:${item.id}`} value={`${item.providerId}|${item.id}`}>
                  {item.providerId} / {item.name}
                </option>
              ))}
            </select>
          </label>
          {error ? (
            <p className="form-error" role="alert">
              {error}
            </p>
          ) : null}
          <button type="submit" className="btn-primary create-agent" disabled={busy}>
            Create agent
          </button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function AgentsDialog({
  open,
  onOpenChange,
  state,
  onSelect,
  onNew,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  state: AppState;
  onSelect: (id: string) => void;
  onNew: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogBackdrop className="dialog-backdrop" />
      <DialogContent className="agents-dialog">
        <div className="dialog-head">
          <DialogTitle>Agents</DialogTitle>
          <DialogClose className="dialog-close" aria-label="Close">
            ×
          </DialogClose>
        </div>
        <div className="mobile-roster">
          {state.agents.map((agent) => (
            <AgentRow
              key={agent.id}
              agent={agent}
              selected={agent.id === state.activeAgentId}
              onSelect={() => {
                onSelect(agent.id);
                onOpenChange(false);
              }}
            />
          ))}
        </div>
        <button
          type="button"
          className="new-agent mobile-new-agent"
          onClick={() => {
            onOpenChange(false);
            onNew();
          }}
        >
          + New agent
        </button>
        <button type="button" className="btn-secondary mobile-signout" onClick={() => void signOut()}>
          Sign out
        </button>
      </DialogContent>
    </Dialog>
  );
}

function AgentSettings({
  open,
  onOpenChange,
  agent,
  state,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  agent: Agent;
  state: AppState;
  onSaved: () => void;
}) {
  const [tab, setTab] = useState("profile");
  const [name, setName] = useState(agent.name);
  const [purpose, setPurpose] = useState(agent.purpose);
  const [avatar, setAvatar] = useState(agent.avatar);
  const [model, setModel] = useState(
    agent.modelProvider && agent.modelId ? `${agent.modelProvider}|${agent.modelId}` : "",
  );
  const [instructions, setInstructions] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(agent.name);
    setPurpose(agent.purpose);
    setAvatar(agent.avatar);
    setModel(agent.modelProvider && agent.modelId ? `${agent.modelProvider}|${agent.modelId}` : "");
    setTab("profile");
    setMessage(null);
    setError(null);
    setInstructions(agent.instructions);
  }, [open, agent.id]);

  async function save() {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      if (tab === "profile") {
        const [providerId, modelId] = model.split("|");
        await updateAgent(agent.id, {
          name,
          purpose,
          avatar,
          modelProvider: providerId || null,
          modelId: modelId || null,
        });
        onSaved();
        setMessage("Profile saved.");
      } else {
        await updateAgent(agent.id, { instructions });
        onSaved();
        setMessage("Mind saved.");
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Save failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogBackdrop className="dialog-backdrop" />
      <DialogContent className="agent-sheet">
        <div className="agent-sheet-head">
          <div className="agent-sheet-top">
            <span className="over">Bot settings</span>
            <DialogClose className="dialog-close" aria-label="Close">
              ×
            </DialogClose>
          </div>
          <div className="agent-identity">
            <Avatar agent={{ name, avatar }} size={28} />
            <div>
              <DialogTitle>{name || agent.name}</DialogTitle>
              <div className="agent-identity-purpose">{purpose || (agent.lead ? "Lead" : "Agent")}</div>
            </div>
          </div>
          <Tabs defaultValue="profile" className="agent-tabs" onValueChange={(value) => setTab(value ?? "profile")}>
            <TabsList aria-label="Agent settings">
              <TabsTab value="profile">Profile</TabsTab>
              <TabsTab value="mind">Mind</TabsTab>
            <TabsTab value="memory">Memory</TabsTab>
            </TabsList>
            <TabsPanel value="profile">
              <div className="agent-profile">
                <div className="avatar-preview">
                  <Avatar agent={{ name, avatar }} size={64} />
                  <div className="avatar-tones" role="group" aria-label="Avatar tone">
                    {AVATAR_TONES.map((tone) => (
                      <button
                        key={tone}
                        type="button"
                        className="tone"
                        data-tone={tone}
                        data-selected={avatar === tone ? "yes" : "no"}
                        aria-label={`Avatar ${tone}`}
                        aria-pressed={avatar === tone}
                        onClick={() => setAvatar(tone)}
                      />
                    ))}
                  </div>
                </div>
                <label className="field">
                  <span>Name</span>
                  <input
                    className="settings-input"
                    aria-label="Agent name"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                  />
                </label>
                <label className="field">
                  <span>Purpose</span>
                  <input
                    className="settings-input"
                    aria-label="Agent purpose"
                    value={purpose}
                    onChange={(event) => setPurpose(event.target.value)}
                  />
                </label>
                <label className="field">
                  <span>Model</span>
                  <select
                    className="settings-input"
                    aria-label="Agent model"
                    value={model}
                    onChange={(event) => setModel(event.target.value)}
                  >
                    <option value="">App default</option>
                    {state.models.map((item) => (
                      <option key={`${item.providerId}:${item.id}`} value={`${item.providerId}|${item.id}`}>
                        {item.providerId} / {item.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </TabsPanel>
            <TabsPanel value="mind">
              <label className="field mind-field">
                <span>Instructions</span>
                <textarea
                  className="settings-input mind-input"
                  aria-label="Mind instructions"
                  placeholder="How this agent thinks, decides and writes."
                  value={instructions}
                  onChange={(event) => setInstructions(event.target.value)}
                />
              </label>
            </TabsPanel>
            <TabsPanel value="memory">
              <MemoryList
                facts={state.memory.filter((fact) => fact.agentId === agent.id)}
                onChanged={onSaved}
                empty="This agent has not stored anything."
              />
            </TabsPanel>
          </Tabs>
        </div>
        <div className="agent-sheet-footer">
          {tab === "memory" ? (
            <span className="form-message">Facts save and delete immediately.</span>
          ) : error ? (
            <span className="form-message" data-tone="error" role="alert">
              {error}
            </span>
          ) : message ? (
            <span className="form-message" role="status">{message}</span>
          ) : (
            <span className="form-message">Changes save to this agent.</span>
          )}
          {tab === "memory" ? null : (
            <button type="button" className="btn-primary" disabled={busy} onClick={() => void save()}>
              Save
            </button>
          )}
        </div>
      </DialogContent>
    </Dialog>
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
    <div className="chain-bar" data-testid="chain-bar" data-failed={failed ? "yes" : "no"}>
      <span className="chain-dot" data-active={active ? "yes" : "no"} />
      <span className="chain-label">{label}</span>
      <span className="chain-links">
        {recipients.map((agent) => (
          <button
            key={agent.id}
            type="button"
            className="tlink"
            aria-label={`Open ${agent.name} thread`}
            onClick={() => onOpen(agent.id)}
          >
            {agent.name}
          </button>
        ))}
      </span>
      {active ? (
        <button
          type="button"
          className="chain-stop"
          aria-label="Stop chain"
          onClick={() => {
            void stopChain(chain.root.rootTaskId).then(onChanged);
          }}
        >
          Stop
        </button>
      ) : null}
    </div>
  );
}

function Workspace() {
  const [state, setState] = useState<AppState | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [live, setLive] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [agentsOpen, setAgentsOpen] = useState(false);
  const [agentSettingsOpen, setAgentSettingsOpen] = useState(false);
  const activeRef = useRef<string | null>(null);
  const lastAssistantRef = useRef<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async (agentId?: string | null) => {
    const previousActive = activeRef.current;
    try {
      let next = await getState(agentId ?? localStorage.getItem("pi.activeAgent") ?? undefined);
      if (!agentId && next.settings.general.startPage === "settings") {
        window.location.assign("/settings");
        return;
      }
      if (!agentId && next.settings.general.startPage === "lead") {
        const lead = next.agents.find((agent) => agent.lead);
        if (lead) next = await getState(lead.id);
      }
      setState(next);
      setActiveId(next.activeAgentId);
      activeRef.current = next.activeAgentId;
      localStorage.setItem("pi.activeAgent", next.activeAgentId);
      document.documentElement.dataset.reduceMotion = String(next.settings.general.reduceMotion);
      applyAppearance(next.settings.appearance);
      document.title = next.settings.general.name;
      const agent = next.agents.find((item) => item.id === next.activeAgentId);
      const lastAssistant = [...next.entries]
        .reverse()
        .find((entry) => entry.agentId === next.activeAgentId && entry.kind === "assistant");
      const lastAssistantId = lastAssistant?.id ?? null;
      // Polling must not erase a partial reply while its task is still running.
      if (previousActive !== next.activeAgentId || agent?.state !== "working" || lastAssistantId !== lastAssistantRef.current) {
        setLive("");
      }
      lastAssistantRef.current = lastAssistantId;
      if (agent?.state !== "working") setSending(false);
      setError(null);
    } catch (caught) {
      if (caught instanceof Unauthorized) {
        window.location.assign("/login");
        return;
      }
      setError(caught instanceof Error ? caught.message : "The workspace could not load.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const events = new EventSource("/api/stream");
    events.onmessage = (message) => {
      let event: { type?: string; agentId?: string; text?: string };
      try {
        event = JSON.parse(message.data) as typeof event;
      } catch {
        return;
      }
      if (event.type === "delta" && event.agentId === activeRef.current) {
        setLive((current) => current + (event.text ?? ""));
      } else if (event.type === "change") {
        void load(activeRef.current);
      }
    };
    events.onerror = () => {
      // EventSource reconnects; the next change or reload refetches state.
    };
    return () => events.close();
  }, [load]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [state?.entries.length, live]);

  const activeAgent = state?.agents.find((agent) => agent.id === activeId) ?? state?.agents[0];
  const busy = sending || activeAgent?.state === "working" || activeAgent?.state === "queued";

  useEffect(() => {
    const timer = setInterval(() => {
      void load(activeRef.current);
    }, 4000);
    return () => clearInterval(timer);
  }, [load]);

  async function send() {
    if (!activeAgent || !draft.trim() || busy) return;
    const text = draft.trim();
    setDraft("");
    setLive("");
    setSending(true);
    try {
      await sendMessage(activeAgent.id, text);
      await load(activeAgent.id);
    } catch (caught) {
      setSending(false);
      setError(caught instanceof Error ? caught.message : "The message could not be sent.");
    }
  }

  if (error && !state) {
    return (
      <div className="boot">
        <p role="alert">{error}</p>
        <button type="button" onClick={() => window.location.reload()}>
          Retry
        </button>
      </div>
    );
  }

  if (!state || !activeAgent) {
    return (
      <div className="boot" aria-busy="true">
        <span className="boot-mark">π</span>
        <p>Opening your workspace…</p>
      </div>
    );
  }

  return (
    <div className="app" data-testid="app-shell">
      <header className="chrome">
        <div className="chrome-l">
          <span className="brand">
            <span className="bmark">π</span>{state.settings.general.name}
          </span>
        </div>
        <div className="chrome-r">
          <span className="dot" />
          <span className="title">{activeAgent.name}</span>
          <span className="role">{activeAgent.lead ? "Lead" : "Agent"}</span>
          <button
            type="button"
            className="chrome-icon agent-settings-button"
            aria-label="Agent settings"
            onClick={() => setAgentSettingsOpen(true)}
          >
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
              <circle cx="8" cy="5.2" r="2.6" fill="none" stroke="currentColor" strokeWidth="1.2" />
              <path d="M3.4 13c.5-2.4 2.2-3.6 4.6-3.6s4.1 1.2 4.6 3.6" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
            </svg>
          </button>
          <span className="spacer" />
          <button
            type="button"
            className="chrome-agents"
            aria-label="Agents"
            onClick={() => setAgentsOpen(true)}
          >
            Agents
          </button>
          <button
            type="button"
            className="chrome-icon"
            aria-label="Settings"
            onClick={() => window.location.assign("/settings")}
          >
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
              <path d="M2 4h12M2 8h12M2 12h12" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
              <path d="M6 2.5v3M10 6.5v3M5 10.5v3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
            </svg>
          </button>
          <button
            type="button"
            className="chrome-signout"
            onClick={() => {
              void signOut();
            }}
          >
            Sign out
          </button>
        </div>
      </header>
      <div className="body">
        <aside className="sidebar" aria-label="Agents">
          <div className="search" aria-hidden="true">
            <svg viewBox="0 0 16 16">
              <circle cx="7" cy="7" r="4.2" fill="none" stroke="currentColor" strokeWidth="1.3" />
              <path d="M10.2 10.2L13.5 13.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
            </svg>
            Search agents
          </div>
          <div className="roster">
            {state.agents.map((agent) => (
              <AgentRow
                key={agent.id}
                agent={agent}
                selected={agent.id === activeAgent.id}
                onSelect={() => {
                  setActiveId(agent.id);
                  activeRef.current = agent.id;
                  setLive("");
                  void load(agent.id);
                }}
              />
            ))}
            <button type="button" className="new-agent" onClick={() => setNewOpen(true)}>
              <span aria-hidden="true">+</span> New agent
            </button>
          </div>
          <div className="user">
            <span className="avatar" data-tone="slate" aria-hidden="true">
              {initials(state.user.name)}
            </span>
            <span className="user-copy">
              <span className="user-name">{state.user.name}</span>
              <span className="user-email">{state.user.email}</span>
            </span>
            <button
              type="button"
              className="signout"
              aria-label="Sign out"
              onClick={() => {
                void signOut();
              }}
            >
              Sign out
            </button>
          </div>
        </aside>
        <main className="main">
          <div className="thread" ref={scrollRef}>
            {state.entries.length === 0 && !live ? (
              <div className="empty">
                <span className="empty-mark" aria-hidden="true">
                  π
                </span>
                <h1>Start with {activeAgent.name}</h1>
                <p>Ask a question, set a task, or ask for a specialist agent.</p>
              </div>
            ) : null}
            {state.entries.map((entry) => (
              <EntryView key={entry.id} entry={entry} state={state} activeAgent={activeAgent} />
            ))}
            {live ? (
              <div className="message" data-live="true">
                <div className="bubble" data-testid="assistant-bubble">{live}</div>
              </div>
            ) : null}
          </div>
          <div className="composer-wrap">
            {activeAgent.lead ? (
              <ChainBar
                state={state}
                onOpen={(id) => {
                  setActiveId(id);
                  activeRef.current = id;
                  void load(id);
                }}
                onChanged={() => void load(activeAgent.id)}
              />
            ) : null}
            <div className="composer" data-busy={busy ? "yes" : "no"}>
              <button type="button" className="composer-plus" aria-label="Attach a file" disabled>
                <svg viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M8 3v10M3 8h10" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
                </svg>
              </button>
              <textarea
                className="composer-input"
                aria-label={`Message ${activeAgent.name}`}
                placeholder={`Message ${activeAgent.name}`}
                rows={1}
                value={draft}
                disabled={busy}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    void send();
                  }
                }}
              />
              <button
                type="button"
                className="composer-send"
                aria-label="Send message"
                disabled={busy || !draft.trim()}
                onClick={() => {
                  void send();
                }}
              >
                <svg viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M8 12.5V3.5M4.5 7L8 3.5 11.5 7" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            </div>
          </div>
        </main>
      </div>
      <AgentSettings
        open={agentSettingsOpen}
        onOpenChange={setAgentSettingsOpen}
        agent={activeAgent}
        state={state}
        onSaved={() => void load(activeAgent.id)}
      />
      <NewAgentDialog
        open={newOpen}
        onOpenChange={setNewOpen}
        state={state}
        onCreated={(id) => {
          void load(id);
        }}
      />
      <AgentsDialog
        open={agentsOpen}
        onOpenChange={setAgentsOpen}
        state={state}
        onSelect={(id) => {
          setActiveId(id);
          activeRef.current = id;
          void load(id);
        }}
        onNew={() => setNewOpen(true)}
      />
    </div>
  );
}

export default function App() {
  if (window.location.pathname === "/login") return <Login />;
  if (window.location.pathname.startsWith("/settings")) return <Settings />;
  return <Workspace />;
}
