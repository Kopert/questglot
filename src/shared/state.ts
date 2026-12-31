import type { QueueStatus } from "../core/queue.ts";
import type { AccountStatus, Action, Capture, Profile, Usage, WindowFrame } from "./types.ts";

export type Problem = "no-window" | "window-closed" | "no-profile" | "no-account" | "no-endpoint" | "no-picture" | "save-failed";
export type ActionReply = { ok: true } | { ok: false; reason: Problem };

/** Where Claude Code keeps the login. `own` is the app's separate folder, `default` the computer's own account. */
export type FolderChoice = { mode: "own" } | { mode: "default" } | { mode: "folder"; path: string };

export type TranslatorChoice = "claude" | "endpoint";
/** `plain` when the system offers no key store, `lost` when the saved key cannot be read any more. */
export type KeyState = "none" | "encrypted" | "plain" | "lost";

export interface System {
  platform: NodeJS.Platform;
  wayland: boolean;
  kde: boolean;
}

/** `refused` when the system says that another program has it, `denied` when it gives this app no shortcuts at all. */
export type ShortcutState = "unset" | "set" | "refused" | "denied";

/** Everything the window shows. `capture` is the one on screen, `index` its place among `count`. */
export interface AppState {
  profile: Profile | null;
  profiles: { id: string; name: string }[];
  capture: Capture | null;
  index: number;
  count: number;
  waiting: number;
  damaged: number;
  overlay: boolean;
  queue: QueueStatus;
  translator: TranslatorChoice;
  /** `isOpen` when others on the way could read what is sent. */
  endpoint: { address: string | null; host: string | null; model: string | null; key: KeyState; isOpen: boolean };
  folder: { mode: FolderChoice["mode"] | "unset"; path: string | null };
  account: AccountStatus | null;
  accountChanged: boolean;
  usage: Usage | null;
  streaming: boolean;
  /** How often in a row the picture was the same as the last capture. Zero after anything else. */
  repeats: number;
  /** The measured frame of the game window, or null when it is not known. */
  frame: WindowFrame | null;
  onTop: boolean;
  onTopPossible: boolean;
  /** The last try to change it did not work. `onTop` says how the window is. */
  onTopFailed: boolean;
  /** Something that was changed is not on the disk. */
  unsaved: boolean;
  /** What could not be deleted from the disk, until the user has read it. */
  notDeleted: "capture" | "game" | null;
  /** How much of the settings was damaged at the start, until the user has read it. */
  settingsReset: "some" | "all" | null;
  shortcuts: Record<Action, { accelerator: string | null; state: ShortcutState; presses: number }>;
  model: string;
  claudePath: string | null;
  system: System;
  /** `error` says why the URLs are on but do not work. */
  urls: { enabled: boolean; port: number; secret: string; error: string | null };
  problem: Problem | null;
}
