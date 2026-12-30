const LINUX = {
  konsole: ["-e"],
  "xdg-terminal-exec": [],
  "gnome-terminal": ["--"],
  kitty: [],
  alacritty: ["-e"],
  xterm: ["-e"],
} as const satisfies Record<string, readonly string[]>;

/** Terminal programs the app knows how to start, best first. */
export const TERMINALS = ["konsole", "xdg-terminal-exec", "gnome-terminal", "kitty", "alacritty", "xterm"] as const satisfies readonly (keyof typeof LINUX)[];

interface Login {
  platform: NodeJS.Platform;
  claudePath: string;
  configDir: string | null;
}
export interface TerminalCommand {
  file: string;
  args: string[];
  env: Record<string, string>;
}

/**
 * Opens a terminal window that logs in to Claude Code. On Windows the last argument already holds its own quotes, so it has
 * to be started with `windowsVerbatimArguments`.
 */
export function terminalCommand(options: Login & { available: readonly string[] }): TerminalCommand | null {
  const { platform, available, claudePath, configDir } = options;
  if (platform === "win32") {
    return {
      file: "cmd.exe",
      // "start" gives Claude Code its own window. It closes after the login, but stays open after an error so that can be read.
      args: ["/d", "/s", "/c", `"start "Claude Code" cmd.exe /c ""${claudePath}" auth login || pause""`],
      env: configDir === null ? {} : { CLAUDE_CONFIG_DIR: configDir },
    };
  }
  const file = TERMINALS.find((name) => available.includes(name));
  if (!file) return null;
  // Some terminals are one shared program that ignores the environment they are started with, so "env" sets it inside.
  const folder = configDir === null ? ["-u", "CLAUDE_CONFIG_DIR"] : [`CLAUDE_CONFIG_DIR=${configDir}`];
  return { file, args: [...LINUX[file], "env", ...folder, claudePath, "auth", "login"], env: {} };
}

/** The same login as text to copy: for a Linux shell, or for PowerShell. */
export function loginText({ platform, claudePath, configDir }: Login): string {
  if (platform === "win32") {
    const quote = (text: string): string => `'${text.replaceAll("'", "''")}'`;
    return `${configDir === null ? "" : `$env:CLAUDE_CONFIG_DIR=${quote(configDir)}; `}& ${quote(claudePath)} auth login`;
  }
  const quote = (text: string): string => `'${text.replaceAll("'", "'\\''")}'`;
  return `env ${configDir === null ? "-u CLAUDE_CONFIG_DIR" : `CLAUDE_CONFIG_DIR=${quote(configDir)}`} ${quote(claudePath)} auth login`;
}
