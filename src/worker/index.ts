import { Hono } from "hono";
import type { AuthUser } from "../shared/types";
import { authMode, authenticate, loginUrl, logoutUrl, missingAccessConfig } from "./auth";

type AppEnv = {
  Bindings: Env;
  Variables: { user: AuthUser };
};

const app = new Hono<AppEnv>();

app.get("/api/health", (c) => {
  const url = new URL(c.req.url);
  return c.json({
    ok: true,
    authMode: authMode(c.env),
    configured: !missingAccessConfig(c.env),
    loginUrl: loginUrl(c.env, url.origin),
  });
});

app.post("/api/logout", (c) => c.json({ redirect: logoutUrl(c.env) }));

app.use("/api/*", async (c, next) => {
  if (missingAccessConfig(c.env)) {
    return c.json({ error: "access_not_configured" }, 503);
  }
  const user = await authenticate(c.req.raw, c.env);
  if (!user) return c.json({ error: "unauthorized" }, 401);
  c.set("user", user);
  await next();
});

app.post("/api/test/reset", async (c) => {
  if (authMode(c.env) !== "dev") return c.json({ error: "not_found" }, 404);
  const id = c.env.COMPANION.idFromName("companion");
  const response = await c.env.COMPANION.get(id).fetch(
    new Request("https://companion/test/reset", { method: "POST" }),
  );
  return new Response(response.body, { status: response.status, headers: response.headers });
});

app.get("/api/state", async (c) => {
  const id = c.env.COMPANION.idFromName("companion");
  const url = new URL(c.req.url);
  const target = new URL("https://companion/state");
  target.search = url.search;
  const response = await c.env.COMPANION.get(id).fetch(new Request(target, { method: "GET" }));
  if (!response.ok) return c.json({ error: "state_unavailable" }, 502);
  const state = await response.json<Record<string, unknown>>();
  return c.json({
    ...state,
    user: c.get("user"),
    runtime: {
      build: "v2",
      runtime: "Cloudflare Workers",
      storage: "Durable Object SQLite",
    },
  });
});

app.post("/api/messages", async (c) => {
  const body = (await c.req.json().catch(() => null)) as { agentId?: string; text?: string } | null;
  if (!body?.agentId || typeof body.text !== "string" || !body.text.trim()) {
    return c.json({ error: "agentId and text are required" }, 400);
  }
  const id = c.env.COMPANION.idFromName("companion");
  const response = await c.env.COMPANION.get(id).fetch(
    new Request("https://companion/messages", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
  return new Response(response.body, { status: response.status, headers: response.headers });
});

app.get("/api/stream", async (c) => {
  const id = c.env.COMPANION.idFromName("companion");
  const response = await c.env.COMPANION.get(id).fetch(
    new Request("https://companion/stream", {
      headers: { accept: "text/event-stream" },
      signal: c.req.raw.signal,
    }),
  );
  return response;
});

app.put("/api/settings/appearance", async (c) => {
  const id = c.env.COMPANION.idFromName("companion");
  const body = await c.req.text();
  const response = await c.env.COMPANION.get(id).fetch(
    new Request("https://companion/settings/appearance", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body,
    }),
  );
  return new Response(response.body, { status: response.status, headers: response.headers });
});

app.put("/api/settings/general", async (c) => {
  const id = c.env.COMPANION.idFromName("companion");
  const body = await c.req.text();
  const response = await c.env.COMPANION.get(id).fetch(
    new Request("https://companion/settings/general", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body,
    }),
  );
  return new Response(response.body, { status: response.status, headers: response.headers });
});

app.patch("/api/memory/:id", async (c) => {
  const id = c.env.COMPANION.idFromName("companion");
  const body = await c.req.text();
  const response = await c.env.COMPANION.get(id).fetch(
    new Request(`https://companion/memory/${encodeURIComponent(c.req.param("id"))}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body,
    }),
  );
  return new Response(response.body, { status: response.status, headers: response.headers });
});

app.delete("/api/memory/:id", async (c) => {
  const id = c.env.COMPANION.idFromName("companion");
  const response = await c.env.COMPANION.get(id).fetch(
    new Request(`https://companion/memory/${encodeURIComponent(c.req.param("id"))}`, {
      method: "DELETE",
    }),
  );
  return new Response(response.body, { status: response.status, headers: response.headers });
});

app.patch("/api/agents/:id", async (c) => {
  const id = c.env.COMPANION.idFromName("companion");
  const body = await c.req.text();
  const response = await c.env.COMPANION.get(id).fetch(
    new Request(`https://companion/agents/${encodeURIComponent(c.req.param("id"))}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body,
    }),
  );
  return new Response(response.body, { status: response.status, headers: response.headers });
});

app.post("/api/agents", async (c) => {
  const id = c.env.COMPANION.idFromName("companion");
  const body = await c.req.text();
  const response = await c.env.COMPANION.get(id).fetch(
    new Request("https://companion/agents", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
    }),
  );
  return new Response(response.body, { status: response.status, headers: response.headers });
});

app.post("/api/providers/:id/test", async (c) => {
  const id = c.env.COMPANION.idFromName("companion");
  const body = await c.req.text();
  const response = await c.env.COMPANION.get(id).fetch(
    new Request(`https://companion/providers/${encodeURIComponent(c.req.param("id"))}/test`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
    }),
  );
  return new Response(response.body, { status: response.status, headers: response.headers });
});

app.put("/api/providers/:id", async (c) => {
  const id = c.env.COMPANION.idFromName("companion");
  const body = await c.req.text();
  const response = await c.env.COMPANION.get(id).fetch(
    new Request(`https://companion/providers/${encodeURIComponent(c.req.param("id"))}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body,
    }),
  );
  return new Response(response.body, { status: response.status, headers: response.headers });
});

app.put("/api/models/default", async (c) => {
  const id = c.env.COMPANION.idFromName("companion");
  const body = await c.req.text();
  const response = await c.env.COMPANION.get(id).fetch(
    new Request("https://companion/models/default", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body,
    }),
  );
  return new Response(response.body, { status: response.status, headers: response.headers });
});

app.post("/api/chains/:root/stop", async (c) => {
  const id = c.env.COMPANION.idFromName("companion");
  const root = encodeURIComponent(c.req.param("root"));
  const response = await c.env.COMPANION.get(id).fetch(
    new Request(`https://companion/chains/${root}/stop`, { method: "POST" }),
  );
  return new Response(response.body, { status: response.status, headers: response.headers });
});

app.all("/api/*", (c) => c.json({ error: "not_found" }, 404));

app.get("*", (c) => c.env.ASSETS.fetch(c.req.raw));

app.onError((error, c) => {
  console.error(error);
  return c.json({ error: "internal_error" }, 500);
});

export default app;
export { CompanionDO } from "./companion";
