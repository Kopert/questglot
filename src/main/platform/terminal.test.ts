import { describe, expect, test } from "vitest";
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
test("on Windows a new console opens with the folder in its environment", () => {
  const claude = "C:\\Users\\José Silva\\claude.exe";
  expect(terminalCommand({ platform: "win32", available: [], claudePath: claude, configDir: "D:\\a b" })).toEqual({
    file: "cmd.exe", args: ["/d", "/s", "/c", `"start "Claude Code" cmd.exe /k ""${claude}" auth login""`], env: { CLAUDE_CONFIG_DIR: "D:\\a b" } });
});
test("the command to copy survives quotes and spaces", () => {
  expect(loginText({ platform: "linux", claudePath, configDir: "/home/it's me" })).toBe("env CLAUDE_CONFIG_DIR='/home/it'\\''s me' '/usr/bin/claude' auth login");
  expect(loginText({ platform: "linux", claudePath, configDir: null })).toBe("env -u CLAUDE_CONFIG_DIR '/usr/bin/claude' auth login");
  expect(loginText({ platform: "win32", claudePath: "C:\\c.exe", configDir: "D:\\it's" })).toBe("$env:CLAUDE_CONFIG_DIR='D:\\it''s'; & 'C:\\c.exe' auth login");
});
