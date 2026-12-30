import { execFile, type ExecFileException } from "node:child_process";
import { access, constants } from "node:fs/promises";
import { dirname, join } from "node:path";
import { z } from "zod";
import type { AccountStatus } from "../shared/types.ts";
import { claudeEnvironment } from "./environment.ts";

const optional = z.string().nullable().catch(null);
const statusAnswer = z.object({ loggedIn: z.boolean(), email: optional, subscriptionType: optional });
const TIMEOUT_MS = 30_000;

/** Asks Claude Code which account is logged in to a folder. Sends nothing to Claude itself. */
export function readAccount(claudePath: string, configDir: string | null, baseEnv: NodeJS.ProcessEnv): Promise<AccountStatus> {
  return new Promise((resolve) => {
    const options = { env: claudeEnvironment(baseEnv, configDir), timeout: TIMEOUT_MS, windowsHide: true };
    // Logged out is reported with exit code 1, so the answer counts rather than the error.
    const answered = (error: ExecFileException | null, stdout: string): void => {
      if (error && (error.code === "ENOENT" || error.code === "EACCES")) { resolve({ state: "noClaude" }); return; }
      try {
        const { loggedIn, email, subscriptionType } = statusAnswer.parse(JSON.parse(stdout));
        resolve(loggedIn ? { state: "ready", email, plan: subscriptionType } : { state: "loggedOut" });
      } catch {
        resolve({ state: "unknown" });
      }
    };
    try {
      execFile(claudePath, ["auth", "status"], options, answered);
    } catch {
      // Thrown for what cannot be started at all, such as a file that is not a program.
      resolve({ state: "noClaude" });
    }
  });
}

const NPM_PROGRAM = join("node_modules", "@anthropic-ai", "claude-code", "bin", "claude.exe");

async function firstProgram(files: readonly string[]): Promise<string | null> {
  for (const file of files) {
    try {
      await access(file, constants.X_OK);
      return file;
    } catch { /* try the next one */ }
  }
  return null;
}

/** Finds the installed Claude Code. A path set by the user is used alone, so a typing error is noticed. */
export function findClaude(override: string | null, env: NodeJS.ProcessEnv, platform: NodeJS.Platform): Promise<string | null> {
  const windows = platform === "win32";
  // npm's claude.cmd would need a shell and its quoting rules. The program it starts lies next to it.
  if (override !== null) return firstProgram([windows && override.toLowerCase().endsWith(".cmd") ? join(dirname(override), NPM_PROGRAM) : override]);
  const read = (name: string): string | undefined => Object.entries(env).find(([key]) => (windows ? key.toUpperCase() : key) === name)?.[1];
  const folders = (read("PATH") ?? "").split(windows ? ";" : ":").filter((folder) => folder !== "");
  const home = read(windows ? "USERPROFILE" : "HOME");
  if (home) folders.push(join(home, ".local", "bin"));
  const appData = windows ? read("APPDATA") : undefined;
  if (appData) folders.push(join(appData, "npm"));
  return firstProgram(folders.flatMap((folder) => (windows ? [join(folder, "claude.exe"), join(folder, NPM_PROGRAM)] : [join(folder, "claude")])));
}
