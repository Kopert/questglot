import type { Action, PerAction } from "../shared/actions.ts";
import { bridge } from "./bridge.ts";

export const ACTION_NAMES: PerAction<string> = { capture: "Capture", previous: "Previous", next: "Next", view: "View", redo: "Redo" };
export const run = (action: Action): void => { void bridge.command({ type: "run", action }); };
