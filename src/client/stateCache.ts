import type { AppState, SettingsState } from "../shared/types";

let workspace: AppState | null = null;
let settings: SettingsState | null = null;

export function readWorkspaceState(): AppState | null {
  return workspace;
}

export function readSettingsState(): SettingsState | null {
  return settings ?? workspace;
}

export function cacheWorkspaceState(state: AppState): void {
  workspace = state;
  settings = state;
}

export function cacheSettingsState(state: SettingsState): void {
  settings = state;
  if (workspace) workspace = { ...workspace, ...state };
}
