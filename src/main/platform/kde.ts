import { execFile } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { APP_ID, APP_NAME, DESKTOP_ENTRY } from "../../shared/identity.ts";

const execute = promisify(execFile);
const TIMEOUT_MS = 5000;

export function desktopEntry(executable: string): string {
  const quoted = executable.replace(/["`$\\]/g, "\\$&").replaceAll("%", "%%");
  const value = `"${quoted}"`.replaceAll("\\", "\\\\").replaceAll("\n", "\\n").replaceAll("\r", "\\r");
  return `[Desktop Entry]\nType=Application\nName=${APP_NAME}\nExec=${value}\nIcon=${APP_ID}\nTerminal=false\nCategories=Utility;\n`;
}

/** KDE only accepts shortcuts from apps with a desktop entry, and takes the window's icon from it. It has to exist before Electron first talks to the system. */
export function writeDesktopEntry(executable: string, icon: Uint8Array, env: NodeJS.ProcessEnv): void {
  const shared = env["XDG_DATA_HOME"] || join(env["HOME"] ?? homedir(), ".local", "share");
  const folder = join(shared, "applications");
  const icons = join(shared, "icons", "hicolor", "512x512", "apps");
  const file = join(folder, DESKTOP_ENTRY);
  const wanted = desktopEntry(executable);
  let present = "";
  try { present = readFileSync(file, "utf8"); } catch { /* not there yet */ }
  if (present === wanted) return;
  mkdirSync(icons, { recursive: true });
  writeFileSync(join(icons, `${APP_ID}.png`), icon);
  mkdirSync(folder, { recursive: true });
  writeFileSync(file, wanted);
}

/** A script for KDE's window manager that changes only this app's window. */
export function keepAboveScript(pid: number, title: string, on: boolean): string {
  return `for (const w of workspace.windowList()) if (w.pid === ${String(pid)} && w.caption === ${JSON.stringify(title)}) w.keepAbove = ${String(on)};`;
}

async function call(destination: string, path: string, method: string, ...args: string[]): Promise<string> {
  const { stdout } = await execute("gdbus", ["call", "--session", "--dest", destination, "--object-path", path, "--method", method, ...args], { timeout: TIMEOUT_MS });
  return stdout;
}

/** Throws when KDE's window manager did not run the script. */
export async function keepAbove(pid: number, title: string, on: boolean): Promise<void> {
  const folder = await mkdtemp(join(tmpdir(), "questglot-"));
  const name = `${APP_ID}.keep-above`;
  const scripting = (method: string, ...args: string[]): Promise<string> => call("org.kde.KWin", "/Scripting", `org.kde.kwin.Scripting.${method}`, ...args);
  try {
    const file = join(folder, "keep-above.js");
    await writeFile(file, keepAboveScript(pid, title, on));
    await scripting("unloadScript", name);
    const id = /\((\d+),\)/.exec(await scripting("loadScript", file, name))?.[1];
    if (id === undefined) throw new Error("KDE did not load the script");
    await call("org.kde.KWin", `/Scripting/Script${id}`, "org.kde.kwin.Script.run");
    await scripting("unloadScript", name);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

/** Removes shortcuts that KDE remembers for this app but that are not in use now. */
export async function removeLeftoverShortcuts(): Promise<void> {
  await call("org.kde.kglobalaccel", `/component/${APP_ID.replace(/\W/g, "_")}`, "org.kde.kglobalaccel.Component.cleanUp");
}
