// Claude Code on Windows may need this one to find Git Bash. It says nothing about accounts.
const HARMLESS = "CLAUDE_CODE_GIT_BASH_PATH";

/** An AppImage puts its own folders first in some variables. Other programs should not load libraries from there. */
function withoutAppImage(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const { APPDIR: mount, APPIMAGE: _file, ...rest } = env;
  if (!mount) return env;
  const isInside = (path: string): boolean => path === mount || path.startsWith(`${mount}/`);
  return Object.fromEntries(Object.entries(rest).flatMap(([name, value]) => {
    if (!value?.split(":").some(isInside)) return [[name, value]];
    const others = value.split(":").filter((path) => path !== "" && !isInside(path)).join(":");
    return others === "" ? [] : [[name, others]];
  }));
}

/**
 * The environment for Claude Code. Every other Claude or Anthropic variable is removed, because many of them can switch the
 * account or provider. Windows ignores case in variable names, so this does too.
 */
export function claudeEnvironment(base: NodeJS.ProcessEnv, configDir: string | null): NodeJS.ProcessEnv {
  const kept = Object.entries(withoutAppImage(base)).filter(([name]) => {
    const upper = name.toUpperCase();
    return upper === HARMLESS || !(upper.startsWith("ANTHROPIC") || upper.startsWith("CLAUDE"));
  });
  return { ...Object.fromEntries(kept), ...(configDir === null ? {} : { CLAUDE_CONFIG_DIR: configDir }) };
}

export function claudeArguments(model: string, systemPrompt: string): string[] {
  return ["-p", "--model", model, "--effort", "low", "--tools", "", "--strict-mcp-config", "--setting-sources", "",
    "--no-session-persistence", "--system-prompt", systemPrompt,
    "--input-format", "stream-json", "--output-format", "stream-json", "--verbose"];
}
