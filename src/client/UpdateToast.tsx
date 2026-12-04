import { ArrowUpCircle, CheckCircle2, RefreshCw, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { UpdateStatus } from "../shared/types";
import { getHealth, getUpdateStatus, triggerUpdate, Unauthorized } from "./api";
import { Button } from "@/components/motion/button";

const DISMISSED_KEY = "piko:dismissed-update";

export type UpdateController = {
  status: UpdateStatus | null;
  checking: boolean;
  applying: boolean;
  updatedVersion: string | null;
  error: string | null;
  dismissed: boolean;
  refresh: (force?: boolean) => Promise<void>;
  applyUpdate: () => Promise<void>;
  dismiss: () => void;
};

export function useUpdateMonitor({ autoCheck = true } = {}): UpdateController {
  const [status, setStatus] = useState<UpdateStatus | null>(null);
  const [checking, setChecking] = useState(false);
  const [applying, setApplying] = useState(false);
  const [updatedVersion, setUpdatedVersion] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dismissedVersion, setDismissedVersion] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(DISMISSED_KEY);
    } catch {
      return null;
    }
  });

  const refresh = useCallback(async (force = false) => {
    setChecking(true);
    setError(null);
    try {
      const next = await getUpdateStatus(force);
      setStatus(next);
    } catch (caught) {
      if (caught instanceof Unauthorized) {
        window.location.assign("/login");
        return;
      }
      setError(caught instanceof Error ? caught.message : "Could not check for updates.");
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    if (!autoCheck) return;
    void refresh(false);
  }, [autoCheck, refresh]);

  const applyUpdate = useCallback(async () => {
    const priorVersion = status?.currentVersion ?? null;
    const expectedTarget = status?.latestVersion ?? null;
    setApplying(true);
    setError(null);
    try {
      await triggerUpdate();
    } catch (caught) {
      setApplying(false);
      setError(caught instanceof Error ? caught.message : "Could not start update.");
      return;
    }

    const startedAt = Date.now();
    const deadline = startedAt + 90_000;
    let sawRestart = false;
    while (Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 2_000));
      try {
        const health = await getHealth();
        if (health.ok) {
          if (health.version && priorVersion && health.version !== priorVersion) {
            setUpdatedVersion(health.version);
            setApplying(false);
            setTimeout(() => window.location.reload(), 1_200);
            return;
          }
          if (sawRestart && health.version) {
            setUpdatedVersion(expectedTarget ?? health.version);
            setApplying(false);
            setTimeout(() => window.location.reload(), 1_200);
            return;
          }
        }
      } catch {
        sawRestart = true;
      }
    }
    setApplying(false);
    setError("Update timed out waiting for restart. Reload to check the running version.");
  }, [status?.currentVersion, status?.latestVersion]);

  const dismiss = useCallback(() => {
    const version = status?.latestVersion ?? "";
    setDismissedVersion(version || null);
    try {
      if (version) sessionStorage.setItem(DISMISSED_KEY, version);
    } catch {
      // Ignore storage failures.
    }
  }, [status?.latestVersion]);

  const dismissed = Boolean(status?.latestVersion && dismissedVersion === status.latestVersion);
  return {
    status,
    checking,
    applying,
    updatedVersion,
    error: error ?? status?.error ?? null,
    dismissed,
    refresh,
    applyUpdate,
    dismiss,
  };
}

export function UpdateToast({ controller }: { controller: UpdateController }) {
  const { status, applying, updatedVersion, error, dismissed, applyUpdate, dismiss } = controller;

  const visible = Boolean(
    updatedVersion
      || applying
      || (status?.updateAvailable && !dismissed),
  );
  if (!visible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-3 top-14 z-40 rounded-2xl border border-border bg-card/95 p-3 shadow-lg backdrop-blur-sm sm:inset-x-auto sm:top-auto sm:right-4 sm:bottom-4 sm:w-88"
    >
      <div className="flex items-start gap-2.5">
        <span className="mt-0.5 shrink-0 text-primary">
          {updatedVersion ? (
            <CheckCircle2 className="size-4 text-success" />
          ) : applying ? (
            <RefreshCw className="size-4 animate-spin" />
          ) : (
            <ArrowUpCircle className="size-4" />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-xs font-semibold text-foreground">
            {updatedVersion
              ? `Updated to v${updatedVersion}`
              : applying
                ? `Updating to v${status?.latestVersion ?? "latest"}…`
                : `PiKo v${status?.latestVersion} available`}
          </div>
          <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
            {updatedVersion
              ? "Reloading workspace…"
              : applying
                ? "Downloading release and restarting service."
                : status?.canSelfUpdate
                  ? `Running v${status.currentVersion}. Update directly from PiKo.`
                  : `Running v${status?.currentVersion}. Run sudo piko update (or sudo piko setup once to enable 1-click updates).`}
          </p>
          {error && !applying ? (
            <p className="mt-1 text-[11px] text-destructive">{error}</p>
          ) : null}
          {!updatedVersion && !applying ? (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {status?.canSelfUpdate ? (
                <Button size="sm" className="h-7 rounded-full px-3 text-[11px]" onClick={() => void applyUpdate()}>
                  Update now
                </Button>
              ) : null}
              {status?.releaseUrl ? (
                <a
                  href={status.releaseUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-7 items-center rounded-full border border-border px-2.5 text-[11px] font-medium text-foreground hover:bg-muted/60"
                >
                  Release notes
                </a>
              ) : null}
            </div>
          ) : null}
        </div>
        {!applying && !updatedVersion ? (
          <Button
            variant="ghost"
            size="icon"
            aria-label="Dismiss update notification"
            className="size-6 shrink-0 rounded-full"
            onClick={dismiss}
          >
            <X className="size-3.5" />
          </Button>
        ) : null}
      </div>
    </div>
  );
}
