import { Hono } from "hono";
import { compress } from "hono/compress";
import type { AuthUser, MessageSubmitMode } from "../shared/types.ts";
import { authMode, authenticate, checkPassword, clearSessionCookie, sessionCookie } from "./auth.ts";
import type { Config } from "./config.ts";
import type { PiKoRuntime } from "./runtime.ts";
import { CURRENT_VERSION, getUpdateStatus, triggerSelfUpdate } from "./updater.ts";

type AppEnv = {
  Variables: { user: AuthUser };
};

const RUNTIME_INFO = {
  build: "v3",
  runtime: "Node.js",
  storage: "SQLite (WAL)",
};

export function createApi(runtime: PiKoRuntime, config: Config) {
  const app = new Hono<AppEnv>();
  const compressResponse = compress();

  app.use("*", (c, next) => (c.req.path === "/api/stream" ? next() : compressResponse(c, next)));

  app.get("/api/health", (c) => c.json({
    ok: true,
    version: CURRENT_VERSION,
    authMode: authMode(config),
    configured: true,
    loginUrl: "/login",
  }));

  app.post("/api/login", async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { password?: string };
    if (authMode(config) === "dev") return c.json({ ok: true });
    if (!body.password || !checkPassword(config, body.password)) {
      return c.json({ error: "Wrong password." }, 401);
    }
    c.header("set-cookie", sessionCookie(config, c.req.raw));
    return c.json({ ok: true });
  });

  app.post("/api/logout", (c) => {
    c.header("set-cookie", clearSessionCookie());
    return c.json({ redirect: "/login" });
  });

  app.use("/api/*", async (c, next) => {
    const user = authenticate(c.req.raw, config);
    if (!user) return c.json({ error: "unauthorized" }, 401);
    c.set("user", user);
    await next();
  });

  app.post("/api/test/reset", async (c) => {
    if (authMode(config) !== "dev") return c.json({ error: "not_found" }, 404);
    await runtime.reset();
    return c.json({ ok: true });
  });

  app.get("/api/state", async (c) => {
    const state = await runtime.state(c.req.query("agent"));
    return c.json({
      ...state,
      user: c.get("user"),
      runtime: RUNTIME_INFO,
    });
  });

  app.get("/api/settings/state", (c) => {
    const state = runtime.settingsState();
    return c.json({
      ...state,
      user: c.get("user"),
      runtime: RUNTIME_INFO,
    });
  });

  app.post("/api/messages", async (c) => {
    const body = (await c.req.json().catch(() => null)) as { agentId?: string; text?: string; mode?: MessageSubmitMode } | null;
    if (!body?.agentId || typeof body.text !== "string" || !body.text.trim()) {
      return c.json({ error: "agentId and text are required" }, 400);
    }
    const mode: MessageSubmitMode = body.mode === "steer" ? "steer" : "queue";
    try {
      const result = await runtime.sendMessage(body.agentId, body.text, mode);
      return c.json(result, 202);
    } catch (error) {
      return c.json({ error: error instanceof Error ? error.message : "Message failed." }, 400);
    }
  });

  app.get("/api/update", async (c) => {
    const force = c.req.query("force") === "1" || c.req.query("force") === "true";
    return c.json(await getUpdateStatus(force));
  });

  app.post("/api/update", async (c) => {
    try {
      return c.json(await triggerSelfUpdate(), 202);
    } catch (error) {
      return c.json({ error: error instanceof Error ? error.message : "Update failed." }, 400);
    }
  });

  app.get("/api/stream", (c) => runtime.stream(c.req.raw));

  app.put("/api/settings/appearance", async (c) => {
    try {
      const body = await c.req.json() as { mode?: "light" | "dark" | "system"; family?: string };
      return c.json({ appearance: runtime.db.updateAppearance(body) });
    } catch (error) {
      return c.json({ error: error instanceof Error ? error.message : "Save failed." }, 400);
    }
  });

  app.put("/api/settings/general", async (c) => {
    try {
      const body = await c.req.json() as {
        name?: string;
        timezone?: string;
        startPage?: "lead" | "last" | "settings";
        reduceMotion?: boolean;
      };
      return c.json({ general: runtime.db.updateGeneral(body) });
    } catch (error) {
      return c.json({ error: error instanceof Error ? error.message : "Save failed." }, 400);
    }
  });

  app.patch("/api/memory/:id", async (c) => {
    try {
      const body = await c.req.json() as { text?: string; category?: string; confidence?: number };
      return c.json({ fact: runtime.db.memoryFromRow(runtime.db.updateMemory(c.req.param("id"), body)) });
    } catch (error) {
      return c.json({ error: error instanceof Error ? error.message : "Update failed." }, 400);
    }
  });

  app.delete("/api/memory/:id", (c) => {
    try {
      runtime.db.deleteMemory(c.req.param("id"));
      return c.json({ ok: true });
    } catch (error) {
      return c.json({ error: error instanceof Error ? error.message : "Delete failed." }, 400);
    }
  });

  app.patch("/api/agents/:id", async (c) => {
    try {
      const body = await c.req.json() as Parameters<PiKoRuntime["updateAgent"]>[1];
      const agent = await runtime.updateAgent(c.req.param("id"), body);
      return c.json({ agent: runtime.db.agentFromRow(agent, runtime.db.agentState(agent.id)) });
    } catch (error) {
      return c.json({ error: error instanceof Error ? error.message : "Update failed." }, 400);
    }
  });

  app.delete("/api/agents/:id", async (c) => {
    try {
      await runtime.deleteAgent(c.req.param("id"));
      return c.json({ ok: true });
    } catch (error) {
      return c.json({ error: error instanceof Error ? error.message : "Delete failed." }, 400);
    }
  });

  app.post("/api/agents", async (c) => {
    try {
      const body = await c.req.json() as Parameters<PiKoRuntime["createAgent"]>[0];
      const agent = await runtime.createAgent(body);
      return c.json({ agent: runtime.db.agentFromRow(agent, runtime.db.agentState(agent.id)) }, 201);
    } catch (error) {
      return c.json({ error: error instanceof Error ? error.message : "Agent creation failed." }, 400);
    }
  });

  app.post("/api/providers/test", async (c) => {
    const body = await c.req.json().catch(() => ({})) as { baseUrl?: string; key?: string };
    const result = await runtime.testNewProvider(body);
    return c.json(result, result.ok ? 200 : 400);
  });

  app.post("/api/providers/:id/test", async (c) => {
    const body = await c.req.json().catch(() => ({})) as { baseUrl?: string; key?: string };
    const result = await runtime.testSavedProvider(c.req.param("id"), body);
    return c.json(result, result.ok ? 200 : 400);
  });

  app.post("/api/providers", async (c) => {
    try {
      const body = await c.req.json().catch(() => ({})) as { name?: string; baseUrl?: string; key?: string };
      return c.json(await runtime.createCustomProvider(body), 201);
    } catch (error) {
      return c.json({ error: error instanceof Error ? error.message : "Save failed." }, 400);
    }
  });

  app.post("/api/providers/:id/refresh", async (c) => {
    try {
      return c.json(await runtime.refreshProvider(c.req.param("id")));
    } catch (error) {
      return c.json({ error: error instanceof Error ? error.message : "Refresh failed." }, 400);
    }
  });

  app.delete("/api/providers/:id", async (c) => {
    try {
      await runtime.deleteCustomProvider(c.req.param("id"));
      return c.json({ ok: true });
    } catch (error) {
      return c.json({ error: error instanceof Error ? error.message : "Delete failed." }, 400);
    }
  });

  app.put("/api/providers/:id", async (c) => {
    try {
      const body = await c.req.json().catch(() => ({})) as { name?: string; baseUrl?: string; key?: string };
      return c.json(await runtime.saveProvider(c.req.param("id"), body));
    } catch (error) {
      return c.json({ error: error instanceof Error ? error.message : "Save failed." }, 400);
    }
  });

  app.put("/api/models/default", async (c) => {
    try {
      const body = await c.req.json() as { providerId?: string; modelId?: string };
      if (!body.providerId || !body.modelId) throw new Error("providerId and modelId are required.");
      runtime.db.setDefaultModel(body.providerId, body.modelId);
      runtime.changed();
      return c.json({ ok: true });
    } catch (error) {
      return c.json({ error: error instanceof Error ? error.message : "Save failed." }, 400);
    }
  });

  app.post("/api/chains/:root/stop", async (c) => {
    try {
      await runtime.stopChain(c.req.param("root"));
      return c.json({ ok: true });
    } catch (error) {
      return c.json({ error: error instanceof Error ? error.message : "Stop failed." }, 400);
    }
  });

  app.all("/api/*", (c) => c.json({ error: "not_found" }, 404));

  app.onError((error, c) => {
    console.error(error);
    return c.json({ error: "internal_error" }, 500);
  });

  return app;
}
