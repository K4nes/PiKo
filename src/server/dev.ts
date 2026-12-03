import { createServer } from "node:http";
import { getRequestListener } from "@hono/node-server";
import { createServer as createViteServer, type ViteDevServer } from "vite";
import { loadConfig } from "./config.ts";
import { AppDatabase } from "./db.ts";
import { createApi } from "./app.ts";
import { CompanionRuntime } from "./runtime.ts";

async function main(): Promise<void> {
  const config = loadConfig();
  config.host = process.env.HOST?.trim() || "127.0.0.1";
  config.port = Number(process.env.PORT ?? "5173");

  const db = new AppDatabase(config.dataDir);
  const runtime = new CompanionRuntime(db, config);
  await runtime.start();
  const app = createApi(runtime, config);
  const listener = getRequestListener(app.fetch);

  let vite: ViteDevServer | undefined;
  const server = createServer((request, response) => {
    if (request.url?.startsWith("/api/")) {
      void listener(request, response);
      return;
    }
    vite?.middlewares(request, response, () => {
      response.statusCode = 404;
      response.end("Not found");
    });
  });

  vite = await createViteServer({
    server: { middlewareMode: true, hmr: { server } },
    appType: "spa",
  });

  server.listen(config.port, config.host, () => {
    console.log(`Pi Companion dev server on http://${config.host}:${config.port}`);
  });

  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    server.close();
    await vite?.close();
    await runtime.close();
    db.close();
    process.exit(0);
  };
  process.on("SIGINT", () => void stop());
  process.on("SIGTERM", () => void stop());
}

await main();
