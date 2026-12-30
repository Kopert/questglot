import { execFileSync, spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { fakeClaude } from "../../../tests/support/fake-claude.ts";
import { loginText, TERMINALS, terminalCommand } from "./terminal.ts";

const claudePath = "/usr/bin/claude";
const configDir = "/home/José Silva/claude dir";
const linux = (available: readonly string[], dir: string | null = configDir) => terminalCommand({ platform: "linux", available, claudePath, configDir: dir });

describe("on Linux", () => {
  test("terminals are tried in a fixed order", () => {
    expect(TERMINALS).toEqual(["konsole", "xdg-terminal-exec", "gnome-terminal", "kitty", "alacritty", "xterm"]);
    TERMINALS.forEach((name, i) => { expect(linux(TERMINALS.slice(i).toReversed())?.file).toBe(name); });
    expect(linux([])).toBeNull();
  });
  const login = ["env", `CLAUDE_CONFIG_DIR=${configDir}`, claudePath, "auth", "login"];
  test.each([["konsole", ["-e"]], ["xdg-terminal-exec", []], ["gnome-terminal", ["--"]], ["kitty", []], ["alacritty", ["-e"]], ["xterm", ["-e"]]])(
    "%s gets the folder as one argument", (name, before) => {
      expect(linux([name])).toEqual({ file: name, args: [...before, ...login], env: {} });
    });
  test("the computer's own account gets no folder, even if the terminal has one set", () => {
    expect(linux(["xterm"], null)?.args).toEqual(["-e", "env", "-u", "CLAUDE_CONFIG_DIR", claudePath, "auth", "login"]);
  });
});
test.runIf(process.platform === "win32")("on Windows the window closes after the login", async () => {
  const folder = await mkdtemp(join(tmpdir(), "José Silva "));
  const command = terminalCommand({ platform: "win32", available: [], claudePath: fakeClaude, configDir: join(folder, "claude dir") });
  if (!command) throw new Error("No command");
  spawn(command.file, command.args, { env: { ...process.env, ...command.env, FAKE_CLAUDE: "ok", FAKE_CLAUDE_LOG: join(folder, "log") }, windowsVerbatimArguments: true, stdio: "ignore" });
  await expect.poll(() => readFile(join(folder, "log"), "utf8").catch(() => ""), { timeout: 15_000 }).toContain('"args":["auth","login"]');
  expect(await readFile(join(folder, "log"), "utf8")).toContain(JSON.stringify(join(folder, "claude dir")));
  const left = "@(Get-CimInstance Win32_Process -Filter \"Name='cmd.exe'\" | Where-Object { $_.CommandLine -like '*auth login*' }).Count";
  await expect.poll(() => execFileSync("powershell.exe", ["-NoProfile", "-Command", left], { encoding: "utf8" }).trim(), { timeout: 15_000 }).toBe("0");
  await rm(folder, { recursive: true });
}, 40_000);
test("on Windows a new console opens with the folder in its environment", () => {
  const claude = "C:\\Users\\José Silva\\claude.exe";
  expect(terminalCommand({ platform: "win32", available: [], claudePath: claude, configDir: "D:\\a b" })).toEqual({
    file: "cmd.exe", args: ["/d", "/s", "/c", `"start "Claude Code" cmd.exe /c ""${claude}" auth login || pause""`], env: { CLAUDE_CONFIG_DIR: "D:\\a b" } });
});
test("the command to copy survives quotes and spaces", () => {
  expect(loginText({ platform: "linux", claudePath, configDir: "/home/it's me" })).toBe("env CLAUDE_CONFIG_DIR='/home/it'\\''s me' '/usr/bin/claude' auth login");
  expect(loginText({ platform: "linux", claudePath, configDir: null })).toBe("env -u CLAUDE_CONFIG_DIR '/usr/bin/claude' auth login");
  expect(loginText({ platform: "win32", claudePath: "C:\\c.exe", configDir: "D:\\it's" })).toBe("$env:CLAUDE_CONFIG_DIR='D:\\it''s'; & 'C:\\c.exe' auth login");
});
