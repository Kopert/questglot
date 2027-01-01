import { beforeEach, expect, test, vi } from "vitest";
import { z } from "zod";
import type { Action } from "../../shared/types.ts";
import type { BusConnection, Signal, Target } from "./dbus.ts";
import { toKde } from "./kde-keys.ts";
import { KdeShortcuts } from "./kde-shortcuts.ts";

const NONE = { capture: null, previous: null, next: null, view: null, redo: null };
const APP = "io.github.kopert.questglot";
const SESSION = "/session/1";
const names = z.array(z.string());
const codes = z.array(z.array(z.array(z.number())));
const bindings = z.array(z.tuple([z.string(), z.array(z.tuple([z.string(), z.object({ type: z.string(), value: z.string() })]))]));

/** Behaves like KDE did in an isolated Plasma 6.8 session. */
class FakeKde implements BusConnection {
  readonly name = ":1.5";
  readonly entries = new Map<string, number>();
  readonly calls: string[] = [];
  /** What the user does in KDE's window. */
  answer: "accept" | "cancel" = "accept";
  windows = 0;
  triggers: Record<string, string> = {};
  taken = new Set<number>();
  #signal: (signal: Signal) => void = () => undefined;
  #close: () => void = () => undefined;

  onSignal(listener: (signal: Signal) => void): void { this.#signal = listener; }
  onClose(listener: () => void): void { this.#close = listener; }
  close(): void { this.#close(); }
  emit(member: string, values: unknown[], path = "/org/freedesktop/portal/desktop"): void {
    this.#signal({ path, interface: member === "Response" ? "org.freedesktop.portal.Request" : member === "NameOwnerChanged" ? "org.freedesktop.DBus" : "org.freedesktop.portal.GlobalShortcuts", member, values });
  }
  press(id: string): void { this.emit("Activated", [SESSION, id, 1, []]); }
  listed(): unknown[] { return [...this.entries].map(([id, key]) => [id, [["trigger_description", { type: "s", value: key === 0 ? "" : `Key ${String(key)}` }]]]); }
  changeOutside(id: string, key: number): void { this.entries.set(id, key); this.emit("ShortcutsChanged", [SESSION, this.listed()]); }

  async call(target: Target, _signature = "", values: readonly unknown[] = []): Promise<unknown[]> {
    this.calls.push(target.member);
    const respond = (code: number, result: unknown[]): unknown[] => {
      const options = values.at(-1);
      const token: unknown = Array.isArray(options) ? options.find((option: unknown) => Array.isArray(option) && option[0] === "handle_token")?.[1].value : "";
      setTimeout(() => { this.emit("Response", [code, result], `/org/freedesktop/portal/desktop/request/1_5/${String(token)}`); }, 0);
      return ["/request"];
    };
    switch (target.member) {
      case "allActionsForComponent": return [[...this.entries.keys()].map((id) => [APP, id, "Questglot", id])];
      case "unregister": this.entries.delete(String(values[1])); return [true];
      case "CreateSession": return respond(0, [["session_handle", { type: "s", value: SESSION }]]);
      case "BindShortcuts": {
        const wanted = bindings.parse(values[1]);
        if (wanted.some(([id]) => !this.entries.has(id))) {
          this.windows += 1;
          if (this.answer === "cancel") return respond(1, []);
          for (const [id, options] of wanted) {
            const trigger = options.find(([name]) => name === "preferred_trigger")?.[1].value;
            if (trigger !== undefined) this.triggers[id] = trigger;
            if (!this.entries.has(id)) this.entries.set(id, trigger === undefined ? 0 : (toKde(`Control+${trigger.replace("CTRL+", "")}`) ?? 0));
          }
        }
        return respond(0, [["shortcuts", { type: "a(sa{sv})", value: this.listed() }]]);
      }
      case "shortcutKeys": { const key = this.entries.get(names.parse(values[0])[1] ?? ""); return [key ? [[[key, 0, 0, 0]]] : []]; }
      case "setForeignShortcutKeys": {
        const [key = 0] = (codes.parse(values[1])[0]?.[0] ?? []);
        this.changeOutside(names.parse(values[0])[1] ?? "", key); // KDE does not check here whether the key is free.
        return [];
      }
      case "globalShortcutsByKey": {
        const [[key = 0] = []] = z.array(z.array(z.number())).parse(values[0]);
        const holders = [...[...this.entries].filter(([, used]) => used === key).map(([id]) => [id, APP]), ...(this.taken.has(key) ? [["Walk Through Windows", "kwin"]] : [])];
        return [holders.map(([id, component]) => [id, id, component, component, "default", "Default Context", [key], [key]])];
      }
      default: return [];
    }
  }
}
let kde: FakeKde;
let pressed: Action[];
let found: Record<Action, string | null>[];
let asked: boolean;
let shortcuts: KdeShortcuts;
const start = async (keys: Record<Action, string | null>): Promise<void> => {
  shortcuts = new KdeShortcuts({
    connect: () => Promise.resolve(kde), pressed: (action) => { pressed.push(action); }, onChange: () => undefined,
    onKeys: (keysNow) => { found.push(keysNow); }, wasAsked: () => asked, onAsked: () => { asked = true; }, retryMs: 5,
    behindDialog: async (show) => { kde.calls.push("dialog begins"); const answer = await show(); kde.calls.push("dialog ends"); return answer; },
  });
  shortcuts.load(keys);
  await shortcuts.settled();
};
beforeEach(() => { kde = new FakeKde(); pressed = []; found = []; asked = false; });

test("the app makes way for KDE's question", async () => {
  await start({ capture: "Control+7", previous: null, next: null, view: null, redo: null });
  const { calls } = kde;
  expect(calls.slice(calls.indexOf("dialog begins"), calls.indexOf("dialog ends") + 1)).toEqual(["dialog begins", "BindShortcuts", "dialog ends"]);
});
test("the first start registers all five by name, with the keys used before, and asks once", async () => {
  await start({ ...NONE, capture: "Control+7" });
  expect(kde.windows).toBe(1);
  expect([...kde.entries.keys()].toSorted()).toEqual(["capture", "next", "previous", "redo", "view"]);
  expect(kde.triggers).toEqual({ capture: "CTRL+7" });
  expect(shortcuts.states.capture).toEqual({ accelerator: "Control+7", state: "set", presses: 0 });
  expect(shortcuts.states.next).toEqual({ accelerator: null, state: "unset", presses: 0 });
  kde.press("capture");
  kde.press("capture");
  expect(pressed).toEqual(["capture", "capture"]);
  expect(shortcuts.states.capture.presses).toBe(2);
});
test("later starts bind again, which KDE needs, without asking", async () => {
  for (const id of ["capture", "previous", "next", "view", "redo"]) kde.entries.set(id, 0);
  kde.entries.set("next", 0x04000038);
  await start(NONE);
  expect(kde.calls).toContain("BindShortcuts");
  expect(kde.windows).toBe(0);
  expect(found.at(-1)).toEqual({ ...NONE, next: "Control+8" });
});
test("an update that brings a new shortcut asks once, and keeps the keys of the others", async () => {
  for (const id of ["capture", "previous", "next", "view"]) kde.entries.set(id, 0);
  kde.entries.set("next", 0x04000038);
  asked = true;
  await start(NONE);
  expect(kde.windows).toBe(1);
  expect(found.at(-1)).toEqual({ ...NONE, next: "Control+8" });
  await start(NONE);
  expect(kde.windows).toBe(1);
});
test("entries of older versions are removed, and only those", async () => {
  kde.entries.set("ABC-Ctrl+7", 0x04000037);
  kde.entries.set("view", 0x04000039);
  await start({ ...NONE, capture: "Control+7" });
  expect([...kde.entries.keys()].toSorted()).toEqual(["capture", "next", "previous", "redo", "view"]);
  expect(kde.entries.get("view")).toBe(0x04000039);
});
test("keys are changed and cleared without asking again", async () => {
  await start({ ...NONE, capture: "Control+7" });
  shortcuts.set("capture", "Control+9");
  shortcuts.set("next", "Control+`");
  await shortcuts.settled();
  expect(shortcuts.states.capture.accelerator).toBe("Control+9");
  expect(kde.entries.get("next")).toBe(0x04000060);
  shortcuts.set("capture", null);
  await shortcuts.settled();
  expect(shortcuts.states.capture).toMatchObject({ accelerator: null, state: "unset" });
  expect(kde.windows).toBe(1);
});
test("a key of another program is refused and left alone, and the old one is given up", async () => {
  await start({ ...NONE, capture: "Control+7" });
  kde.taken.add(0x04000039);
  shortcuts.set("capture", "Control+9");
  await shortcuts.settled();
  expect(shortcuts.states.capture).toMatchObject({ accelerator: "Control+9", state: "refused" });
  expect(kde.entries.get("capture")).toBe(0);
  shortcuts.set("capture", "Control+7");
  await shortcuts.settled();
  expect(shortcuts.states.capture).toMatchObject({ accelerator: "Control+7", state: "set" });
});
test("a key changed in KDE's settings is taken over, also one without a name here", async () => {
  await start({ ...NONE, capture: "Control+7" });
  kde.changeOutside("capture", 0x0400003b);
  await shortcuts.settled();
  expect(shortcuts.states.capture.accelerator).toBe("Control+;");
  expect(found.at(-1)?.capture).toBe("Control+;");
  kde.changeOutside("capture", 0x01000072);
  await shortcuts.settled();
  expect(shortcuts.states.capture).toMatchObject({ accelerator: "Key 16777330", state: "set" });
  expect(found.at(-1)?.capture).toBeNull();
});
test("who cancels KDE's window is not asked at every start, but again when setting a key", async () => {
  kde.answer = "cancel";
  await start(NONE);
  expect(kde.windows).toBe(1);
  await start(NONE);
  expect(kde.windows).toBe(1);
  shortcuts.set("capture", "Control+7");
  await shortcuts.settled();
  expect(shortcuts.states.capture).toMatchObject({ accelerator: "Control+7", state: "denied" });
  kde.answer = "accept";
  shortcuts.set("capture", "Control+7");
  await shortcuts.settled();
  expect(shortcuts.states.capture).toMatchObject({ accelerator: "Control+7", state: "set" });
});
test("when KDE's service restarts, the shortcuts are bound again", async () => {
  await start({ ...NONE, capture: "Control+7" });
  const before = kde.calls.filter((name) => name === "BindShortcuts").length;
  kde.emit("NameOwnerChanged", ["org.freedesktop.portal.Desktop", ":1.2", ""], "/org/freedesktop/DBus");
  await expect.poll(() => kde.calls.filter((name) => name === "BindShortcuts").length).toBe(before + 1);
  await shortcuts.settled();
  expect(shortcuts.states.capture.state).toBe("set");
});
test("without a connection the keys are shown as not allowed", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  shortcuts = new KdeShortcuts({ connect: () => Promise.reject(new Error("no bus")), pressed: () => undefined, onChange: () => undefined, onKeys: () => undefined, wasAsked: () => true, onAsked: () => undefined, behindDialog: (show) => show() });
  shortcuts.load({ ...NONE, view: "Control+7" });
  await shortcuts.settled();
  expect(shortcuts.states.view.state).toBe("denied");
  expect(shortcuts.states.next.state).toBe("unset");
});
