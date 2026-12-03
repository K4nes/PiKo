import { useEffect, useState, type FormEvent } from "react";
import { AgentFace } from "./AgentFace";

type Health = {
  authMode: "dev" | "password";
  loginUrl: string;
};

function LockMark({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <rect
        x="5.5"
        y="10.5"
        width="13"
        height="9"
        rx="2"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
      />
      <path
        d="M8.5 10.5V7.8a3.5 3.5 0 0 1 7 0v2.7"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

export default function Login() {
  const [health, setHealth] = useState<Health | null>(null);
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const denied = new URLSearchParams(window.location.search).get("denied") === "1";
  const dev = health?.authMode === "dev";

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

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const response = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (response.ok) {
        window.location.assign("/");
        return;
      }
      setError("Wrong password.");
    } catch {
      setError("Wrong password.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-border bg-card/60 px-4 backdrop-blur-sm">
        <span className="flex items-center gap-2 text-sm font-semibold tracking-tight">
          <span className="grid size-7 place-items-center rounded-xl bg-primary text-xs font-bold text-primary-foreground shadow-xs">π</span>
          PiKo
        </span>
        <span className="flex items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 text-[10px] font-medium text-muted-foreground">
          <LockMark size={12} />
          Private
        </span>
      </header>
      <main className="grid flex-1 place-items-center px-4 py-10">
        <div className="piko-canvas w-full max-w-sm rounded-[24px] border border-border bg-card p-6">
          <div className="piko-stage mx-auto flex flex-col items-center justify-center rounded-2xl py-6">
            <AgentFace
              agent={{ name: "Pi", faceShape: "round", faceColor: "#e7a23c", eyeColor: "#0b0b0b", skin: null, state: "idle" }}
              size={72}
            />
          </div>
          <h1 className="mt-5 text-center text-lg font-semibold tracking-tight">Sign in to PiKo</h1>
          {denied ? (
            <p className="mt-2 text-center text-xs leading-5 text-destructive" role="status">
              Your previous sign-in was denied. Try again.
            </p>
          ) : null}
          {health === null ? (
            <p className="mt-5 text-center text-xs text-muted-foreground">Checking sign-in…</p>
          ) : dev ? (
            <>
              <p className="mt-2 text-center text-xs leading-5 text-muted-foreground">Local development mode.</p>
              <a
                className="mt-5 flex h-10 w-full items-center justify-center rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
                href="/"
              >
                Continue locally
              </a>
            </>
          ) : (
            <>
              <p className="mt-2 text-center text-xs leading-5 text-muted-foreground">
                Enter the password for this PiKo deployment.
              </p>
              <form className="mt-5 grid gap-2" onSubmit={handleSubmit}>
                <label className="text-xs font-medium text-muted-foreground" htmlFor="login-password">
                  Password
                </label>
                <input
                  id="login-password"
                  className="settings-input h-10 w-full"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  disabled={submitting}
                  required
                  autoFocus
                />
                {error ? (
                  <p className="text-xs text-destructive" role="alert">
                    {error}
                  </p>
                ) : null}
                <button
                  type="submit"
                  className="mt-1 flex h-10 w-full items-center justify-center rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-progress disabled:opacity-50"
                  disabled={submitting}
                >
                  Sign in
                </button>
              </form>
            </>
          )}
          <p className="mt-4 text-center text-[10px] leading-4 text-muted-foreground">
            {dev ? "No password is needed on this machine." : "This deployment is private."}
          </p>
        </div>
      </main>
    </div>
  );
}
