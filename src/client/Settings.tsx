import { useEffect, useMemo, useState } from "react";
import type { AppState, Provider } from "../shared/types";
import { MemoryIndex } from "./Memory";
import { Switch, SwitchThumb } from "@ui-sdk/react/switch";
import { applyAppearance, updateAppearance, updateGeneralSettings } from "./api";
import {
  getState,
  saveDefaultModel,
  saveProvider,
  signOut,
  testProvider,
  Unauthorized,
} from "./api";

type ProviderId = "openrouter" | "custom";

const PROVIDERS: { id: ProviderId; name: string }[] = [
  { id: "openrouter", name: "OpenRouter" },
  { id: "custom", name: "Custom" },
];

function context(value: number | null): string {
  if (!value) return "";
  if (value >= 1_000_000) return `${Math.round(value / 1_000_000)}M`;
  if (value >= 1_000) return `${Math.round(value / 1_000)}K`;
  return String(value);
}

function GeneralSettings({ state, onSaved }: { state: AppState; onSaved: () => Promise<void> | void }) {
  const [name, setName] = useState(state.settings.general.name);
  const [timezone, setTimezone] = useState(state.settings.general.timezone);
  const [startPage, setStartPage] = useState(state.settings.general.startPage);
  const [reduceMotion, setReduceMotion] = useState(state.settings.general.reduceMotion);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setName(state.settings.general.name);
    setTimezone(state.settings.general.timezone);
    setStartPage(state.settings.general.startPage);
    setReduceMotion(state.settings.general.reduceMotion);
  }, [state.settings.general]);

  async function save() {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await updateGeneralSettings({ name, timezone, startPage, reduceMotion });
      await onSaved();
      document.title = name;
      setMessage("General settings saved.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Save failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="general-layout">
      <div className="general-column">
        <section className="settings-section">
          <div className="section-head"><h2>Account</h2></div>
          <div className="settings-row">
            <div className="row-copy">
              <div className="row-title">{state.user.name}</div>
              <div className="row-help">{state.user.email} · signed in on this device</div>
            </div>
            <button type="button" className="btn-secondary" onClick={() => void signOut()}>
              Sign out
            </button>
          </div>
        </section>
        <section className="settings-section">
          <div className="section-head"><h2>General</h2></div>
          <div className="settings-row">
            <div className="row-copy">
              <div className="row-title">App name</div>
              <div className="row-help">Shown in the window title and in every agent's context.</div>
            </div>
            <input
              className="settings-input"
              aria-label="App name"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <div className="settings-row">
            <div className="row-copy">
              <div className="row-title">Timezone</div>
              <div className="row-help">Used for the current time agents see.</div>
            </div>
            <input
              className="settings-input"
              aria-label="Timezone"
              value={timezone}
              placeholder="America/New_York"
              onChange={(event) => setTimezone(event.target.value)}
            />
          </div>
          <div className="settings-row">
            <div className="row-copy">
              <div className="row-title">Start page</div>
              <div className="row-help">The view that opens after launch.</div>
            </div>
            <select
              className="settings-select"
              aria-label="Start page"
              value={startPage}
              onChange={(event) => setStartPage(event.target.value as "lead" | "last" | "settings")}
            >
              <option value="lead">Lead thread</option>
              <option value="last">Last agent</option>
              <option value="settings">Settings</option>
            </select>
          </div>
        </section>
        <section className="settings-section">
          <div className="section-head"><h2>Motion</h2></div>
          <div className="settings-row">
            <div className="row-copy">
              <div className="row-title">Reduce motion</div>
              <div className="row-help">Transitions become instant changes.</div>
            </div>
            <Switch
              className="settings-switch"
              aria-label="Reduce motion"
              checked={reduceMotion}
              onCheckedChange={(checked) => setReduceMotion(checked)}
            >
              <SwitchThumb />
            </Switch>
          </div>
        </section>
        <div className="settings-actions general-actions">
          <button type="button" className="btn-primary" disabled={busy} onClick={() => void save()}>
            Save changes
          </button>
          {error ? (
            <span className="form-message" data-tone="error" role="alert">{error}</span>
          ) : message ? (
            <span className="form-message" data-tone="ok" role="status">{message}</span>
          ) : null}
        </div>
      </div>
      <aside className="general-rail">
        <section className="settings-section">
          <div className="section-head"><h2>This device</h2></div>
          <div className="kv"><span>Build</span><span className="kn">{state.runtime.build}</span></div>
          <div className="kv"><span>Runtime</span><span className="kn">{state.runtime.runtime}</span></div>
          <div className="kv"><span>Storage</span><span className="kn">{state.runtime.storage}</span></div>
        </section>
      </aside>
    </div>
  );
}

const THEMES = [
  ["pi", "Pi"],
  ["catppuccin", "Catppuccin"],
  ["tokyo", "Tokyo"],
  ["nord", "Nord"],
  ["gruvbox", "Gruvbox"],
  ["rose", "Rosé Pine"],
  ["kanagawa", "Kanagawa"],
  ["solarized", "Solarized"],
  ["dracula", "Dracula"],
  ["everforest", "Everforest"],
  ["ayu", "Ayu"],
  ["onedark", "One Dark"],
] as const;

function AppearanceSettings({ state, onSaved }: { state: AppState; onSaved: () => Promise<void> | void }) {
  const [mode, setMode] = useState(state.settings.appearance.mode);
  const [family, setFamily] = useState(state.settings.appearance.family);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setMode(state.settings.appearance.mode);
    setFamily(state.settings.appearance.family);
  }, [state.settings.appearance]);

  async function change(next: { mode?: "light" | "dark" | "system"; family?: string }) {
    const nextMode = next.mode ?? mode;
    const nextFamily = next.family ?? family;
    setMode(nextMode);
    setFamily(nextFamily);
    applyAppearance({ mode: nextMode, family: nextFamily });
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await updateAppearance({ mode: nextMode, family: nextFamily });
      await onSaved();
      setMessage("Appearance saved.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Save failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="appearance-layout">
      <section className="settings-section">
        <div className="section-head"><h2>Mode</h2></div>
        <div className="settings-row">
          <div className="row-copy">
            <div className="row-title">Color mode</div>
            <div className="row-help">Light, dark, or follow this device.</div>
          </div>
          <div className="mode-segment" role="group" aria-label="Color mode">
            {(["light", "dark", "system"] as const).map((value) => (
              <button
                key={value}
                type="button"
                className="mode-button"
                data-active={mode === value ? "yes" : "no"}
                aria-pressed={mode === value}
                disabled={busy}
                onClick={() => void change({ mode: value })}
              >
                {value === "light" ? "Light" : value === "dark" ? "Dark" : "System"}
              </button>
            ))}
          </div>
        </div>
        {error ? (
          <div className="settings-actions"><span className="form-message" data-tone="error" role="alert">{error}</span></div>
        ) : message ? (
          <div className="settings-actions"><span className="form-message" data-tone="ok" role="status">{message}</span></div>
        ) : null}
      </section>
      <section className="settings-section">
        <div className="section-head">
          <h2>Themes</h2>
          <span className="section-count">12 curated</span>
        </div>
        <div className="theme-grid">
          {THEMES.map(([value, label]) => (
            <button
              key={value}
              type="button"
              className="theme-card"
              data-family={value}
              data-selected={family === value ? "yes" : "no"}
              aria-label={`Theme ${label}`}
              aria-pressed={family === value}
              disabled={busy}
              onClick={() => void change({ family: value })}
            >
              <span className="theme-preview">
                <span className="sw">
                  <i className="a" /><i className="b" /><i className="c" /><i className="d" />
                </span>
                <span className="chat">
                  <span className="l1" /><span className="l2" /><span className="bub" />
                </span>
              </span>
              <span className="theme-foot">
                <span>{label}</span>
                <span className="theme-check">Selected</span>
              </span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

export default function Settings() {
  const [state, setState] = useState<AppState | null>(null);
  const [selected, setSelected] = useState<ProviderId>("openrouter");
  const [baseUrl, setBaseUrl] = useState("");
  const [key, setKey] = useState("");
  const [message, setMessage] = useState<{ tone: "ok" | "error" | "info"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<"general" | "models" | "appearance" | "memory">(
    window.location.pathname.endsWith("/memory")
      ? "memory"
      : window.location.pathname.endsWith("/appearance")
        ? "appearance"
        : window.location.pathname.endsWith("/general")
          ? "general"
          : "models",
  );

  async function load() {
    try {
      const next = await getState();
      setState(next);
      document.documentElement.dataset.reduceMotion = String(next.settings.general.reduceMotion);
      applyAppearance(next.settings.appearance);
      document.title = next.settings.general.name;
    } catch (caught) {
      if (caught instanceof Unauthorized) {
        window.location.assign("/login");
        return;
      }
      setMessage({ tone: "error", text: caught instanceof Error ? caught.message : "Settings could not load." });
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const provider: Provider | undefined = state?.providers.find((item) => item.id === selected);
  useEffect(() => {
    setKey("");
    setMessage(null);
    setBaseUrl(
      selected === "openrouter"
        ? "https://openrouter.ai/api/v1"
        : (state?.providers.find((item) => item.id === "custom")?.baseUrl ?? ""),
    );
  }, [selected]);

  const selectedModel = state
    ? `${state.settings.models.defaultProvider ?? ""}|${state.settings.models.defaultModel ?? ""}`
    : "";
  const models = useMemo(
    () => (state?.models ?? []).filter((model) => model.providerId === selected || selected === "openrouter"),
    [state?.models, selected],
  );

  async function testConnection() {
    setBusy(true);
    setMessage({ tone: "info", text: "Testing connection…" });
    try {
      const result = await testProvider(selected, {
        baseUrl: selected === "custom" ? baseUrl : undefined,
        key,
      });
      setMessage(
        result.ok
          ? { tone: "ok", text: "Connected. The key works." }
          : { tone: "error", text: result.error ?? "Connection failed." },
      );
    } catch (caught) {
      setMessage({ tone: "error", text: caught instanceof Error ? caught.message : "Connection failed." });
    } finally {
      setBusy(false);
    }
  }

  async function connect() {
    setBusy(true);
    setMessage({ tone: "info", text: "Saving connection…" });
    try {
      const result = await saveProvider(selected, {
        baseUrl: selected === "custom" ? baseUrl : undefined,
        key,
      });
      await load();
      setKey("");
      setMessage({ tone: "ok", text: `Connected. ${result.models.length} models available.` });
    } catch (caught) {
      setMessage({ tone: "error", text: caught instanceof Error ? caught.message : "Save failed." });
    } finally {
      setBusy(false);
    }
  }

  async function chooseModel(value: string) {
    const [providerId, modelId] = value.split("|");
    if (!providerId || !modelId) return;
    setBusy(true);
    try {
      await saveDefaultModel(providerId, modelId);
      await load();
      setMessage({ tone: "ok", text: "Default chat model saved." });
    } catch (caught) {
      setMessage({ tone: "error", text: caught instanceof Error ? caught.message : "Save failed." });
    } finally {
      setBusy(false);
    }
  }

  if (!state) {
    return (
      <div className="boot" aria-busy="true">
        <span className="boot-mark">π</span>
        <p>Opening settings…</p>
      </div>
    );
  }

  return (
    <div className="app" data-testid="settings-shell">
      <header className="chrome">
        <div className="chrome-l">
          <span className="brand">
            <span className="bmark">π</span>{state.settings.general.name}
          </span>
        </div>
        <div className="chrome-r">
          <span className="dot" />
          <span className="title">Settings</span>
          <span className="role">Preferences</span>
          <span className="spacer" />
          <button type="button" className="chrome-signout settings-back" onClick={() => window.location.assign("/")}>
            Back to chats
          </button>
        </div>
      </header>
      <div className="body">
        <aside className="sidebar settings-nav" aria-label="Settings">
          <button type="button" className="settings-back-link" onClick={() => window.location.assign("/")}>
            ← Chats
          </button>
          <div className="search" aria-hidden="true">
            <svg viewBox="0 0 16 16">
              <circle cx="7" cy="7" r="4.2" fill="none" stroke="currentColor" strokeWidth="1.3" />
              <path d="M10.2 10.2L13.5 13.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
            </svg>
            Search settings
            <span className="search-key">⌘K</span>
          </div>
          <nav className="settings-items">
            <button
              type="button"
              className="settings-item"
              data-active={view === "general" ? "yes" : "no"}
              onClick={() => {
                setView("general");
                window.history.replaceState(null, "", "/settings/general");
              }}
            >
              General
            </button>
            <button
              type="button"
              className="settings-item"
              data-active={view === "models" ? "yes" : "no"}
              onClick={() => {
                setView("models");
                window.history.replaceState(null, "", "/settings");
              }}
            >
              Models
            </button>
            <button
              type="button"
              className="settings-item"
              data-active={view === "appearance" ? "yes" : "no"}
              onClick={() => {
                setView("appearance");
                window.history.replaceState(null, "", "/settings/appearance");
              }}
            >
              Appearance
            </button>
            <button
              type="button"
              className="settings-item"
              data-active={view === "memory" ? "yes" : "no"}
              onClick={() => {
                setView("memory");
                window.history.replaceState(null, "", "/settings/memory");
              }}
            >
              Memory
            </button>
          </nav>
          <div className="user">
            <span className="avatar" data-tone="slate" aria-hidden="true">
              {state.user.name.slice(0, 2).toUpperCase()}
            </span>
            <span className="user-copy">
              <span className="user-name">{state.user.name}</span>
              <span className="user-email">{state.user.email}</span>
            </span>
            <button type="button" className="signout" aria-label="Sign out" onClick={() => void signOut()}>
              Sign out
            </button>
          </div>
        </aside>
        <main className="settings-main">
          <header className="settings-hdr">
            <h1>{view === "general" ? "General" : view === "models" ? "Models" : view === "appearance" ? "Appearance" : "Memory"}</h1>
            <p>
              {view === "general"
                ? "App preferences for this deployment."
                : view === "models"
                  ? "Providers, keys and the models Pi can use."
                  : view === "appearance"
                    ? "Mode and theme family."
                    : "What the team knows, and where it learned it."}
            </p>
          </header>
          {view === "general" ? (
            <div className="settings-content general-content">
              <GeneralSettings state={state} onSaved={() => load()} />
            </div>
          ) : view === "appearance" ? (
            <div className="settings-content">
              <AppearanceSettings state={state} onSaved={() => load()} />
            </div>
          ) : view === "memory" ? (
            <div className="settings-content memory-settings">
              <MemoryIndex
                agents={state.agents}
                facts={state.memory}
                onChanged={() => void load()}
              />
            </div>
          ) : (
          <div className="settings-content">
            <aside className="provider-list" aria-label="Providers">
              <div className="provider-label">Providers</div>
              {PROVIDERS.map((item) => {
                const connected = state.providers.find((entry) => entry.id === item.id)?.connected;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className="provider-row"
                    data-selected={selected === item.id ? "yes" : "no"}
                    onClick={() => setSelected(item.id)}
                  >
                    <span className="provider-dot" data-on={connected ? "yes" : "no"} />
                    <span className="provider-name">{item.name}</span>
                    <span className={connected ? "provider-tag" : "provider-state"}>
                      {connected ? "Connected" : "Not set"}
                    </span>
                  </button>
                );
              })}
            </aside>
            <div className="provider-detail">
              <section className="settings-section">
                <div className="section-head">
                  <h2>Connection</h2>
                  <span className="section-count">{provider?.connected ? "Connected" : "Not connected"}</span>
                </div>
                <div className="settings-row">
                  <div className="row-copy">
                    <div className="row-title">API key</div>
                    <div className="row-help">
                      {provider?.hasKey
                        ? "A key is saved. It is never shown again."
                        : "Stored encrypted. Required before saving."}
                    </div>
                  </div>
                  <input
                    className="settings-input key-input"
                    type="password"
                    aria-label="API key"
                    placeholder={provider?.hasKey ? "Replace key" : "sk-…"}
                    value={key}
                    onChange={(event) => setKey(event.target.value)}
                    autoComplete="off"
                  />
                </div>
                <div className="settings-row">
                  <div className="row-copy">
                    <div className="row-title">Base URL</div>
                    <div className="row-help">
                      {selected === "openrouter"
                        ? "OpenRouter's OpenAI-compatible endpoint."
                        : "Any OpenAI-compatible endpoint."}
                    </div>
                  </div>
                  {selected === "openrouter" ? (
                    <span className="url-pill">https://openrouter.ai/api/v1</span>
                  ) : (
                    <input
                      className="settings-input url-input"
                      aria-label="Base URL"
                      placeholder="https://api.example.com/v1"
                      value={baseUrl}
                      onChange={(event) => setBaseUrl(event.target.value)}
                    />
                  )}
                </div>
                <div className="settings-actions">
                  <button type="button" className="btn-secondary" disabled={busy} onClick={() => void testConnection()}>
                    Test
                  </button>
                  <button type="button" className="btn-primary" disabled={busy} onClick={() => void connect()}>
                    Save connection
                  </button>
                  {message ? (
                    <span className="form-message" data-tone={message.tone} role="status">
                      {message.text}
                    </span>
                  ) : null}
                </div>
              </section>

              <section className="settings-section">
                <div className="section-head">
                  <h2>Models</h2>
                  <span className="section-count">{models.length} available</span>
                </div>
                {models.length === 0 ? (
                  <div className="empty-section">
                    No models yet. Test the connection and save it to fetch the catalog.
                  </div>
                ) : (
                  <div className="model-list">
                    {models.map((model) => (
                      <div className="model-row" key={`${model.providerId}:${model.id}`}>
                        <span className="model-id">{model.id}</span>
                        <span className="model-context">{context(model.contextWindow)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="settings-section">
                <div className="section-head">
                  <h2>Assignment</h2>
                </div>
                <div className="settings-row">
                  <div className="row-copy">
                    <div className="row-title">Chat model</div>
                    <div className="row-help">The app default. New agents use it unless they choose another.</div>
                  </div>
                  <select
                    className="settings-select"
                    aria-label="Chat model"
                    value={selectedModel}
                    disabled={busy || state.models.length === 0}
                    onChange={(event) => void chooseModel(event.target.value)}
                  >
                    <option value="|">No model selected</option>
                    {state.models.map((model) => (
                      <option key={`${model.providerId}:${model.id}`} value={`${model.providerId}|${model.id}`}>
                        {model.providerId} / {model.name}
                      </option>
                    ))}
                  </select>
                </div>
              </section>
            </div>
          </div>
          )}
        </main>
      </div>
    </div>
  );
}
