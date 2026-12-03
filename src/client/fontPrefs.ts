export const FONT_SIZE_MIN = 12;
export const FONT_SIZE_MAX = 20;
export const FONT_WEIGHTS = [400, 500, 600] as const;

export type FontWeight = (typeof FONT_WEIGHTS)[number];

export type TypographyPreferences = {
  size: number;
  weight: FontWeight;
};

export const DEFAULT_TYPOGRAPHY: TypographyPreferences = {
  size: 16,
  weight: 400,
};

const STORAGE_KEY = "piko.typography";
const LEGACY_STORAGE_KEY = "pi.typography";

function clampSize(value: unknown): number {
  const size = Number(value);
  if (!Number.isFinite(size)) return DEFAULT_TYPOGRAPHY.size;
  return Math.min(FONT_SIZE_MAX, Math.max(FONT_SIZE_MIN, Math.round(size)));
}

function normalizeWeight(value: unknown): FontWeight {
  const weight = Number(value);
  return FONT_WEIGHTS.includes(weight as FontWeight)
    ? (weight as FontWeight)
    : DEFAULT_TYPOGRAPHY.weight;
}

export function readTypography(): TypographyPreferences {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
      ?? window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_TYPOGRAPHY };
    const parsed = JSON.parse(raw) as Partial<TypographyPreferences>;
    return {
      size: clampSize(parsed.size),
      weight: normalizeWeight(parsed.weight),
    };
  } catch {
    return { ...DEFAULT_TYPOGRAPHY };
  }
}

export function applyTypography(preferences: TypographyPreferences): void {
  const root = document.documentElement;
  root.style.setProperty("--reading-size", `${preferences.size}px`);
  root.style.setProperty("--reading-weight", String(preferences.weight));
}

export function saveTypography(preferences: TypographyPreferences): void {
  applyTypography(preferences);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
  } catch {
    // A blocked storage quota should not break changing the local size.
  }
}

export function stepTypography(
  preferences: TypographyPreferences,
  field: "size" | "weight",
  direction: -1 | 1,
): TypographyPreferences {
  if (field === "size") {
    return {
      ...preferences,
      size: Math.min(FONT_SIZE_MAX, Math.max(FONT_SIZE_MIN, preferences.size + direction)),
    };
  }
  const index = FONT_WEIGHTS.indexOf(preferences.weight);
  const next = Math.min(FONT_WEIGHTS.length - 1, Math.max(0, index + direction));
  return { ...preferences, weight: FONT_WEIGHTS[next]! };
}
