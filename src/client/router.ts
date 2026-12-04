import { useSyncExternalStore } from "react";

const listeners = new Set<() => void>();

export function navigate(path: string, options?: { replace?: boolean }): void {
  if (window.location.pathname === path) return;
  if (options?.replace) window.history.replaceState(null, "", path);
  else window.history.pushState(null, "", path);
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener("popstate", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("popstate", listener);
  };
}

export function usePathname(): string {
  return useSyncExternalStore(subscribe, () => window.location.pathname);
}
