import { useEffect, useState } from "react";
import { AgentFace } from "./AgentFace";

type Health = {
  authMode: "access" | "dev";
  loginUrl: string;
};

function CloudMark({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M7.4 18.4h9.3a4.1 4.1 0 0 0 .6-8.1 6.1 6.1 0 0 0-11.6 1.5 3.4 3.4 0 0 0 1.7 6.6Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function Login() {
  const [health, setHealth] = useState<Health | null>(null);
  const denied = new URLSearchParams(window.location.search).get("denied") === "1";
  const local = health?.authMode === "dev";
  const action = health?.loginUrl ?? "/";

  useEffect(() => {
    let live = true;
    fetch("/api/health")
      .then((response) => response.json() as Promise<Health>)
      .then((value) => {
        if (live) setHealth(value);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-border px-4">
        <span className="flex items-center gap-2 text-sm font-semibold">
          <span className="grid size-6 place-items-center rounded-lg bg-primary text-xs text-primary-foreground">π</span>
          Pi
        </span>
        <span className="flex items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 text-[10px] text-muted-foreground">
          <CloudMark size={12} />
          Cloudflare Access
        </span>
      </header>
      <main className="grid flex-1 place-items-center px-4 py-10">
        <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 shadow-sm">
          <div className="mx-auto grid size-16 place-items-center">
            <AgentFace
              agent={{ name: "Pi", faceShape: "round", faceColor: "#e7a23c", eyeColor: "#0b0b0b", skin: null, state: "idle" }}
              size={64}
            />
          </div>
          <h1 className="mt-5 text-center text-lg font-semibold tracking-tight">
            {denied ? "Access denied" : "Sign in to Pi"}
          </h1>
          <p className="mt-2 text-center text-xs leading-5 text-muted-foreground">
            {denied
              ? "The Cloudflare account you used is not allowed by this deployment's Access policy."
              : local
                ? "This deployment is private. Local development uses a bypass; production uses Cloudflare Access."
                : "This deployment is private. Use the Cloudflare account with access to it."}
          </p>
          <a
            className="mt-5 flex h-10 w-full items-center justify-center gap-2 rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
            href={action}
          >
            <CloudMark size={16} />
            {denied ? "Try another account" : "Continue with Cloudflare"}
          </a>
          <p className="mt-4 text-center text-[10px] leading-4 text-muted-foreground">
            {denied
              ? "Access is managed by the owner. Ask them to add your Cloudflare account."
              : local
                ? "Local bypass. Production follows the Cloudflare Access policy."
                : "No sign-up. Access follows the Cloudflare Access policy."}
          </p>
        </div>
      </main>
    </div>
  );
}
