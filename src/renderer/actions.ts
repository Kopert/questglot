import type { Action } from "../shared/types.ts";

export const ACTIONS: readonly Action[] = ["capture", "previous", "next", "view"];
export const ACTION_NAMES: Record<Action, string> = { capture: "Capture", previous: "Previous", next: "Next", view: "View" };
