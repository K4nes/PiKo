import { lstat, realpath as fsRealpath } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Context } from "@earendil-works/chord/context";
import { ExecutionError, FileError, type Result, type ShellExecOptions, type ShellExecResult } from "@earendil-works/pi-durable/env";
import { NodeExecutionEnv } from "@earendil-works/pi-durable/env/node";

function inside(root: string, path: string): boolean {
  const rel = relative(root, path);
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

/**
 * Local execution environment that confines the built-in file tools to one agent workspace.
 * The shell is wrapped by `sandbox-bash.sh`, which runs it in a bubblewrap mount namespace.
 */
export class ConfinedExecutionEnv extends NodeExecutionEnv {
  private readonly root: string;
  private rootReal: Promise<string> | undefined;

  constructor(options: { cwd: string; shellPath?: string }) {
    super({
      ...options,
      ...(options.shellPath === undefined && process.platform === "linux"
        ? { shellPath: fileURLToPath(new URL("./sandbox-bash.sh", import.meta.url)) }
        : {}),
    });
    this.root = resolve(options.cwd);
  }

  private realRoot(): Promise<string> {
    this.rootReal ??= fsRealpath(this.root).catch(() => this.root);
    return this.rootReal;
  }

  private async realTarget(path: string): Promise<string> {
    try {
      return await fsRealpath(path);
    } catch {
      try {
        return join(await fsRealpath(dirname(path)), basename(path));
      } catch {
        return path;
      }
    }
  }

  private async allowed(path: string): Promise<boolean> {
    if (!inside(this.root, path)) return false;
    try {
      if ((await lstat(path)).isSymbolicLink()) return false;
    } catch {
      // A new path: its real parent is checked below.
    }
    return inside(await this.realRoot(), await this.realTarget(path));
  }

  private denied(path: string): { ok: false; error: FileError } {
    return {
      ok: false,
      error: new FileError("permission_denied", `Path is outside this agent's workspace: ${path}`, path),
    };
  }

  override async absolutePath(path: string, context: Context): Promise<Result<string, FileError>> {
    const result = await super.absolutePath(path, context);
    if (!result.ok) return result;
    return await this.allowed(result.value) ? result : this.denied(result.value);
  }

  override async joinPath(parts: string[], context: Context): Promise<Result<string, FileError>> {
    const result = await super.joinPath(parts, context);
    if (!result.ok) return result;
    return await this.allowed(result.value) ? result : this.denied(result.value);
  }

  override async canonicalPath(path: string, context: Context): Promise<Result<string, FileError>> {
    const result = await super.canonicalPath(path, context);
    if (!result.ok) return result;
    return await this.allowed(result.value) ? result : this.denied(result.value);
  }

  override async exec(
    command: string | readonly string[],
    options: ShellExecOptions | undefined,
    context: Context,
  ): Promise<Result<ShellExecResult, ExecutionError>> {
    if (options?.cwd) {
      const cwd = resolve(this.cwd, options.cwd);
      if (!(await this.allowed(cwd))) {
        return { ok: false, error: new ExecutionError("spawn_error", `Working directory is outside this agent's workspace: ${options.cwd}`) };
      }
    }
    return super.exec(command, options, context);
  }
}
