import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import type { AuthMode, AuthUser } from "../shared/types";

const jwksByTeam = new Map<string, JWTVerifyGetKey>();

export function authMode(env: Env): AuthMode {
  return env.AUTH_DEV_BYPASS === "1" ? "dev" : "access";
}

function teamOrigin(env: Env): string {
  const raw = (env.ACCESS_TEAM_DOMAIN ?? "").trim();
  return (raw.startsWith("http") ? raw : `https://${raw}`).replace(/\/+$/, "");
}

export function loginUrl(env: Env, origin: string): string {
  if (authMode(env) === "dev") return "/";
  if (env.ACCESS_LOGIN_URL) return env.ACCESS_LOGIN_URL;
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) return "/login";
  const team = teamOrigin(env);
  const teamName = new URL(team).hostname.split(".")[0] ?? "access";
  return `${team}/cdn-cgi/access/login/${teamName}?redirect_url=${encodeURIComponent(`${origin}/`)}`;
}

export function logoutUrl(env: Env): string {
  if (authMode(env) === "dev") return "/login";
  return env.ACCESS_LOGOUT_URL ?? "/cdn-cgi/access/logout";
}

async function accessUser(request: Request, env: Env): Promise<AuthUser | null> {
  const token = request.headers.get("cf-access-jwt-assertion");
  if (!token) return null;
  const team = teamOrigin(env);
  let jwks = jwksByTeam.get(team);
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(`${team}/cdn-cgi/access/certs`));
    jwksByTeam.set(team, jwks);
  }
  try {
    const { payload } = await jwtVerify(token, jwks, {
      issuer: team,
      audience: env.ACCESS_AUD,
    });
    const email = typeof payload.email === "string" ? payload.email : "";
    if (!email) return null;
    const name = typeof payload.name === "string" ? payload.name : email.split("@")[0];
    return { email, name };
  } catch {
    return null;
  }
}

export async function authenticate(request: Request, env: Env): Promise<AuthUser | null> {
  if (authMode(env) === "dev") {
    return { email: "owner@local", name: "Local owner" };
  }
  return accessUser(request, env);
}

export function missingAccessConfig(env: Env): boolean {
  return authMode(env) === "access" && (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD);
}
