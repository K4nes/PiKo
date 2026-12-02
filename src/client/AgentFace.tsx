import "boopface";
import { useEffect, useRef } from "react";
import type { BoopFace } from "boopface";
import type { Agent } from "../shared/types";

export type AgentFaceProps = {
  agent: Pick<Agent, "name" | "faceShape" | "faceColor" | "eyeColor" | "skin" | "state">;
  size?: number;
  interactive?: boolean;
  className?: string;
};

const ROUNDNESS: Record<Agent["faceShape"], { view: "2d" | "3d"; roundness: number }> = {
  flat: { view: "2d", roundness: 20 },
  soft: { view: "2d", roundness: 55 },
  round: { view: "2d", roundness: 100 },
  squared: { view: "2d", roundness: 0 },
  "3d": { view: "3d", roundness: 75 },
};

export function AgentFace({
  agent,
  size = 26,
  interactive = true,
  className,
}: AgentFaceProps) {
  const hostRef = useRef<HTMLSpanElement>(null);
  const faceRef = useRef<BoopFace | null>(null);
  const previousState = useRef(agent.state);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const face = document.createElement("boop-face") as BoopFace;
    face.setAttribute("size", String(size));
    face.setAttribute("idle-gaze", "false");
    face.setAttribute("auto-sleep", "0");
    face.setAttribute("motion", "auto");
    if (!interactive) {
      face.setAttribute("petting", "false");
      face.setAttribute("press-squeeze", "false");
      face.setAttribute("antenna-drag", "false");
    }
    face.style.width = `${size}px`;
    face.style.height = `${size}px`;
    face.style.display = "block";
    host.appendChild(face);
    faceRef.current = face;
    return () => {
      faceRef.current = null;
      face.remove();
    };
  }, [size, interactive]);

  useEffect(() => {
    const face = faceRef.current;
    if (!face) return;
    const shape = ROUNDNESS[agent.faceShape] ?? ROUNDNESS.round;
    face.setView(shape.view);
    face.setHeadRoundness(shape.roundness);
    face.setAttribute("color", agent.faceColor);
    face.setAttribute("eye-color", agent.eyeColor);
    if (agent.skin) {
      try {
        face.setSkin(Number(agent.skin));
      } catch {
        face.setSkin(null);
      }
    } else {
      face.setSkin(null);
    }
  }, [agent.faceShape, agent.faceColor, agent.eyeColor, agent.skin]);

  useEffect(() => {
    const face = faceRef.current;
    if (!face) return;
    const previous = previousState.current;
    previousState.current = agent.state;
    if (agent.state === "working" || agent.state === "queued") {
      void face.startWaiting({ variant: "spin" });
    } else {
      face.stopWaiting();
      face.reset();
      if (previous === "working" || previous === "queued") void face.play("success");
    }
  }, [agent.state]);

  return (
    <span
      ref={hostRef}
      className={className}
      data-agent-face={agent.state}
      role="img"
      aria-label={`${agent.name} avatar`}
      style={{ width: size, height: size, flex: "none" }}
    />
  );
}
