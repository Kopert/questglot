import type { QueueStatus } from "../core/queue.ts";
import type { AccountStatus, Capture, Profile, Usage } from "./types.ts";

export type Problem = "no-window" | "no-profile" | "no-account" | "no-picture" | "save-failed";
export type ActionReply = { ok: true } | { ok: false; reason: Problem };

/** Where Claude Code keeps the login. `own` is the app's separate folder, `default` the computer's own account. */
export type FolderChoice = { mode: "own" } | { mode: "default" } | { mode: "folder"; path: string };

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
  folder: { mode: FolderChoice["mode"] | "unset"; path: string | null };
  account: AccountStatus | null;
  accountChanged: boolean;
  usage: Usage | null;
  streaming: boolean;
  onTop: boolean;
  /** `error` says why the URLs are on but do not work. */
  urls: { enabled: boolean; port: number; secret: string; error: string | null };
  problem: Problem | null;
}
