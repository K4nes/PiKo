import { useEffect, useRef, useState } from "react";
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

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function AgentFace({
  agent,
  size = 26,
  interactive = true,
  className,
}: AgentFaceProps) {
  const hostRef = useRef<HTMLSpanElement>(null);
  const [face, setFace] = useState<BoopFace | null>(null);
  const previousState = useRef(agent.state);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches
      || document.documentElement.dataset.reduceMotion === "true";
    if (reduceMotion) return;
    let cancelled = false;
    let element: BoopFace | null = null;
    void import("boopface")
      .then(() => {
        if (cancelled || !hostRef.current) return;
        element = document.createElement("boop-face") as BoopFace;
        element.setAttribute("size", String(size));
        element.setAttribute("idle-gaze", "false");
        element.setAttribute("auto-sleep", "0");
        element.setAttribute("motion", "auto");
        if (!interactive) {
          element.setAttribute("petting", "false");
          element.setAttribute("press-squeeze", "false");
          element.setAttribute("antenna-drag", "false");
        }
        element.style.width = `${size}px`;
        element.style.height = `${size}px`;
        element.style.display = "block";
        hostRef.current.appendChild(element);
        setFace(element);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      element?.remove();
      setFace(null);
    };
  }, [size, interactive]);

  useEffect(() => {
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
  }, [face, agent.faceShape, agent.faceColor, agent.eyeColor, agent.skin]);

  useEffect(() => {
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
  }, [face, agent.state]);

  return (
    <span
      ref={hostRef}
      className={className}
      data-agent-face={agent.state}
      role="img"
      aria-label={`${agent.name} avatar`}
      style={{ width: size, height: size, flex: "none", position: "relative" }}
    >
      {face ? null : (
        <span
          className="agent-face-fallback"
          aria-hidden="true"
          style={{
            background: agent.faceColor,
            color: agent.eyeColor,
            fontSize: Math.max(9, Math.round(size * 0.34)),
          }}
        >
          {initials(agent.name)}
        </span>
      )}
    </span>
  );
}
