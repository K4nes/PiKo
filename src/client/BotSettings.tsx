import { SKIN_NAMES, SKINS } from "boopface";
import { Box, Circle, Layers, Square, Sparkles, Wrench, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { Agent, AppState, FaceShape } from "../shared/types";
import { updateAgent } from "./api";
import { AgentFace } from "./AgentFace";
import { MemoryList } from "./Memory";
import { Button } from "@/components/motion/button";
import { ColorSelector, ColorSelectorItem, ColorSelectorLabel, ColorSelectorList } from "@/components/motion/color-selector";
import { Drawer } from "@/components/motion/drawer";
import { Input } from "@/components/motion/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/motion/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/motion/tabs";

type Tab = "profile" | "mind" | "skills" | "memory";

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
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  agent: Agent;
  state: AppState;
  onSaved: () => void;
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
  }, [open, agent.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function save() {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      if (tab === "mind") {
        await updateAgent(agent.id, { instructions });
        setMessage("Mind saved.");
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
        <div>
          <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-muted-foreground">Bot settings</p>
          <div className="mt-1 flex items-center gap-2">
            <AgentFace agent={previewAgent} size={28} />
            <div className="min-w-0">
              <h2 className="truncate text-sm font-semibold text-foreground">{name || agent.name}</h2>
              <p className="truncate text-xs text-muted-foreground">{purpose || (agent.lead ? "Lead" : "Agent")}</p>
            </div>
          </div>
        </div>
        <Button variant="ghost" size="icon" aria-label="Close settings" onClick={() => onOpenChange(false)}>
          <X className="size-4" />
        </Button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col px-5">
        <Tabs value={tab} onValueChange={setTab} variant="segment" className="flex min-h-0 flex-1 flex-col">
          <TabsList className="mt-4">
            <TabsTrigger value="profile">Profile</TabsTrigger>
            <TabsTrigger value="mind">Mind</TabsTrigger>
            <TabsTrigger value="skills">Skills</TabsTrigger>
            <TabsTrigger value="memory">Memory</TabsTrigger>
          </TabsList>

          <TabsContent value="profile" className="min-h-0 flex-1 overflow-y-auto pb-5">
            <div className="flex flex-col items-center pb-5 pt-1">
              <AgentFace agent={previewAgent} size={104} />
            </div>

            <div className="grid gap-4">
              <Input label="Name" aria-label="Agent name" value={name} onChange={setName} />
              <Input label="Label" aria-label="Agent purpose" value={purpose} onChange={setPurpose} />

              <label className="grid gap-2 text-sm text-muted-foreground">
                <span>Model</span>
                <Select value={model} onValueChange={setModel}>
                  <SelectTrigger aria-label="Agent model">
                    <SelectValue placeholder="App default" />
                  </SelectTrigger>
                  <SelectContent className="max-h-64 overflow-y-auto">
                    <SelectItem value="">App default</SelectItem>
                    {state.models.map((item) => (
                      <SelectItem key={`${item.providerId}:${item.id}`} value={`${item.providerId}|${item.id}`}>
                        {item.providerId} / {item.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </label>

              <div className="grid gap-2">
                <span className="text-[10px] font-medium uppercase tracking-[0.16em] text-muted-foreground">Shape</span>
                <div className="flex flex-wrap gap-2" role="group" aria-label="Avatar shape">
                  {SHAPES.map(({ value, label, icon: Icon }) => (
                    <Button
                      key={value}
                      size="sm"
                      variant={shape === value ? "secondary" : "outline"}
                      aria-label={`Shape ${label}`}
                      aria-pressed={shape === value}
                      onClick={() => setShape(value)}
                    >
                      <Icon className="size-3.5" />
                      {label}
                    </Button>
                  ))}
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
            </div>
          </TabsContent>

          <TabsContent value="mind" className="min-h-0 flex-1 overflow-y-auto pb-5">
            <label className="grid h-full gap-2 text-sm text-muted-foreground">
              <span>Instructions</span>
              <textarea
                aria-label="Mind instructions"
                className="min-h-[360px] w-full resize-y rounded-xl border border-border bg-background p-3 text-sm leading-6 text-foreground outline-none placeholder:text-muted-foreground/60 focus-visible:ring-2 focus-visible:ring-ring"
                placeholder="How this agent thinks, decides and writes."
                value={instructions}
                onChange={(event) => setInstructions(event.target.value)}
              />
            </label>
          </TabsContent>

          <TabsContent value="skills" className="min-h-0 flex-1 overflow-y-auto pb-5">
            <div className="grid gap-2">
              {agent.skills.map((skill) => (
                <div key={skill.name} className="flex gap-3 rounded-xl border border-border bg-card p-3">
                  <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
                    {skill.name === "create_agent" ? <Sparkles className="size-3.5" /> : <Wrench className="size-3.5" />}
                  </span>
                  <div className="min-w-0">
                    <p className="font-mono text-xs text-foreground">{skill.name}</p>
                    <p className="mt-1 text-xs leading-5 text-muted-foreground">{skill.description}</p>
                    {skill.leadOnly ? <p className="mt-1 text-[10px] uppercase tracking-wider text-muted-foreground/70">Lead only</p> : null}
                  </div>
                </div>
              ))}
            </div>
          </TabsContent>

          <TabsContent value="memory" className="min-h-0 flex-1 overflow-y-auto pb-5">
            <MemoryList
              facts={state.memory.filter((fact) => fact.agentId === agent.id)}
              onChanged={onSaved}
              empty="This agent has not stored anything."
            />
          </TabsContent>
        </Tabs>
      </div>

      <div className="flex min-h-14 items-center justify-between gap-3 border-t border-border px-5 py-3">
        {tab === "skills" ? (
          <span className="text-xs text-muted-foreground">Available to this bot.</span>
        ) : error ? (
          <span className="text-xs text-destructive" role="alert">{error}</span>
        ) : message ? (
          <span className="text-xs text-muted-foreground" role="status">{message}</span>
        ) : (
          <span className="text-xs text-muted-foreground">Changes save to this bot.</span>
        )}
        {tab === "skills" ? null : (
          <Button size="sm" disabled={busy} onClick={() => void save()}>
            Save
          </Button>
        )}
      </div>
    </Drawer>
  );
}
