import { useEffect, useState } from "react";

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
    <div className="login">
      <header className="login-header">
        <span className="brand">
          <span className="bmark">π</span>Pi
        </span>
        <span className="access-pill">
          <CloudMark size={13} />
          Cloudflare Access
        </span>
      </header>
      <main className="login-main">
        <div className="login-panel">
          <div className="login-icon">
            <CloudMark />
          </div>
          <h1>{denied ? "Access denied" : "Sign in to Pi"}</h1>
          <p>
            {denied
              ? "The Cloudflare account you used is not allowed by this deployment's Access policy."
              : local
                ? "This deployment is private. Local development uses a bypass; production uses Cloudflare Access."
                : "This deployment is private. Use the Cloudflare account with access to it."}
          </p>
          <div className="login-cta">
            <a className="login-btn" href={action}>
              {denied ? "Try another account" : "Continue with Cloudflare"}
            </a>
          </div>
          <p className="login-policy">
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
