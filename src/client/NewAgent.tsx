import { X } from "lucide-react";
import { useEffect, useState } from "react";
import type { AppState } from "../shared/types";
import { randomAppearance, type AgentAppearance } from "../shared/appearance";
import { createAgent } from "./api";
import { AgentFace } from "./AgentFace";
import { providerLabel } from "./providerLabel";
import { Button } from "@/components/motion/button";
import { Drawer } from "@/components/motion/drawer";
import { Input } from "@/components/motion/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/motion/select";

export function NewAgent({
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
  const [model, setModel] = useState("");
  const [appearance, setAppearance] = useState<AgentAppearance>(() => randomAppearance());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName("");
    setPurpose("");
    setModel(
      state.settings.models.defaultProvider && state.settings.models.defaultModel
        ? `${state.settings.models.defaultProvider}|${state.settings.models.defaultModel}`
        : "",
    );
    const lead = state.agents.find((agent) => agent.lead);
    setAppearance(randomAppearance(lead
      ? {
          avatar: lead.avatar,
          faceShape: lead.faceShape,
          faceColor: lead.faceColor,
          eyeColor: lead.eyeColor,
          skin: lead.skin,
        }
      : undefined));
    setError(null);
    setBusy(false);
  }, [open, state.settings.models.defaultProvider, state.settings.models.defaultModel]);

  async function submit() {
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
        avatar: appearance.avatar,
        faceShape: appearance.faceShape,
        faceColor: appearance.faceColor,
        eyeColor: appearance.eyeColor,
        skin: appearance.skin,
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
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      side="right"
      ariaLabel="New agent"
      className="w-[min(420px,100vw)] gap-0 p-0"
    >
      <div className="flex items-center justify-between border-b border-border px-5 py-3">
        <div>
          <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-muted-foreground">New bot</p>
          <h2 className="mt-1 text-sm font-semibold">Create an agent</h2>
        </div>
        <Button variant="ghost" size="icon" aria-label="Close" onClick={() => onOpenChange(false)}>
          <X className="size-4" />
        </Button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-5">
        <div className="piko-stage flex flex-col items-center justify-center rounded-2xl py-6">
          <AgentFace
            agent={{
              name: name || "New agent",
              faceShape: appearance.faceShape,
              faceColor: appearance.faceColor,
              eyeColor: appearance.eyeColor,
              skin: appearance.skin,
              state: "idle",
            }}
            size={96}
          />
          <span className="mt-2.5 text-[11px] font-medium text-muted-foreground">Customize face &amp; colors anytime</span>
        </div>
        <Input label="Name" aria-label="Name" value={name} onChange={setName} placeholder="Research" autoFocus />
        <Input label="Label" aria-label="Purpose" value={purpose} onChange={setPurpose} placeholder="Finds and checks sources" />
        <label className="grid gap-2 text-sm text-muted-foreground">
          <span>Model</span>
          <Select value={model} onValueChange={setModel}>
            <SelectTrigger aria-label="Model">
              <SelectValue placeholder="App default" />
            </SelectTrigger>
            <SelectContent className="max-h-64 overflow-y-auto">
              <SelectItem value="">App default</SelectItem>
              {state.models.map((item) => (
                <SelectItem key={`${item.providerId}:${item.id}`} value={`${item.providerId}|${item.id}`}>
                  {providerLabel(item.providerId, state.providers)} / {item.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
        {error ? <p className="text-xs text-destructive" role="alert">{error}</p> : null}
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-border px-5 py-3">
        <span className="text-xs text-muted-foreground">You can change the face later.</span>
        <Button disabled={busy} onClick={() => void submit()}>
          Create agent
        </Button>
      </div>
    </Drawer>
  );
}
