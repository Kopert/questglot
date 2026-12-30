import type { AppState, Problem } from "../shared/state.ts";
import type { Failure, Usage } from "../shared/types.ts";

export const PROBLEMS: Record<Problem, string> = {
  "no-window": "Choose the game window first.",
  "window-closed": "The game window was closed.",
  "no-profile": "Create a game profile first.",
  "no-account": "Choose a Claude account first.",
  "no-endpoint": "Set up the endpoint first.",
  "no-picture": "No picture came from the game window. Try choosing it again.",
  "save-failed": "The capture could not be saved. Is the disk full?",
};

export const MISSING = {
  account: "Choose a Claude account to begin.",
  game: "Name your game to begin.",
  window: "Choose the game window.",
};

export function failureText(failure: Failure | null): string {
  switch (failure?.kind) {
    case "malformed": return "Claude's answer could not be read.";
    case "timeout": return "Claude took too long to answer.";
    case "process": return `Claude Code reported a problem: ${failure.message}`;
    case "limit": return "The usage limit was reached.";
    case "unavailable": return failure.message;
    case "auth": return "Claude Code is not logged in.";
    case undefined: return "The translation failed.";
  }
}

const isToday = (time: number): boolean => new Date(time).toDateString() === new Date().toDateString();

export function clock(time: number): string {
  const hours = new Date(time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return isToday(time) ? hours : `${new Date(time).toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" })}, ${hours}`;
}

/** Why the queue is waiting, or null while it is not. */
export function pauseText({ queue, waiting }: AppState): string | null {
  if (queue.state !== "paused") return null;
  switch (queue.reason) {
    case "limit": return `Usage limit reached.${queue.resumesAt === null ? "" : ` Continues at ${clock(queue.resumesAt)}.`}`;
    case "auth": return "Translation is paused: there is no Claude login to use.";
    case "account": return "Translation is paused: a different Claude account is logged in.";
    case "restart": return `${String(waiting)} unfinished ${waiting === 1 ? "capture" : "captures"} from last time.`;
    case "user": return "Translation is paused.";
  }
}

export function usageText(usage: Usage | null): string {
  const percent = (part: Usage["week"] | undefined): string => (part ? `${String(Math.round(part.usedFraction * 100))}%` : "unknown");
  return usage ? `5h ${percent(usage.fiveHour)} · week ${percent(usage.week)}` : "Usage unknown";
}
