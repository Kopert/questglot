import { expect, test } from "vitest";
import { claudeArguments, claudeEnvironment } from "./environment.ts";

test("nothing that could switch the account or provider gets through", () => {
  const base = { PATH: "/bin", HTTPS_PROXY: "p", ANTHROPIC_API_KEY: "x", ANTHROPIC_AUTH_TOKEN: "x", ANTHROPIC_BASE_URL: "x", CLAUDE_CODE_OAUTH_TOKEN: "x",
    CLAUDE_CODE_USE_BEDROCK: "1", CLAUDE_CODE_USE_VERTEX: "1", CLAUDE_CODE_USE_FOUNDRY: "1", CLAUDECODE: "1", CLAUDE_CONFIG_DIR: "/other", Anthropic_Api_Key: "x" };
  const before = { ...base };
  expect(claudeEnvironment(base, null)).toEqual({ PATH: "/bin", HTTPS_PROXY: "p" });
  expect(base).toEqual(before);
});
test("the chosen folder is passed exactly", () => {
  expect(claudeEnvironment({ CLAUDE_CONFIG_DIR: "/other" }, "/tmp/José Silva/claude")).toEqual({ CLAUDE_CONFIG_DIR: "/tmp/José Silva/claude" });
});
test("Claude Code on Windows can still find Git Bash", () => {
  expect(claudeEnvironment({ CLAUDE_CODE_GIT_BASH_PATH: "C:\\bash.exe" }, null)).toEqual({ CLAUDE_CODE_GIT_BASH_PATH: "C:\\bash.exe" });
});
test("Claude gets no tools, servers, settings or saved sessions", () => {
  expect(claudeArguments("sonnet", "Say \"hi\"\nplease")).toEqual(["-p", "--model", "sonnet", "--effort", "low", "--tools", "", "--strict-mcp-config",
    "--setting-sources", "", "--no-session-persistence", "--system-prompt", "Say \"hi\"\nplease",
    "--input-format", "stream-json", "--output-format", "stream-json", "--verbose"]);
});

test("folders inside the running AppImage are not passed on", () => {
  const base = {
    APPDIR: "/tmp/.mount_Quest", APPIMAGE: "/home/u/Questglot.AppImage", PATH: "/tmp/.mount_Quest:/tmp/.mount_Quest/usr/sbin:/usr/bin:/tmp/.mount_Quest2/bin",
    LD_LIBRARY_PATH: "/tmp/.mount_Quest/usr/lib:", XDG_DATA_DIRS: "/tmp/.mount_Quest/usr/share/:/usr/share", HOME: "/home/u",
  };
  expect(claudeEnvironment(base, null)).toEqual({ PATH: "/usr/bin:/tmp/.mount_Quest2/bin", XDG_DATA_DIRS: "/usr/share", HOME: "/home/u" });
});
