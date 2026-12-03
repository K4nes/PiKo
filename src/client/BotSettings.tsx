import { SKIN_NAMES, SKINS } from "boopface";
import { Box, Circle, Layers, Square, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Textarea } from "@ui-sdk/react/textarea";
import type { Agent, AppState, FaceShape } from "../shared/types";
import { deleteAgent, updateAgent } from "./api";
import { AgentFace } from "./AgentFace";
import { MemoryList } from "./Memory";
import { providerLabel } from "./providerLabel";
import { ModelCombobox } from "@/components/agents/model-combobox";
import { Button } from "@/components/motion/button";
import { ColorSelector, ColorSelectorItem, ColorSelectorLabel, ColorSelectorList } from "@/components/motion/color-selector";
import { Drawer } from "@/components/motion/drawer";
import { Input } from "@/components/motion/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/motion/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/motion/tabs";

type Tab = "profile" | "persona" | "memory";

const SHAPES: { value: FaceShape; label: string; icon: typeof Circle }[] = [
  { value: "flat", label: "Flat", icon: Layers },
  { value: "soft", label: "Soft", icon: Circle },
  { value: "round", label: "Round", icon: Circle },
  { value: "squared", label: "Squared", icon: Square },
  { value: "3d", label: "3D", icon: Box },
];

const FACE_COLORS = [
  ["#e7a23c", "Amber"],
  ["#ff7a4d", "Coral"],
  ["#f1e9df", "Ivory"],
  ["#a7c080", "Moss"],
  ["#7aa2f7", "Blue"],
  ["#cba6f7", "Violet"],
  ["#e06a63", "Rose"],
] as const;

const EYE_COLORS = [
  ["#0b0b0b", "Ink"],
  ["#f2f2ef", "Ivory"],
  ["#7aa2f7", "Blue"],
  ["#a7c080", "Moss"],
  ["#e7a23c", "Amber"],
  ["#e06a63", "Rose"],
  ["#cba6f7", "Violet"],
] as const;

function modelValue(agent: Agent): string {
  return agent.modelProvider && agent.modelId ? `${agent.modelProvider}|${agent.modelId}` : "";
}

export function BotSettings({
  open,
  onOpenChange,
  agent,
  state,
  onSaved,
  onDeleted,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  agent: Agent;
  state: AppState;
  onSaved: () => void;
  onDeleted?: () => void;
}) {
  const [tab, setTab] = useState<Tab>("profile");
  const [name, setName] = useState(agent.name);
  const [purpose, setPurpose] = useState(agent.purpose);
  const [model, setModel] = useState(modelValue(agent));
  const [shape, setShape] = useState<FaceShape>(agent.faceShape);
  const [faceColor, setFaceColor] = useState(agent.faceColor);
  const [eyeColor, setEyeColor] = useState(agent.eyeColor);
  const [skin, setSkin] = useState(agent.skin ?? "");
  const [instructions, setInstructions] = useState(agent.instructions);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(agent.name);
    setPurpose(agent.purpose);
    setModel(modelValue(agent));
    setShape(agent.faceShape);
    setFaceColor(agent.faceColor);
    setEyeColor(agent.eyeColor);
    setSkin(agent.skin ?? "");
    setInstructions(agent.instructions);
    setTab("profile");
    setMessage(null);
    setError(null);
    setConfirmDelete(false);
  }, [open, agent.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function save() {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      if (tab === "persona") {
        await updateAgent(agent.id, { instructions });
        setMessage("Persona saved.");
      } else {
        const [providerId, modelId] = model.split("|");
        await updateAgent(agent.id, {
          name,
          purpose,
          modelProvider: providerId || null,
          modelId: modelId || null,
          faceShape: shape,
          faceColor,
          eyeColor,
          skin: skin || null,
        });
        setMessage("Profile saved.");
      }
      onSaved();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Save failed.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await deleteAgent(agent.id);
      onDeleted?.();
      onOpenChange(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The agent could not be deleted.");
      setBusy(false);
      setConfirmDelete(false);
    }
  }

  const previewAgent: Agent = {
    ...agent,
    name: name || agent.name,
    purpose,
    faceShape: shape,
    faceColor,
    eyeColor,
    skin: skin || null,
    state: "idle",
  };

  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      side="right"
      ariaLabel="Bot settings"
      className="w-[min(460px,100vw)] gap-0 p-0"
    >
      <div className="flex items-center justify-between border-b border-border px-5 py-3">
        <div className="flex items-center gap-2">
          <AgentFace agent={previewAgent} size={28} />
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold text-foreground">{name || agent.name}</h2>
            <p className="truncate text-xs text-muted-foreground">{purpose || (agent.lead ? "Lead" : "Agent")}</p>
          </div>
        </div>
        <Button variant="ghost" size="icon" aria-label="Close settings" onClick={() => onOpenChange(false)}>
          <X className="size-4" />
        </Button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col px-5">
        <Tabs value={tab} onValueChange={setTab} variant="segment" className="flex min-h-0 flex-1 flex-col">
          <TabsList className="mt-4" wrapperClassName="text-center [&>button]:hidden">
            <TabsTrigger value="profile">Profile</TabsTrigger>
            <TabsTrigger value="persona">Persona</TabsTrigger>
            <TabsTrigger value="memory">Memory</TabsTrigger>
          </TabsList>

          <TabsContent value="profile" className="bot-settings-scroll min-h-0 flex-1 pb-5">
            <div className="piko-stage mb-5 mt-1 flex flex-col items-center justify-center rounded-2xl py-6">
              <AgentFace agent={previewAgent} size={104} />
              <span className="mt-2.5 text-[11px] font-medium text-muted-foreground">Live avatar preview</span>
            </div>

            <div className="grid gap-4">
              <Input label="Name" aria-label="Agent name" value={name} onChange={setName} />
              <Input label="Label" aria-label="Agent purpose" value={purpose} onChange={setPurpose} />

              <div className="grid gap-2 text-sm text-muted-foreground">
                <span>Model</span>
                <ModelCombobox
                  value={model}
                  onValueChange={setModel}
                  options={[
                    { value: "", label: "App default" },
                    ...state.models.map((item) => ({
                      value: `${item.providerId}|${item.id}`,
                      label: `${providerLabel(item.providerId, state.providers)} / ${item.name}`,
                      searchText: `${providerLabel(item.providerId, state.providers)} ${item.id} ${item.name}`,
                    })),
                  ]}
                  ariaLabel="Agent model"
                  placeholder="App default"
                  className="w-full"
                  triggerClassName="h-10 px-3"
                  inputClassName="h-10 text-sm"
                />
              </div>

              <div className="grid gap-2">
                <span className="text-[10px] font-medium uppercase tracking-[0.16em] text-muted-foreground">Shape</span>
                <div className="flex flex-wrap gap-2" role="group" aria-label="Avatar shape">
                  {SHAPES.map(({ value, label, icon: Icon }) => {
                    const selected = shape === value;
                    return (
                      <Button
                        key={value}
                        size="sm"
                        variant="outline"
                        aria-label={`Shape ${label}`}
                        aria-pressed={selected}
                        onClick={() => setShape(value)}
                        style={
                          selected
                            ? { borderColor: "var(--color-accent)", background: "var(--color-accent-soft)", color: "var(--color-accent)" }
                            : { borderColor: "var(--color-border-strong)", background: "var(--card)", color: "var(--foreground)" }
                        }
                      >
                        <Icon className="size-3.5" />
                        {label}
                      </Button>
                    );
                  })}
                </div>
              </div>

              <ColorSelector value={faceColor} onValueChange={setFaceColor} aria-label="Face color">
                <ColorSelectorLabel>Color</ColorSelectorLabel>
                <ColorSelectorList>
                  {FACE_COLORS.map(([color, label]) => (
                    <ColorSelectorItem key={color} value={color} color={color} label={label} />
                  ))}
                </ColorSelectorList>
              </ColorSelector>

              <ColorSelector value={eyeColor} onValueChange={setEyeColor} aria-label="Eye color">
                <ColorSelectorLabel>Eye color</ColorSelectorLabel>
                <ColorSelectorList>
                  {EYE_COLORS.map(([color, label]) => (
                    <ColorSelectorItem key={color} value={color} color={color} label={label} />
                  ))}
                </ColorSelectorList>
              </ColorSelector>

              <label className="grid gap-2 text-sm text-muted-foreground">
                <span>Skin</span>
                <Select value={skin} onValueChange={setSkin}>
                  <SelectTrigger aria-label="Avatar skin">
                    <SelectValue placeholder="No skin" />
                  </SelectTrigger>
                  <SelectContent className="max-h-64 overflow-y-auto">
                    <SelectItem value="">No skin</SelectItem>
                    {SKIN_NAMES.map((value) => (
                      <SelectItem key={value} value={String(value)}>
                        {SKINS[value]?.titleEn ?? `Skin ${value}`} · {value}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </label>

              {agent.lead ? (
                <p className="rounded-xl border border-border px-3 py-2.5 text-xs text-muted-foreground">
                  The lead agent cannot be deleted.
                </p>
              ) : confirmDelete ? (
                <div className="grid gap-2 rounded-xl border border-destructive/50 bg-destructive/10 p-3">
                  <p className="text-xs text-foreground">Delete {agent.name} and its thread, memory, and tasks?</p>
                  <div className="flex gap-2">
                    <Button size="sm" variant="danger" disabled={busy} onClick={() => void remove()}>
                      Delete permanently
                    </Button>
                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirmDelete(false)}>
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : (
                <Button
                  size="sm"
                  variant="danger"
                  className="justify-self-start"
                  disabled={busy}
                  onClick={() => setConfirmDelete(true)}
                >
                  Delete agent
                </Button>
              )}
            </div>
          </TabsContent>

          <TabsContent value="persona" className="bot-settings-scroll min-h-0 flex-1 pb-5">
            <div className="mt-1 flex min-h-[420px] flex-col gap-2.5">
              <div className="flex items-center justify-between px-0.5">
                <span className="text-xs font-semibold text-foreground">System instructions</span>
                <span className="text-[11px] tabular-nums text-muted-foreground">{instructions.length} chars</span>
              </div>
              <div className="flex flex-1 flex-col rounded-2xl border border-border bg-background/70 p-3.5 focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/20">
                <Textarea
                  aria-label="Persona"
                  className="persona-editor flex-1"
                  placeholder="How this bot thinks, decides and writes."
                  value={instructions}
                  onValueChange={setInstructions}
                />
              </div>
            </div>
          </TabsContent>

          <TabsContent value="memory" className="bot-settings-scroll min-h-0 flex-1 pb-5">
            <MemoryList
              facts={state.memory.filter((fact) => fact.agentId === agent.id)}
              onChanged={onSaved}
              empty="This agent has not stored anything."
            />
          </TabsContent>
        </Tabs>
      </div>

      <div className="flex min-h-14 items-center justify-between gap-3 border-t border-border px-5 py-3">
        {error ? (
          <span className="text-xs text-destructive" role="alert">{error}</span>
        ) : message ? (
          <span className="text-xs text-muted-foreground" role="status">{message}</span>
        ) : (
          <span className="text-xs text-muted-foreground">
            {tab === "memory" ? "Changes save directly." : "Changes save to this bot."}
          </span>
        )}
        {tab === "memory" ? null : (
          <Button size="sm" disabled={busy} onClick={() => void save()}>
            Save
          </Button>
        )}
      </div>
    </Drawer>
  );
}
