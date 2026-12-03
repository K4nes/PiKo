import { spawn } from "node:child_process";
import { watch } from "node:fs";

const entry = "src/server/dev.ts";
const watched = ["src/server", "src/shared"];
let child;
let restarting = false;
let stopping = false;
let timer;

function start() {
  child = spawn(process.execPath, [entry], { stdio: "inherit", env: process.env });
  child.on("exit", (code, signal) => {
    if (stopping || restarting || signal) return;
    if (code !== 0) process.exitCode = code ?? 1;
  });
}

function restart() {
  if (stopping) return;
  restarting = true;
  const previous = child;
  if (!previous || previous.exitCode !== null) {
    restarting = false;
    start();
    return;
  }
  previous.once("exit", () => {
    restarting = false;
    start();
  });
  previous.kill("SIGTERM");
  setTimeout(() => {
    if (previous.exitCode === null) previous.kill("SIGKILL");
  }, 3_000).unref();
}

const watchers = watched.map((dir) => watch(dir, { recursive: true }, () => {
  clearTimeout(timer);
  timer = setTimeout(restart, 120);
}));

function stop() {
  if (stopping) return;
  stopping = true;
  clearTimeout(timer);
  for (const watcher of watchers) watcher.close();
  child?.kill("SIGTERM");
  setTimeout(() => process.exit(0), 1_000).unref();
}

process.on("SIGINT", stop);
process.on("SIGTERM", stop);
start();
