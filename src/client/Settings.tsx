import { ArrowLeft, Plus, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { AppState, BuiltinProviderId, Provider } from "../shared/types";
import { MemoryIndex } from "./Memory";
import { ModelCombobox } from "@/components/agents/model-combobox";
import {
  FONT_SIZE_MAX,
  FONT_SIZE_MIN,
  FONT_WEIGHTS,
  readTypography,
  saveTypography,
  stepTypography,
  type FontWeight,
  type TypographyPreferences,
} from "./fontPrefs";
import { Switch } from "@/components/motion/switch";
import { Button } from "@/components/motion/button";
import { Input } from "@/components/motion/input";
import {
  applyAppearance,
  createProvider,
  deleteProvider,
  getState,
  readableErrorMessage,
  refreshProvider,
  saveDefaultModel,
  saveProvider,
  signOut,
  testNewProvider,
  testProvider,
  Unauthorized,
  updateAppearance,
  updateGeneralSettings,
} from "./api";
import { providerLabel } from "./providerLabel";
import { UpdateToast, useUpdateMonitor, type UpdateController } from "./UpdateToast";

const BUILTIN_PROVIDERS: { id: BuiltinProviderId; name: string; baseUrl: string }[] = [
  { id: "openrouter", name: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1" },
];

const NEW_PROVIDER_ID = "__new__";

function isBuiltinProvider(id: string): boolean {
  return BUILTIN_PROVIDERS.some((item) => item.id === id);
}

function context(value: number | null): string {
  if (!value) return "";
  if (value >= 1_000_000) return `${Math.round(value / 1_000_000)}M`;
  if (value >= 1_000) return `${Math.round(value / 1_000)}K`;
  return String(value);
}

const WEIGHT_NAMES: Record<FontWeight, string> = {
  400: "Regular",
  500: "Medium",
  600: "Semibold",
};

function FontStepper({
  label,
  value,
  min,
  max,
  format,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  format: (value: number) => string;
  onChange: (direction: -1 | 1) => void;
}) {
  return (
    <div className="font-stepper" role="group" aria-label={label}>
      <button type="button" aria-label={`Decrease ${label}`} disabled={value <= min} onClick={() => onChange(-1)}>
        −
      </button>
      <output aria-live="polite">{format(value)}</output>
      <button type="button" aria-label={`Increase ${label}`} disabled={value >= max} onClick={() => onChange(1)}>
        +
      </button>
    </div>
  );
}

function timezoneOffsetLabel(timeZone: string): string {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      timeZoneName: "shortOffset",
    }).formatToParts(new Date());
    const offset = parts.find((part) => part.type === "timeZoneName")?.value ?? "";
    const normalized = offset.replace(/^GMT/, "UTC");
    return normalized ? `${timeZone} (${normalized})` : timeZone;
  } catch {
    return timeZone;
  }
}

function buildTimezoneOptions(currentTimezone: string): { value: string; label: string }[] {
  const supported = typeof Intl !== "undefined" && "supportedValuesOf" in Intl
    ? (Intl as unknown as { supportedValuesOf: (key: string) => string[] }).supportedValuesOf("timeZone")
    : [];
  const zones = new Set<string>(supported.length ? supported : [
    "UTC",
    "Asia/Jakarta",
    "Asia/Singapore",
    "Asia/Tokyo",
    "America/New_York",
    "America/Los_Angeles",
    "Europe/London",
    "Europe/Berlin",
  ]);
  zones.add("UTC");
  if (currentTimezone) zones.add(currentTimezone);
  return Array.from(zones)
    .sort((a, b) => a.localeCompare(b))
    .map((tz) => ({ value: tz, label: timezoneOffsetLabel(tz) }));
}

function GeneralSettings({
  state,
  onSaved,
  updateController,
}: {
  state: AppState;
  onSaved: () => Promise<void> | void;
  updateController: UpdateController;
}) {
  const [timezone, setTimezone] = useState(state.settings.general.timezone);
  const [reduceMotion, setReduceMotion] = useState(state.settings.general.reduceMotion);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [typography, setTypography] = useState<TypographyPreferences>(readTypography);
  const timezoneOptions = useMemo(() => buildTimezoneOptions(timezone), [timezone]);

  function changeTypography(field: "size" | "weight", direction: -1 | 1) {
    const next = stepTypography(typography, field, direction);
    setTypography(next);
    saveTypography(next);
  }

  useEffect(() => {
    setTimezone(state.settings.general.timezone);
    setReduceMotion(state.settings.general.reduceMotion);
  }, [state.settings.general]);

  async function save() {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await updateGeneralSettings({ timezone, reduceMotion });
      await onSaved();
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
              <div className="row-title">Timezone</div>
              <div className="row-help">Used for the current time agents see.</div>
            </div>
            <select
              className="settings-select"
              aria-label="Timezone"
              value={timezone}
              onChange={(event) => setTimezone(event.target.value)}
            >
              {timezoneOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        </section>
        <section className="settings-section">
          <div className="section-head"><h2>Reading</h2></div>
          <div className="settings-row">
            <div className="row-copy">
              <div className="row-title">Text size</div>
              <div className="row-help">Reading text across chats and settings. Saved on this device.</div>
            </div>
            <FontStepper
              label="Text size"
              value={typography.size}
              min={FONT_SIZE_MIN}
              max={FONT_SIZE_MAX}
              format={(value) => `${value}px`}
              onChange={(direction) => changeTypography("size", direction)}
            />
          </div>
          <div className="settings-row">
            <div className="row-copy">
              <div className="row-title">Text weight</div>
              <div className="row-help">{WEIGHT_NAMES[typography.weight]} · saved on this device.</div>
            </div>
            <FontStepper
              label="Text weight"
              value={typography.weight}
              min={FONT_WEIGHTS[0]}
              max={FONT_WEIGHTS[FONT_WEIGHTS.length - 1]!}
              format={(value) => String(value)}
              onChange={(direction) => changeTypography("weight", direction)}
            />
          </div>
        </section>
        <section className="settings-section">
          <div className="section-head"><h2>Motion</h2></div>
          <div className="settings-row">
            <div className="row-copy">
              <div className="row-title">Reduce motion</div>
              <div className="row-help">Transitions become instant changes.</div>
            </div>
            <Switch ariaLabel="Reduce motion" checked={reduceMotion} onCheckedChange={setReduceMotion} />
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
        <section className="settings-section">
          <div className="section-head">
            <h2>Updates</h2>
            <span className="section-count">
              {updateController.status?.updateAvailable
                ? `v${updateController.status.latestVersion}`
                : updateController.status?.latestVersion
                  ? "Up to date"
                  : "Unknown"}
            </span>
          </div>
          <div className="kv">
            <span>Version</span>
            <span className="kn">
              {updateController.status?.currentVersion ? `v${updateController.status.currentVersion}` : "—"}
            </span>
          </div>
          <div className="kv">
            <span>Latest</span>
            <span className="kn">
              {updateController.status?.latestVersion ? `v${updateController.status.latestVersion}` : "—"}
            </span>
          </div>
          <div className="settings-actions">
            <button
              type="button"
              className="btn-secondary"
              disabled={updateController.checking || updateController.applying}
              onClick={() => void updateController.refresh(true)}
            >
              {updateController.checking ? "Checking…" : "Check updates"}
            </button>
            {updateController.status?.updateAvailable && updateController.status.canSelfUpdate ? (
              <button
                type="button"
                className="btn-primary"
                disabled={updateController.applying}
                onClick={() => void updateController.applyUpdate()}
              >
                {updateController.applying ? "Updating…" : "Update now"}
              </button>
            ) : null}
          </div>
          {updateController.error ? (
            <div className="empty-section">{updateController.error}</div>
          ) : updateController.status?.updateAvailable && !updateController.status.canSelfUpdate ? (
            <div className="empty-section">Run sudo piko update on the VPS (or sudo piko setup once to enable 1-click updates).</div>
          ) : null}
        </section>
      </aside>
    </div>
  );
}

const THEMES = [
  ["pi", "PiKo"],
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
  const [selected, setSelected] = useState<string>(BUILTIN_PROVIDERS[0]!.id);
  const [providerName, setProviderName] = useState("OpenRouter");
  const [baseUrl, setBaseUrl] = useState("");
  const [key, setKey] = useState("");
  const [message, setMessage] = useState<{ tone: "ok" | "error" | "info"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [settingsQuery, setSettingsQuery] = useState("");
  const updateController = useUpdateMonitor();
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
      setMessage({ tone: "error", text: readableErrorMessage(caught, "Settings could not load.") });
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const provider: Provider | undefined = state?.providers.find((item) => item.id === selected);
  const builtin = BUILTIN_PROVIDERS.find((item) => item.id === selected);
  const customProviders = (state?.providers ?? []).filter((item) => !isBuiltinProvider(item.id));
  const isNew = selected === NEW_PROVIDER_ID;
  const isCustom = !builtin;
  const canRemove = isCustom && !isNew && Boolean(provider);

  function selectProvider(id: string) {
    if (busy) return;
    setSelected(id);
    setKey("");
    setMessage(null);
    setConfirmDelete(false);
  }

  useEffect(() => {
    if (builtin) {
      setProviderName(builtin.name);
      setBaseUrl(builtin.baseUrl);
      return;
    }
    if (selected === NEW_PROVIDER_ID) {
      setProviderName("");
      setBaseUrl("");
      return;
    }
    const saved = state?.providers.find((item) => item.id === selected);
    setProviderName(saved?.name ?? "");
    setBaseUrl(saved?.baseUrl ?? "");
  }, [selected]);

  const selectedModel = state?.settings.models.defaultProvider && state.settings.models.defaultModel
    ? `${state.settings.models.defaultProvider}|${state.settings.models.defaultModel}`
    : "";
  const models = useMemo(
    () => (state?.models ?? []).filter((model) => model.providerId === selected),
    [state?.models, selected],
  );


  async function testConnection() {
    setBusy(true);
    setMessage({ tone: "info", text: "Testing connection…" });
    try {
      const result = isNew
        ? await testNewProvider({ baseUrl: baseUrl.trim(), key: key.trim() })
        : await testProvider(selected, {
            baseUrl: isCustom ? baseUrl.trim() : undefined,
            key: key.trim() || undefined,
          });
      setMessage(
        result.ok
          ? {
              tone: "ok",
              text: typeof result.count === "number"
                ? `Connected. ${result.count} models found.`
                : "Connected. The key works.",
            }
          : { tone: "error", text: result.error ?? "Connection failed." },
      );
    } catch (caught) {
      setMessage({ tone: "error", text: caught instanceof Error ? caught.message : "Connection failed." });
    } finally {
      setBusy(false);
    }
  }

  async function saveConnection() {
    setBusy(true);
    setMessage({ tone: "info", text: isNew ? "Creating provider…" : "Saving provider…" });
    try {
      if (isNew) {
        const result = await createProvider({
          name: providerName.trim(),
          baseUrl: baseUrl.trim(),
          key,
        });
        await load();
        setSelected(result.provider.id);
        setKey("");
        setMessage({ tone: "ok", text: `Saved. ${result.models.length} models available.` });
        return;
      }
      const result = await saveProvider(selected, {
        name: isCustom ? providerName.trim() : undefined,
        baseUrl: isCustom ? baseUrl.trim() : undefined,
        key: key.trim() || undefined,
      });
      await load();
      setProviderName(result.provider.name);
      setBaseUrl(result.provider.baseUrl);
      setKey("");
      setMessage({ tone: "ok", text: `Saved. ${result.models.length} models available.` });
    } catch (caught) {
      setMessage({ tone: "error", text: caught instanceof Error ? caught.message : "Save failed." });
    } finally {
      setBusy(false);
    }
  }

  async function refreshModels() {
    if (!provider) return;
    setBusy(true);
    setMessage({ tone: "info", text: "Refreshing models…" });
    try {
      const result = await refreshProvider(provider.id);
      await load();
      setMessage({ tone: "ok", text: `Refreshed. ${result.models.length} models available.` });
    } catch (caught) {
      setMessage({ tone: "error", text: caught instanceof Error ? caught.message : "Refresh failed." });
    } finally {
      setBusy(false);
    }
  }

  async function removeProvider() {
    if (!provider || isBuiltinProvider(provider.id)) return;
    setBusy(true);
    setMessage({ tone: "info", text: "Removing provider…" });
    try {
      await deleteProvider(provider.id);
      setConfirmDelete(false);
      await load();
      setSelected(BUILTIN_PROVIDERS[0]!.id);
      setKey("");
      setMessage({ tone: "ok", text: "Provider removed." });
    } catch (caught) {
      setMessage({ tone: "error", text: caught instanceof Error ? caught.message : "Remove failed." });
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

  const navItems: { id: "general" | "models" | "appearance" | "memory"; label: string }[] = [
    { id: "general", label: "General" },
    { id: "models", label: "Models" },
    { id: "appearance", label: "Appearance" },
    { id: "memory", label: "Memory" },
  ];

  const normalizedSettingsQuery = settingsQuery.trim().toLowerCase();
  const filteredNavItems = normalizedSettingsQuery
    ? navItems.filter((item) => item.label.toLowerCase().includes(normalizedSettingsQuery))
    : navItems;
  const brandName = state.settings.general.name;

  return (
    <div className="flex h-dvh min-h-0 flex-col overflow-hidden bg-background text-foreground" data-testid="settings-shell">
      <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border bg-card/80 px-3 backdrop-blur-sm md:hidden">
        <Button
          variant="outline"
          size="sm"
          className="h-8 gap-1.5 rounded-xl border-border bg-card px-2.5 text-xs font-medium text-foreground"
          onClick={() => window.location.assign("/")}
        >
          <ArrowLeft className="size-3.5" />
          <span>Chats</span>
        </Button>
        <div className="flex items-center gap-2">
          <span className="grid size-6 place-items-center rounded-lg bg-primary text-xs font-bold text-primary-foreground">π</span>
          <span className="text-sm font-semibold">Settings</span>
        </div>
        <span className="w-16" aria-hidden="true" />
      </header>
      <nav className="flex shrink-0 gap-1 overflow-x-auto border-b border-border bg-card/50 px-2 py-1.5 md:hidden" aria-label="Settings sections">
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${view === item.id ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground"}`}
            aria-current={view === item.id ? "page" : undefined}
            onClick={() => {
              setView(item.id);
              window.history.replaceState(null, "", item.id === "models" ? "/settings" : `/settings/${item.id}`);
            }}
          >
            {item.label}
          </button>
        ))}
      </nav>
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <aside className="hidden w-64 shrink-0 flex-col bg-background p-3 md:flex" aria-label="Settings">
          <div className="mb-3 space-y-2.5">
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2.5">
                <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-primary text-sm font-bold text-primary-foreground shadow-xs">
                  π
                </span>
                <div>
                  <div className="text-sm font-bold leading-none tracking-tight text-foreground">{brandName}</div>
                  <div className="mt-1 text-[10px] font-medium text-muted-foreground">Settings</div>
                </div>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="piko-card h-8 gap-1.5 rounded-xl border-border bg-card px-2.5 text-xs font-medium text-foreground hover:bg-card/80"
                onClick={() => window.location.assign("/")}
              >
                <ArrowLeft className="size-3.5" />
                <span>Chats</span>
              </Button>
            </div>
            <Input
              aria-label="Search settings"
              placeholder="Search settings"
              value={settingsQuery}
              onChange={setSettingsQuery}
              leftIcon={<Search className="size-3.5" />}
            />
          </div>
          <nav className="flex-1 space-y-1 overflow-y-auto">
            {filteredNavItems.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`flex h-9 w-full items-center rounded-2xl border px-3 text-left text-xs font-medium transition-all ${
                  view === item.id
                    ? "piko-card border-border bg-card font-semibold text-foreground"
                    : "border-transparent text-muted-foreground hover:bg-card/60 hover:text-foreground"
                }`}
                aria-current={view === item.id ? "page" : undefined}
                onClick={() => {
                  setView(item.id);
                  window.history.replaceState(null, "", item.id === "models" ? "/settings" : `/settings/${item.id}`);
                }}
              >
                {item.label}
              </button>
            ))}
          </nav>
          <div className="mt-3 flex items-center gap-2 border-t border-border pt-3">
            <span className="grid size-7 place-items-center rounded-full bg-muted text-[10px] font-medium text-muted-foreground">
              {state.user.name.slice(0, 2).toUpperCase()}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-xs font-medium">{state.user.name}</span>
              <span className="block truncate text-[11px] text-muted-foreground">{state.user.email}</span>
            </span>
            <Button variant="ghost" size="sm" aria-label="Sign out" onClick={() => void signOut()}>Sign out</Button>
          </div>
        </aside>
        <main className="min-h-0 flex-1 overflow-hidden md:p-2.5 md:pl-0">
          <div className="piko-canvas h-full overflow-y-auto bg-card md:rounded-[20px] md:border md:border-border">
          <div className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6">
            <header className="mb-5">
              <h1 className="text-2xl font-semibold tracking-tight">
                {view === "general" ? "General" : view === "models" ? "Models" : view === "appearance" ? "Appearance" : "Memory"}
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {view === "general"
                  ? "App preferences for this deployment."
                  : view === "models"
                    ? "Providers, keys, and the models PiKo can use."
                    : view === "appearance"
                      ? "Mode and theme family."
                      : "What the team knows, and where it learned it."}
              </p>
            </header>
          {view === "general" ? (
            <div className="settings-content general-content">
              <GeneralSettings state={state} onSaved={() => load()} updateController={updateController} />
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
              <div className="provider-group">
                <div className="provider-label">Built-in</div>
                {BUILTIN_PROVIDERS.map((item) => {
                  const saved = state.providers.find((entry) => entry.id === item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className="provider-row"
                      disabled={busy}
                      data-selected={selected === item.id ? "yes" : "no"}
                      onClick={() => selectProvider(item.id)}
                    >
                      <span className="provider-dot" data-on={saved?.connected ? "yes" : "no"} />
                      <span className="provider-name">{saved?.name ?? item.name}</span>
                      <span className={saved?.connected ? "provider-tag" : "provider-state"}>
                        {saved?.connected ? "Connected" : "Not set"}
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="provider-group">
                <div className="provider-label">Custom</div>
                {customProviders.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="provider-row"
                    disabled={busy}
                    data-selected={selected === item.id ? "yes" : "no"}
                    onClick={() => selectProvider(item.id)}
                  >
                    <span className="provider-dot" data-on={item.connected ? "yes" : "no"} />
                    <span className="provider-name">{item.name || item.id}</span>
                    <span className={item.connected ? "provider-tag" : "provider-state"}>
                      {item.connected ? "Connected" : "Not set"}
                    </span>
                  </button>
                ))}
                <button
                  type="button"
                  className="provider-add"
                  disabled={busy}
                  data-selected={isNew ? "yes" : "no"}
                  onClick={() => selectProvider(NEW_PROVIDER_ID)}
                >
                  <Plus aria-hidden="true" className="size-3.5" />
                  <span>Add custom provider</span>
                </button>
              </div>
            </aside>
            <div className="provider-detail">
              <div className="provider-heading">
                <h2>{isNew ? "New custom provider" : (builtin?.name ?? provider?.name ?? "Provider")}</h2>
                <span className="section-count">{builtin ? "Built-in" : "Custom"}</span>
              </div>
              <section className="settings-section">
                <div className="section-head">
                  <h2>Connection</h2>
                  <span className="section-count">
                    {isNew ? "Not saved" : provider?.connected ? "Connected" : "Not connected"}
                  </span>
                </div>
                {isCustom ? (
                  <div className="settings-row">
                    <div className="row-copy">
                      <div className="row-title">Provider name</div>
                      <div className="row-help">Shown with this provider's models.</div>
                    </div>
                    <input
                      className="settings-input"
                      aria-label="Provider name"
                      placeholder="Custom"
                      value={providerName}
                      onChange={(event) => setProviderName(event.target.value)}
                      maxLength={40}
                    />
                  </div>
                ) : null}
                <div className="settings-row">
                  <div className="row-copy">
                    <div className="row-title">Base URL</div>
                    <div className="row-help">
                      {builtin
                        ? `${builtin.name}'s OpenAI-compatible endpoint.`
                        : "Any OpenAI-compatible endpoint."}
                    </div>
                  </div>
                  {builtin ? (
                    <span className="url-pill">{builtin.baseUrl}</span>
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
                <div className="settings-actions">
                  <button type="button" className="btn-secondary" disabled={busy} onClick={() => void testConnection()}>
                    Test connection
                  </button>
                  <button type="button" className="btn-primary" disabled={busy} onClick={() => void saveConnection()}>
                    {isNew ? "Save provider" : "Save & sync"}
                  </button>
                  {message ? (
                    <span className="form-message" data-tone={message.tone} role="status">
                      {message.text}
                    </span>
                  ) : null}
                </div>
                {canRemove ? (
                  <div className="settings-row">
                    <div className="row-copy">
                      <div className="row-title">Remove provider</div>
                      <div className="row-help">Deletes the saved key and model catalog for this provider.</div>
                    </div>
                    {confirmDelete ? (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          className="btn-secondary"
                          disabled={busy}
                          onClick={() => setConfirmDelete(false)}
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          className="btn-secondary"
                          disabled={busy}
                          onClick={() => void removeProvider()}
                        >
                          Delete provider
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="btn-secondary"
                        disabled={busy}
                        onClick={() => setConfirmDelete(true)}
                      >
                        Remove provider
                      </button>
                    )}
                  </div>
                ) : null}
              </section>

              <section className="settings-section">
                <div className="section-head">
                  <h2>Models</h2>
                  <div className="section-head-actions">
                    <span className="section-count">{models.length} available</span>
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={busy || !provider?.hasKey}
                      onClick={() => void refreshModels()}
                    >
                      Refresh models
                    </button>
                  </div>
                </div>
                {models.length === 0 ? (
                  <div className="empty-section">
                    {isNew
                      ? "Save this provider to fetch its model catalog."
                      : "No models yet. Test the connection and save it to fetch the catalog."}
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
                  <ModelCombobox
                    value={selectedModel}
                    onValueChange={(value) => void chooseModel(value)}
                    options={state.models.map((model) => ({
                      value: `${model.providerId}|${model.id}`,
                      label: `${providerLabel(model.providerId, state.providers)} / ${model.name}`,
                      searchText: `${providerLabel(model.providerId, state.providers)} ${model.id} ${model.name}`,
                    }))}
                    ariaLabel="Chat model"
                    placeholder="Search models"
                    className="w-full sm:w-64 shrink-0"
                    triggerClassName="h-9 px-3"
                    inputClassName="h-9 !text-xs"
                  />
                </div>
              </section>
            </div>
          </div>
          )}
          </div>
          </div>
        </main>
      </div>
      <UpdateToast controller={updateController} />
    </div>
  );
}
