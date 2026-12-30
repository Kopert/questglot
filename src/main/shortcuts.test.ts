import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Action } from "../shared/types.ts";
import { Shortcuts } from "./shortcuts.ts";

let pressed: Map<string, () => void>;
let ran: Action[];
let accepts: boolean;
let changes: number;
let cleanUp: ReturnType<typeof vi.fn<() => Promise<void>>>;
let shortcuts: Shortcuts;
const none = { capture: null, previous: null, next: null, view: null };
const press = (key: string): void => { pressed.get(key)?.(); };

beforeEach(() => {
  vi.useFakeTimers();
  pressed = new Map();
  ran = [];
  accepts = true;
  changes = 0;
  cleanUp = vi.fn<() => Promise<void>>(() => Promise.resolve());
  shortcuts = new Shortcuts({
    register: (key, listener) => { if (accepts) pressed.set(key, listener); return accepts; },
    unregister: (key) => { pressed.delete(key); },
    run: (action) => { ran.push(action); }, onChange: () => { changes += 1; }, cleanUp });
});
afterEach(() => { vi.useRealTimers(); });

test("a new shortcut works only after it was pressed, and that first press does nothing else", () => {
  shortcuts.set("capture", "Control+Alt+8");
  expect(shortcuts.states).toEqual({ capture: "waiting", previous: "unset", next: "unset", view: "unset" });
  press("Control+Alt+8");
  expect(shortcuts.states.capture).toBe("working");
  expect(ran).toEqual([]);
  press("Control+Alt+8");
  expect(ran).toEqual(["capture"]);
  vi.advanceTimersByTime(20_000);
  expect(shortcuts.states.capture).toBe("working");
});
test("a shortcut that is not pressed within 15 seconds has failed, until a press proves otherwise", () => {
  shortcuts.set("next", "Control+Alt+0");
  vi.advanceTimersByTime(14_900);
  expect(shortcuts.states.next).toBe("waiting");
  const before = changes;
  vi.advanceTimersByTime(200);
  expect(shortcuts.states.next).toBe("failed");
  expect(changes).toBeGreaterThan(before);
  press("Control+Alt+0");
  expect(shortcuts.states.next).toBe("working");
  expect(ran).toEqual(["next"]);
});
test("a key the system refuses has failed at once", () => {
  accepts = false;
  shortcuts.set("view", "Control+Alt+7");
  expect(shortcuts.states.view).toBe("failed");
});
test("saved shortcuts act at once, but count as working only after a press", () => {
  shortcuts.load({ ...none, capture: "Control+Alt+8" });
  expect(shortcuts.states.capture).toBe("waiting");
  vi.advanceTimersByTime(60_000);
  expect(shortcuts.states.capture).toBe("waiting");
  press("Control+Alt+8");
  expect(ran).toEqual(["capture"]);
  expect(shortcuts.states.capture).toBe("working");
});
test("changing and clearing free the old key first, then clean up", () => {
  shortcuts.load({ ...none, capture: "Control+Alt+8" });
  shortcuts.set("capture", "Control+Alt+7");
  expect([...pressed.keys()]).toEqual(["Control+Alt+7"]);
  expect(cleanUp).toHaveBeenCalledTimes(1);
  shortcuts.set("capture", null);
  expect(pressed.size).toBe(0);
  expect(shortcuts.states.capture).toBe("unset");
  expect(cleanUp).toHaveBeenCalledTimes(2);
  vi.advanceTimersByTime(20_000);
  expect(shortcuts.states.capture).toBe("unset");
});
