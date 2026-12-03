import { createHmac, timingSafeEqual } from "node:crypto";
import type { AuthMode, AuthUser } from "../shared/types.ts";
import type { Config } from "./config.ts";

export const AUTH_COOKIE = "piko_session";
const MAX_AGE_SECONDS = 60 * 60 * 24 * 7;

function signature(secret: string, value: string): string {
  return createHmac("sha256", secret).update(value).digest("base64url");
}

function passwordTag(config: Config): string {
  return signature(config.authSecret, `password:${config.appPassword ?? ""}`);
}

function equal(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

function cookie(request: Request, name: string): string | null {
  const header = request.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

export function authMode(config: Config): AuthMode {
  return config.appPassword ? "password" : "dev";
}

export function sessionCookie(config: Config, request: Request): string {
  const expires = Date.now() + MAX_AGE_SECONDS * 1000;
  const tag = passwordTag(config);
  const value = `${expires}.${tag}.${signature(config.authSecret, `${expires}.${tag}`)}`;
  const secure = request.headers.get("x-forwarded-proto") === "https" || new URL(request.url).protocol === "https:";
  return `${AUTH_COOKIE}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${MAX_AGE_SECONDS}${secure ? "; Secure" : ""}`;
}

export function clearSessionCookie(): string {
  return `${AUTH_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

export function checkPassword(config: Config, candidate: string): boolean {
  if (!config.appPassword) return true;
  return equal(signature(config.authSecret, candidate), signature(config.authSecret, config.appPassword));
}

export function authenticate(request: Request, config: Config): AuthUser | null {
  if (authMode(config) === "dev") return { email: "owner@local", name: "Local owner" };
  const value = cookie(request, AUTH_COOKIE);
  if (!value) return null;
  const [expires, tag, received] = value.split(".");
  if (!expires || !tag || !received) return null;
  const expiry = Number(expires);
  if (!Number.isFinite(expiry) || expiry < Date.now()) return null;
  if (!equal(passwordTag(config), tag)) return null;
  if (!equal(signature(config.authSecret, `${expires}.${tag}`), received)) return null;
  return { email: "owner@local", name: "Owner" };
}
