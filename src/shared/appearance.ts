import type { FaceShape } from "./types";

export const AVATARS = ["amber", "teal", "violet", "blue", "rose", "green"];
export const FACE_SHAPES: FaceShape[] = ["flat", "soft", "round", "squared", "3d"];
export const FACE_COLORS = ["#e7a23c", "#ff7a4d", "#f1e9df", "#a7c080", "#7aa2f7", "#cba6f7", "#e06a63"];
export const EYE_COLORS = ["#0b0b0b", "#f2f2ef", "#7aa2f7", "#a7c080", "#e7a23c", "#e06a63", "#cba6f7"];
export const SKINS = ["101", "201", "301", "401", "501", "601", "701", "801"];

export type AgentAppearance = {
  avatar: string;
  faceShape: FaceShape;
  faceColor: string;
  eyeColor: string;
  skin: string | null;
};

function pick<T>(values: readonly T[]): T {
  return values[Math.floor(Math.random() * values.length)]!;
}

function same(left: AgentAppearance, right: Partial<AgentAppearance>): boolean {
  return left.avatar === right.avatar
    && left.faceShape === right.faceShape
    && left.faceColor === right.faceColor
    && left.eyeColor === right.eyeColor
    && left.skin === right.skin;
}

export function randomAppearance(avoid?: Partial<AgentAppearance>): AgentAppearance {
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const value: AgentAppearance = {
      avatar: pick(AVATARS),
      faceShape: pick(FACE_SHAPES),
      faceColor: pick(FACE_COLORS),
      eyeColor: pick(EYE_COLORS.filter((color) => color !== "#0b0b0b")),
      skin: Math.random() < 0.35 ? null : pick(SKINS),
    };
    if (!avoid || !same(value, avoid)) return value;
  }
  const fallback: AgentAppearance = {
    avatar: pick(AVATARS),
    faceShape: pick(FACE_SHAPES),
    faceColor: pick(FACE_COLORS),
    eyeColor: "#f2f2ef",
    skin: null,
  };
  if (avoid && same(fallback, avoid)) {
    fallback.faceColor = FACE_COLORS.find((color) => color !== avoid.faceColor) ?? fallback.faceColor;
  }
  return fallback;
}
