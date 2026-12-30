import { beforeEach, expect, test, vi } from "vitest";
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
  pressed = new Map();
  ran = [];
  accepts = true;
  changes = 0;
  cleanUp = vi.fn<() => Promise<void>>(() => Promise.resolve());
  shortcuts = new Shortcuts({
    register: (key, listener) => { if (accepts) pressed.set(key, listener); return accepts; },
    unregister: (key) => { pressed.delete(key); },
    pressed: (action) => { ran.push(action); }, onChange: () => { changes += 1; }, cleanUp });
});

test("every press counts, so the window can show that it arrived", () => {
  shortcuts.set("capture", "Control+2");
  expect(shortcuts.states).toEqual({ capture: { state: "set", presses: 0 }, previous: { state: "unset", presses: 0 }, next: { state: "unset", presses: 0 }, view: { state: "unset", presses: 0 } });
  const before = changes;
  press("Control+2");
  press("Control+2");
  expect(shortcuts.states.capture.presses).toBe(2);
  expect(changes).toBe(before + 2);
  expect(ran).toEqual(["capture", "capture"]);
});
test("a key the system refuses is marked", () => {
  accepts = false;
  shortcuts.set("view", "Control+7");
  expect(shortcuts.states.view.state).toBe("refused");
});
test("changing and clearing free the old key first, then clean up", () => {
  shortcuts.load({ ...none, capture: "Control+8" });
  shortcuts.set("capture", "Control+7");
  expect([...pressed.keys()]).toEqual(["Control+7"]);
  expect(cleanUp).toHaveBeenCalledTimes(1);
  shortcuts.set("capture", null);
  expect(pressed.size).toBe(0);
  expect(shortcuts.states.capture.state).toBe("unset");
  expect(cleanUp).toHaveBeenCalledTimes(2);
});
test("setting the same key again changes nothing, so the system does not ask again", () => {
  shortcuts.set("capture", "Control+8");
  const register = vi.spyOn(pressed, "set");
  shortcuts.set("capture", "Control+8");
  expect(register).not.toHaveBeenCalled();
  expect(cleanUp).not.toHaveBeenCalled();
  expect(shortcuts.states.capture.state).toBe("set");
});
