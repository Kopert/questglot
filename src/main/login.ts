import { spawn } from "node:child_process";
import { constants } from "node:fs";
import { access, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { claudeEnvironment } from "../claude/environment.ts";
import { loginText, TERMINALS, terminalCommand } from "./platform/terminal.ts";

async function installedTerminals(path: string): Promise<string[]> {
  const found: string[] = [];
  for (const name of TERMINALS) {
    for (const folder of path.split(":").filter((f) => f !== "")) {
      if (await access(join(folder, name), constants.X_OK).then(() => true, () => false)) {
        found.push(name);
        break;
      }
    }
  }
  return found;
}

/** Opens a terminal to log in to the folder. `text` is the same command, for when no terminal could be opened. */
export async function openLogin(options: { claudePath: string; configDir: string | null; workDir: string }): Promise<{ opened: boolean; text: string }> {
  const { claudePath, configDir, workDir } = options;
  const { platform, env } = process;
  if (configDir !== null) await mkdir(configDir, { recursive: true });
  const text = loginText({ platform, claudePath, configDir });
  const command = terminalCommand({ platform, claudePath, configDir, available: platform === "win32" ? [] : await installedTerminals(env["PATH"] ?? "") });
  if (!command) return { opened: false, text };
  const opened = await new Promise<boolean>((resolve) => {
    const child = spawn(command.file, command.args, {
      cwd: workDir, env: { ...claudeEnvironment(env, null), ...command.env }, detached: platform !== "win32", stdio: "ignore",
      windowsVerbatimArguments: true,
    });
    child.on("spawn", () => { child.unref(); resolve(true); });
    child.on("error", () => { resolve(false); });
  });
  return { opened, text };
}
