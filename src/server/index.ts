import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadConfig } from "./config.ts";
import { AppDatabase } from "./db.ts";
import { createApi } from "./app.ts";
import { PiKoRuntime } from "./runtime.ts";

// Resolve from the module, not the working directory: releases run under /opt/piko.
const CLIENT_DIR = fileURLToPath(new URL("../../dist/client", import.meta.url));

async function main(): Promise<void> {
  const config = loadConfig();
  if (!config.appPassword) {
    console.warn("APP_PASSWORD is unset: every request is treated as the owner. Set it before exposing this server.");
  }
  const db = new AppDatabase(config.dataDir);
  const runtime = new PiKoRuntime(db, config);
  await runtime.start();

  const app = createApi(runtime, config);
  app.use("*", serveStatic({ root: CLIENT_DIR }));
  app.get("*", serveStatic({ path: resolve(CLIENT_DIR, "index.html") }));

  const server = serve({ fetch: app.fetch, port: config.port, hostname: config.host }, (info) => {
    console.log(`PiKo listening on http://${info.address}:${info.port}`);
  });

  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    server.close();
    await runtime.close();
    db.close();
    process.exit(0);
  };
  process.on("SIGINT", () => void stop());
  process.on("SIGTERM", () => void stop());
}

await main();
