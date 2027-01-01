import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi, type MockInstance } from "vitest";
import { FakeTranslator } from "../../tests/support/fake-translator.ts";
import { result } from "../../tests/support/samples.ts";
import { Store } from "../core/store.ts";
import { readTestPicture } from "../core/test-picture.ts";
import { ACTIONS } from "../shared/actions.ts";
import type { KeyState } from "../shared/state.ts";
import type { ModelList } from "../shared/tested-models.ts";
import type { AccountStatus, Crop, WindowFrame } from "../shared/types.ts";
import { Controller, type ControllerOptions, type Frame } from "./controller.ts";
import { KeyFile } from "./key-file.ts";

const ready = (email: string | null = "a@example.com"): AccountStatus => ({ state: "ready", email, plan: "pro" });
let root: string;
let store: Store;
let account: AccountStatus;
let endpoints: { options: { address: string; key: string | null; model: string }; translator: FakeTranslator; stop: MockInstance<() => Promise<void>> }[];
let savedKey: string | null;
let translators: { configDir: string | null; model: string; translator: FakeTranslator; stop: MockInstance<() => Promise<void>> }[];
let frames: number;
let controller: Controller;
const urls = { start: vi.fn((_port: number, _secret: string) => Promise.resolve()), stop: vi.fn(() => Promise.resolve()) };
const system = { platform: "linux" as const, wayland: true, kde: true };
const unset = { state: "unset", presses: 0 } as const;
const shortcuts = { states: { capture: unset, previous: unset, next: unset, view: unset, redo: unset }, load: vi.fn(), set: vi.fn() };
const setOnTop = vi.fn((_on: boolean): Promise<"applied" | "unsupported" | "failed"> => Promise.resolve("applied"));
const grab = vi.fn(async (_crop: Crop): Promise<Frame | null> => { frames += 1; return { png: new Uint8Array([frames]), width: 640, height: 480 }; });

const pause = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms); });
const measureFrame = vi.fn((): Promise<WindowFrame | null> => Promise.resolve(null));
const readAccount = vi.fn((_path: string, _folder: string | null) => Promise.resolve(account));

const findClaude = vi.fn(() => Promise.resolve("/bin/claude"));
const listModels = vi.fn((_connection: { address: string; key: string | null }): Promise<ModelList> => Promise.resolve({ ok: false, message: "No list" }));
const keyFile = {
  state: "none" as KeyState,
  load: vi.fn((_origin: string | null) => Promise.resolve(savedKey)),
  save: vi.fn((key: string | null, _origin: string | null) => { savedKey = key; keyFile.state = key === null ? "none" : "encrypted"; return Promise.resolve(); }),
};

function make(over: Partial<ControllerOptions> = {}): Controller {
  return new Controller({
    store, dataFolder: root, grab, measureFrame, urls, shortcuts, setOnTop, system, onTopPossible: true, resize: (png) => Promise.resolve(png), now: () => 1_800_000_000_000,
    findClaude, readAccount, keyFile, listModels, testPicture: () => readTestPicture("tools/model-test/pictures", "small"),
    openLogin: () => Promise.resolve({ opened: true, text: "claude" }),
    makeEndpoint: (options) => {
      const translator = new FakeTranslator();
      endpoints.push({ options, translator, stop: vi.spyOn(translator, "stop") });
      return translator;
    },
    makeClaude: ({ configDir, model }) => {
      const translator = new FakeTranslator();
      const stop = vi.spyOn(translator, "stop");
      translators.push({ configDir, model, translator, stop });
      return translator;
    },
    ...over,
  });
}
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "controller "));
  store = new Store(root);
  account = ready();
  translators = [];
  endpoints = [];
  savedKey = null;
  keyFile.state = "none";
  keyFile.load.mockClear();
  keyFile.save.mockClear();
  findClaude.mockClear();
  listModels.mockClear();
  frames = 0;
  grab.mockClear();
  shortcuts.load.mockClear();
  shortcuts.set.mockClear();
  setOnTop.mockClear();
  readAccount.mockClear();
  measureFrame.mockClear();
  urls.start.mockClear();
  urls.stop.mockClear();
  controller = make();
  await controller.start();
});
afterEach(async () => { await controller.stop(); await rm(root, { recursive: true, force: true }); });

async function prepare(): Promise<void> {
  await controller.chooseFolder({ mode: "own" });
  await controller.createProfile("Game");
  controller.setStreaming(true);
  await pause(0); // The window is measured first.
}
const done = () => expect.poll(() => controller.state.capture?.state);

describe("capture", () => {
  test("needs an account, a profile and a window, and stores nothing without them", async () => {
    expect(await controller.run("capture")).toEqual({ ok: false, reason: "no-account" });
    await controller.chooseFolder({ mode: "own" });
    expect(await controller.run("capture")).toEqual({ ok: false, reason: "no-profile" });
    await controller.createProfile("Game");
    expect(await controller.run("capture")).toEqual({ ok: false, reason: "no-window" });
    expect(controller.state).toMatchObject({ count: 0, problem: "no-window" });
    expect(grab).not.toHaveBeenCalled();
    controller.setStreaming(true);
    expect(await controller.run("capture")).toEqual({ ok: true });
    expect(controller.state.problem).toBeNull();
    await done().toBe("done");
  });
  test("uses the crop of the profile", async () => {
    await prepare();
    const crop = { top: 51, right: 1, bottom: 1, left: 1 };
    await controller.changeProfile((p) => ({ ...p, crop }));
    await controller.run("capture");
    expect(grab).toHaveBeenCalledWith(crop, null);
  });
  test("cuts off the measured frame, also when the size changed just now", async () => {
    await prepare();
    const frame = { size: { width: 1442, height: 1132 }, crop: { top: 51, right: 1, bottom: 1, left: 1 } };
    measureFrame.mockImplementationOnce(async () => { await pause(30); return frame; });
    controller.pictureResized();
    await controller.run("capture");
    expect(grab).toHaveBeenLastCalledWith(expect.anything(), frame);
    expect(controller.state.frame).toEqual(frame);
    await controller.changeProfile((p) => ({ ...p, autoCrop: false }));
    await controller.run("capture");
    expect(grab).toHaveBeenLastCalledWith(expect.anything(), null);
    controller.setStreaming(false);
    expect(controller.state.frame).toBeNull();
  });
  test("says so when no picture came or it could not be saved", async () => {
    await prepare();
    grab.mockResolvedValueOnce(null);
    expect(await controller.run("capture")).toEqual({ ok: false, reason: "no-picture" });
    vi.spyOn(store, "addCapture").mockRejectedValueOnce(new Error("disk full"));
    expect(await controller.run("capture")).toEqual({ ok: false, reason: "save-failed" });
    expect(controller.state.count).toBe(0);
  });
  test("keeps the order of the key presses, even if a later picture is ready first", async () => {
    await prepare();
    controller.pause();
    let release = (): void => undefined;
    grab.mockImplementationOnce(async () => { await new Promise<void>((resolve) => { release = resolve; }); return { png: new Uint8Array([100]), width: 1, height: 1 }; });
    const both = [controller.run("capture"), controller.run("capture")];
    expect(grab).toHaveBeenCalledTimes(2);
    release();
    await Promise.all(both);
    controller.run("previous").catch(() => undefined);
    expect(controller.state.capture?.width).toBe(1);
  });
});

describe("the same picture again", () => {
  test("is reported each time, until another action", async () => {
    await prepare();
    await controller.run("capture");
    await done().toBe("done");
    expect(controller.state.repeats).toBe(0);
    frames = 0;
    await controller.run("capture");
    expect(controller.state).toMatchObject({ count: 1, repeats: 1 });
    frames = 0;
    await controller.run("capture");
    expect(controller.state).toMatchObject({ count: 1, repeats: 2 });
    await controller.run("view");
    expect(controller.state.repeats).toBe(0);
    frames = 0;
    await controller.run("capture");
    await controller.run("capture");
    expect(controller.state).toMatchObject({ count: 2, repeats: 0 });
  });
  test("is not reported when it tries a failed one again", async () => {
    await prepare();
    translators[0]?.translator.answers.push({ ok: false, failure: { kind: "malformed" } }, { ok: false, failure: { kind: "malformed" } });
    await controller.run("capture");
    await done().toBe("failed");
    frames = 0;
    await controller.run("capture");
    expect(controller.state).toMatchObject({ count: 1, repeats: 0 });
    await done().toBe("done");
  });
});
describe("looking at captures", () => {
  test("previous and next move, and a new capture only shows when following", async () => {
    await prepare();
    for (let i = 0; i < 3; i += 1) await controller.run("capture");
    expect(controller.state).toMatchObject({ index: 2, count: 3 });
    await controller.run("previous");
    await controller.run("capture");
    expect(controller.state).toMatchObject({ index: 1, count: 4 });
    await controller.run("next");
    await controller.run("next");
    expect(controller.state.index).toBe(3);
  });
  test("deleting keeps the place", async () => {
    await prepare();
    for (let i = 0; i < 3; i += 1) await controller.run("capture");
    const shown = controller.state.capture?.id ?? "";
    await controller.run("previous");
    await controller.deleteCapture(controller.state.capture?.id ?? "");
    expect(controller.state).toMatchObject({ index: 1, count: 2, capture: { id: shown } });
  });
  test("a capture that cannot be deleted stays, and this is reported", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await prepare();
    for (let i = 0; i < 3; i += 1) await controller.run("capture");
    await done().toBe("done");
    const { capture } = controller.state;
    const deleting = vi.spyOn(store, "deleteCapture").mockRejectedValueOnce(new Error("EACCES"));
    await controller.deleteCapture(capture?.id ?? "");
    expect(controller.state).toMatchObject({ index: 2, count: 3, notDeleted: "capture", capture: { id: capture?.id, state: "done" } });
    await controller.run("previous");
    const middle = controller.state.capture?.id ?? "";
    deleting.mockRejectedValueOnce(new Error("EACCES"));
    await controller.deleteCapture(middle);
    expect(controller.state).toMatchObject({ index: 1, count: 3, capture: { id: middle } });
    await controller.deleteCapture(middle);
    expect(controller.state).toMatchObject({ count: 2, notDeleted: null });
    deleting.mockRestore();
    log.mockRestore();
  });
  test("a game that cannot be deleted stays open, and this is reported until it was read", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await prepare();
    const { profile } = controller.state;
    await controller.createProfile("Other");
    await controller.openProfile(profile?.id ?? "");
    const deleting = vi.spyOn(store, "deleteProfile").mockRejectedValueOnce(new Error("EACCES"));
    await controller.deleteProfile(profile?.id ?? "");
    expect(controller.state).toMatchObject({ profile: { id: profile?.id }, notDeleted: "game" });
    expect(controller.state.profiles).toHaveLength(2);
    controller.notDeletedSeen();
    expect(controller.state.notDeleted).toBeNull();
    deleting.mockRestore();
    log.mockRestore();
  });
  test("view is remembered between runs", async () => {
    expect(controller.state.overlay).toBe(false);
    await controller.run("view");
    expect(controller.state.overlay).toBe(true);
    const again = make();
    await again.start();
    expect(again.state.overlay).toBe(true);
    await again.stop();
  });
  test("deleting the open profile opens another one, or none", async () => {
    await prepare();
    const first = controller.state.profile?.id ?? "";
    await controller.createProfile("Other");
    await controller.deleteProfile(controller.state.profile?.id ?? "");
    expect(controller.state).toMatchObject({ profile: { id: first }, profiles: [{ id: first, name: "Game" }] });
    await controller.deleteProfile(first);
    expect(controller.state).toMatchObject({ profile: null, profiles: [], count: 0, index: -1, capture: null });
    expect(await store.listProfiles()).toEqual([]);
    expect(await controller.run("capture")).toEqual({ ok: false, reason: "no-profile" });
  });
  test("deleting another profile leaves the open one alone", async () => {
    await prepare();
    const first = controller.state.profile?.id ?? "";
    await controller.createProfile("Other");
    await controller.run("capture");
    await controller.deleteProfile(first);
    expect(controller.state).toMatchObject({ profile: { name: "Other" }, count: 1 });
  });
  test("facts of the user are locked, and refused when there is no room", async () => {
    await prepare();
    await controller.saveFact(null, "Yuki is the chief's daughter.");
    const [saved] = controller.state.profile?.facts ?? [];
    expect(saved).toMatchObject({ text: "Yuki is the chief's daughter.", locked: true });
    await controller.saveFact(saved?.id ?? "", "Yuki is a knight.");
    expect(controller.state.profile?.facts).toEqual([{ id: saved?.id, text: "Yuki is a knight.", locked: true }]);
    await controller.saveFact(null, "x".repeat(2000));
    expect(controller.state.profile?.facts).toHaveLength(1);
    await controller.deleteFact(saved?.id ?? "");
    expect(controller.state.profile?.facts).toEqual([]);
  });
  test("a renamed profile shows its new name in the list", async () => {
    await prepare();
    await controller.changeProfile((p) => ({ ...p, name: "Renamed" }));
    expect(controller.state.profiles.map((p) => p.name)).toEqual(["Renamed"]);
  });
  test("each profile keeps its own history, and the last one opens again", async () => {
    await prepare();
    await controller.run("capture");
    const first = controller.state.profile?.id ?? "";
    await controller.createProfile("Other");
    expect(controller.state).toMatchObject({ count: 0, index: -1, profile: { name: "Other" } });
    await controller.openProfile(first);
    expect(controller.state).toMatchObject({ count: 1, index: 0 });
    const again = make();
    await again.start();
    expect(again.state).toMatchObject({ profile: { id: first }, count: 1 });
    await again.stop();
  });
});

test("stopping waits for what is still being saved", async () => {
  const changed = controller.changeSettings({ overlay: true });
  let saved = false;
  void changed.then(() => { saved = true; });
  await controller.stop();
  await Promise.resolve();
  expect(saved).toBe(true);
  expect((await store.loadSettings()).overlay).toBe(true);
});


describe("the account that translates is the one shown", () => {
  test("after logging in with another account", async () => {
    await prepare();
    await controller.run("capture");
    await done().toBe("done");
    await controller.login();
    account = ready("b@example.com");
    await controller.checkAccountAfterFocus();
    expect(controller.state.account).toMatchObject({ email: "b@example.com" });
    await controller.run("capture");
    await done().toBe("done");
    expect(translators[0]?.stop).toHaveBeenCalled();
    expect(translators[0]?.translator.requests).toHaveLength(1);
  });
  test("when the login is finished only after coming back once", async () => {
    await prepare();
    await controller.login();
    await controller.checkAccountAfterFocus();
    account = ready("b@example.com");
    await controller.checkAccountAfterFocus();
    expect(controller.state.account).toMatchObject({ email: "b@example.com" });
    const before = translators.slice(0, -1);
    await controller.run("capture");
    await done().toBe("done");
    expect(before.flatMap((t) => t.translator.requests)).toEqual([]);
  });
  test("when the folder changes during a check", async () => {
    await prepare();
    translators[0]?.stop.mockImplementation(() => pause(60));
    readAccount.mockImplementationOnce(async () => { await pause(25); return ready(); });
    const check = controller.checkAccount();
    await pause(5);
    account = ready("b@example.com");
    await Promise.all([check, controller.chooseFolder({ mode: "folder", path: "/other" })]);
    await controller.run("capture");
    await done().toBe("done");
    expect(translators.filter((t) => t.translator.requests.length > 0).map((t) => t.configDir)).toEqual(["/other"]);
  });
});

describe("switching games", () => {
  test("a translation that ends meanwhile does not disturb the view", async () => {
    await prepare();
    const small = controller.state.profile?.id ?? "";
    await controller.run("capture");
    await done().toBe("done");
    await controller.createProfile("Big");
    for (let i = 0; i < 3; i += 1) await controller.run("capture");
    await expect.poll(() => controller.state.waiting).toBe(0);
    const { promise, resolve } = Promise.withResolvers<undefined>();
    const translator = translators.at(-1)?.translator;
    if (translator) translator.hold = promise.then(() => undefined);
    await controller.run("capture");
    await done().toBe("translating");
    const load = store.loadCaptures.bind(store);
    vi.spyOn(store, "loadCaptures").mockImplementationOnce(async (id) => { resolve(undefined); await pause(40); return load(id); });
    await controller.openProfile(small);
    expect(controller.state).toMatchObject({ index: 0, count: 1, capture: { state: "done" } });
  });
  test("the last choice wins, even if an earlier one loads slower", async () => {
    await prepare();
    const first = controller.state.profile?.id ?? "";
    await controller.createProfile("B");
    const second = controller.state.profile?.id ?? "";
    await controller.createProfile("C");
    const load = store.loadCaptures.bind(store);
    vi.spyOn(store, "loadCaptures").mockImplementationOnce(async (id) => { await pause(60); return load(id); });
    await Promise.all([controller.openProfile(first), pause(20).then(() => controller.openProfile(second))]);
    expect(controller.state.profile?.name).toBe("B");
    expect(controller.settings.activeProfile).toBe(second);
  });
});

test("resuming before the account is checked takes effect after the check", async () => {
  await prepare();
  const translator = translators.at(-1)?.translator;
  if (translator) translator.hold = new Promise(() => undefined);
  await controller.run("capture");
  await done().toBe("translating");
  const again = make();
  await again.load();
  expect(again.state.queue).toMatchObject({ reason: "restart" });
  again.resume();
  await expect.poll(() => again.state.capture?.state).toBe("done");
  await again.stop();
});
test("captures made just before quitting are saved whole", async () => {
  await prepare();
  for (let i = 0; i < 5; i += 1) void controller.run("capture");
  await controller.stop();
  const { captures } = await store.loadCaptures((await store.listProfiles())[0]?.id ?? "");
  expect(captures).toHaveLength(5);
});
test("a game window that closed is reported until another is chosen", async () => {
  await prepare();
  controller.setStreaming(false);
  expect(controller.state.problem).toBe("window-closed");
  await controller.run("previous");
  expect(controller.state.problem).toBe("window-closed");
  controller.setStreaming(true);
  expect(controller.state.problem).toBeNull();
});

describe("changes while the account is being checked", () => {
  /** Holds back the next account check until the returned function is called. */
  const holdCheck = (): (() => void) => {
    const { promise, resolve } = Promise.withResolvers<undefined>();
    readAccount.mockImplementationOnce(async () => { await promise; return ready(); });
    return () => { resolve(undefined); };
  };
  test("another model is used, not the one the check began with", async () => {
    const release = holdCheck();
    const first = controller.chooseFolder({ mode: "own" });
    await expect.poll(() => readAccount.mock.calls.length).toBe(1);
    const second = controller.changeSettings({ model: "opus" });
    release();
    await Promise.all([first, second]);
    expect(translators.at(-1)?.model).toBe("opus");
    expect(translators.at(-1)?.stop).not.toHaveBeenCalled();
  });
  test("a path changed while the check saves the account is checked as well", async () => {
    const { promise, resolve } = Promise.withResolvers<undefined>();
    const save = store.saveSettings.bind(store);
    const saving = vi.spyOn(store, "saveSettings").mockImplementation(async (settings) => {
      if (settings.confirmedAccount !== null && settings.claudePath === null) await promise;
      await save(settings);
    });
    const chosen = controller.chooseFolder({ mode: "own" });
    await expect.poll(() => saving.mock.calls.length).toBe(2);
    const changed = controller.changeSettings({ claudePath: "/other/claude" });
    resolve(undefined);
    await Promise.all([chosen, changed]);
    expect(readAccount).toHaveBeenCalledTimes(2);
  });
  test("a request for the usage waits for the connection", async () => {
    const release = holdCheck();
    const chosen = controller.chooseFolder({ mode: "own" });
    await expect.poll(() => readAccount.mock.calls.length).toBe(1);
    const asked = vi.spyOn(FakeTranslator.prototype, "refreshUsage");
    const refreshed = controller.refreshUsage();
    release();
    await Promise.all([chosen, refreshed]);
    expect(asked).toHaveBeenCalledTimes(1);
    asked.mockRestore();
  });
});

describe("shortcuts and always on top", () => {
  test("a shortcut is registered, saved and loaded at the next start", async () => {
    await controller.setShortcut("capture", "Control+Alt+8");
    expect(shortcuts.set).toHaveBeenCalledWith("capture", "Control+Alt+8");
    expect(controller.state.shortcuts.capture).toEqual({ accelerator: "Control+Alt+8", state: "unset", presses: 0 });
    const again = make();
    await again.start();
    expect(shortcuts.load).toHaveBeenLastCalledWith({ capture: "Control+Alt+8", previous: null, next: null, view: null, redo: null });
    await again.stop();
    await controller.setShortcut("capture", null);
    expect(controller.settings.shortcuts.capture).toBeNull();
  });
  test("while the shortcut settings are in front, a shortcut is only tried out", async () => {
    await prepare();
    controller.setTryingShortcuts(true);
    await controller.shortcutPressed("capture", true);
    expect(controller.state.count).toBe(0);
    await controller.shortcutPressed("capture", false);
    expect(controller.state.count).toBe(1);
    controller.setTryingShortcuts(false);
    await controller.shortcutPressed("capture", true);
    expect(controller.state.count).toBe(2);
  });
  test("keys changed in the system's settings are saved", async () => {
    await controller.setShortcut("capture", "Control+Alt+8");
    const save = vi.spyOn(store, "saveSettings");
    const same = { ...controller.settings.shortcuts };
    await controller.shortcutKeysFound(same);
    expect(save).not.toHaveBeenCalled();
    await controller.shortcutKeysFound({ ...same, capture: null, next: "Control+9" });
    expect((await store.loadSettings()).shortcuts).toEqual({ capture: null, previous: null, next: "Control+9", view: null, redo: null });
  });
  test.each(ACTIONS)("a new key for %s alone is saved as well", async (action) => {
    await controller.shortcutKeysFound({ ...controller.settings.shortcuts, [action]: "Control+9" });
    expect((await store.loadSettings()).shortcuts[action]).toBe("Control+9");
  });
  test("unusable shortcuts are not registered", async () => {
    await controller.setShortcut("capture", "Control+Alt+8");
    shortcuts.set.mockClear();
    await controller.setShortcut("next", "Control+Alt+F9");
    await controller.setShortcut("next", "Control+Alt+8");
    expect(shortcuts.set).not.toHaveBeenCalled();
    expect(controller.settings.shortcuts.next).toBeNull();
    await controller.setShortcut("capture", "Control+Alt+8");
    expect(shortcuts.set).toHaveBeenCalled();
  });
  test("always on top is remembered only if it was applied", async () => {
    await controller.setOnTop(true);
    expect(controller.state).toMatchObject({ onTop: true, onTopPossible: true });
    expect((await store.loadSettings()).onTop).toBe(true);
    setOnTop.mockResolvedValueOnce("unsupported");
    await controller.setOnTop(false);
    expect(controller.state).toMatchObject({ onTop: false, onTopPossible: false });
  });
  test("always on top that fails once at the start is kept for the next one, and can be tried again", async () => {
    await controller.setOnTop(true);
    const again = make();
    await again.start();
    setOnTop.mockResolvedValueOnce("failed");
    await again.windowReady();
    expect(again.state).toMatchObject({ onTop: false, onTopPossible: true, onTopFailed: true });
    expect((await store.loadSettings()).onTop).toBe(true);
    await again.setOnTop(true);
    expect(again.state).toMatchObject({ onTop: true, onTopFailed: false });
    await again.stop();
  });
  test("after a failure the user can leave the window as it is", async () => {
    setOnTop.mockResolvedValueOnce("failed");
    await controller.setOnTop(true);
    expect((await store.loadSettings()).onTop).toBe(true);
    await controller.leaveOnTop();
    expect(controller.state).toMatchObject({ onTop: false, onTopFailed: false });
    expect((await store.loadSettings()).onTop).toBe(false);
  });
  test("a window that could not be taken from the top is still shown as on top", async () => {
    await controller.setOnTop(true);
    setOnTop.mockResolvedValueOnce("failed");
    await controller.setOnTop(false);
    expect(controller.state).toMatchObject({ onTop: true, onTopFailed: true });
    expect((await store.loadSettings()).onTop).toBe(false);
  });
  describe("while the system shows a window of its own", () => {
    const calls = () => setOnTop.mock.calls.map(([on]) => on);
    const dialog = () => {
      const { promise, resolve } = Promise.withResolvers<string>();
      return { close: () => { resolve("picked"); }, shown: vi.fn(() => promise) };
    };
    test("the app is not on top, and is again afterwards", async () => {
      await controller.setOnTop(true);
      setOnTop.mockClear();
      const { close, shown } = dialog();
      const answer = controller.behindDialog(shown);
      await expect.poll(() => shown.mock.calls.length).toBe(1);
      expect(calls()).toEqual([false]);
      expect(controller.state.onTop).toBe(true);
      expect((await store.loadSettings()).onTop).toBe(true);
      close();
      expect(await answer).toBe("picked");
      expect(calls()).toEqual([false, true]);
    });
    test("it comes back on top also after an error, and only after the last of several", async () => {
      await controller.setOnTop(true);
      setOnTop.mockClear();
      const { close, shown } = dialog();
      const first = controller.behindDialog(shown);
      await expect(controller.behindDialog(() => Promise.reject(new Error("closed")))).rejects.toThrow("closed");
      expect(calls()).toEqual([false]);
      close();
      await first;
      expect(calls()).toEqual([false, true]);
    });
    test("nothing happens without always on top, or where such windows are in front anyway", async () => {
      expect(await controller.behindDialog(() => Promise.resolve(1))).toBe(1);
      expect(setOnTop).not.toHaveBeenCalled();
      const other = make({ system: { platform: "win32", wayland: false, kde: false } });
      await other.start();
      await other.setOnTop(true);
      setOnTop.mockClear();
      await other.behindDialog(() => Promise.resolve(1));
      expect(setOnTop).not.toHaveBeenCalled();
      await other.stop();
    });
    test("a change made meanwhile counts afterwards", async () => {
      const first = dialog();
      const answer = controller.behindDialog(first.shown);
      await expect.poll(() => first.shown.mock.calls.length).toBe(1);
      await controller.setOnTop(true);
      expect(setOnTop).not.toHaveBeenCalled();
      first.close();
      await answer;
      expect(calls()).toEqual([true]);
      const second = dialog();
      const next = controller.behindDialog(second.shown);
      await controller.setOnTop(false);
      second.close();
      await next;
      expect(calls()).toEqual([true, false]);
      expect(controller.state.onTop).toBe(false);
    });
    test("the app makes way also when it was put on top just before", async () => {
      const raised = controller.setOnTop(true);
      await controller.behindDialog(() => { expect(calls()).toEqual([true, false]); return Promise.resolve(1); });
      await raised;
      expect(calls()).toEqual([true, false, true]);
    });
    test("it says so when the app does not get back on top", async () => {
      await controller.setOnTop(true);
      setOnTop.mockResolvedValueOnce("applied").mockResolvedValueOnce("failed");
      await controller.behindDialog(() => Promise.resolve(1));
      expect(controller.state).toMatchObject({ onTop: false, onTopFailed: true });
      expect((await store.loadSettings()).onTop).toBe(true);
    });
  });
  test("always on top is applied again when the window is ready", async () => {
    await controller.windowReady();
    expect(setOnTop).not.toHaveBeenCalled();
    await controller.setOnTop(true);
    setOnTop.mockClear();
    await controller.windowReady();
    expect(setOnTop).toHaveBeenCalledWith(true);
  });
});

describe("a disk that is full", () => {
  const full = new Error("ENOSPC: no space left on device");
  beforeEach(() => { vi.spyOn(console, "error").mockImplementation(() => undefined); });
  afterEach(() => { vi.restoreAllMocks(); });

  test("does not keep a changed setting from working, but is reported until it is saved", async () => {
    const save = vi.spyOn(store, "saveSettings").mockRejectedValue(full);
    expect(await controller.run("view")).toEqual({ ok: true });
    expect(controller.state).toMatchObject({ overlay: true, unsaved: true });
    await controller.saveAgain();
    expect(controller.state.unsaved).toBe(true);
    save.mockRestore();
    await controller.saveAgain();
    expect(controller.state.unsaved).toBe(false);
    expect((await store.loadSettings()).overlay).toBe(true);
  });
  test("is reported for facts and new games, also when other things can be saved", async () => {
    const save = vi.spyOn(store, "saveProfile").mockRejectedValue(full);
    await prepare();
    await controller.saveFact(null, "Yuki is a cat");
    await controller.run("view");
    expect(controller.state).toMatchObject({ unsaved: true, profile: { name: "Game", facts: [{ text: "Yuki is a cat" }] } });
    save.mockRestore();
    await controller.saveAgain();
    expect(controller.state.unsaved).toBe(false);
    expect(await store.listProfiles()).toMatchObject([{ name: "Game", facts: [{ text: "Yuki is a cat" }] }]);
  });
  test("does not leave translation paused after a change of the translator", async () => {
    await prepare();
    await controller.setEndpoint({ address: "https://a.example/v1", model: "m1" });
    vi.spyOn(store, "saveSettings").mockRejectedValue(full);
    await controller.setTranslator("endpoint");
    await controller.setEndpoint({ model: "m2" });
    expect(endpoints.map((e) => e.options.model)).toEqual(["m1", "m2"]);
    expect(controller.state.queue.state).toBe("idle");
    await controller.setTranslator("claude");
    await controller.chooseFolder({ mode: "default" });
    expect(translators.at(-1)?.configDir).toBeNull();
    expect(controller.state.queue.state).toBe("idle");
  });
  test("does not keep a new key from being used", async () => {
    await controller.setTranslator("endpoint");
    await controller.setEndpoint({ address: "https://a.example/v1", model: "m1" });
    keyFile.save.mockRejectedValueOnce(full);
    await controller.setEndpointKey("sk-1");
    expect(endpoints.at(-1)?.options.key).toBe("sk-1");
    expect(controller.state.unsaved).toBe(true);
    await controller.saveAgain();
    expect(savedKey).toBe("sk-1");
    expect(controller.state.unsaved).toBe(false);
  });
});
test("damaged settings are reported until the user has read it", async () => {
  await writeFile(join(root, "settings.json"), "{");
  const again = make();
  await again.start();
  expect(again.state.settingsReset).toBe("all");
  again.settingsResetSeen();
  expect(again.state.settingsReset).toBeNull();
  await again.stop();
});

describe("URLs", () => {
  test("are off until switched on, and start again with the app", async () => {
    expect(urls.start).not.toHaveBeenCalled();
    const { secret } = controller.settings.urls;
    await controller.changeUrls({ enabled: true });
    expect(urls.start).toHaveBeenCalledWith(4817, secret);
    expect(controller.state.urls).toEqual({ enabled: true, port: 4817, secret, error: null });
    const again = make();
    await again.start();
    expect(urls.start).toHaveBeenCalledTimes(2);
    await again.stop();
    await controller.changeUrls({ enabled: false });
    expect(urls.stop).toHaveBeenCalled();
  });
  test("get a new secret on request", async () => {
    await controller.changeUrls({ enabled: true });
    const { secret } = controller.settings.urls;
    await controller.changeUrls({ secret: "new" });
    expect(controller.settings.urls.secret).not.toBe(secret);
    expect(controller.settings.urls.secret.length).toBeGreaterThanOrEqual(32);
    expect(urls.start).toHaveBeenLastCalledWith(4817, controller.settings.urls.secret);
  });
  test("that cannot start say why", async () => {
    urls.start.mockRejectedValueOnce(new Error("Port 4817 is already in use"));
    await controller.changeUrls({ enabled: true });
    expect(controller.state.urls.error).toBe("Port 4817 is already in use");
    await controller.changeUrls({ port: 4818 });
    expect(controller.state.urls).toMatchObject({ port: 4818, error: null });
  });
});

describe("account", () => {
  test("nothing is started before the user chose a folder", () => {
    expect(translators).toHaveLength(0);
    expect(controller.state).toMatchObject({ folder: { mode: "unset", path: null }, account: null });
  });
  test.each([[{ mode: "own" as const }, (): string | null => join(root, "claude")], [{ mode: "default" as const }, (): string | null => null], [{ mode: "folder" as const, path: "/tmp/José" }, (): string | null => "/tmp/José"]])(
    "%j is used as chosen", async (choice, path) => {
      await controller.chooseFolder(choice);
      expect(translators.at(-1)?.configDir).toBe(path());
      expect(controller.state).toMatchObject({ folder: { mode: choice.mode, path: path() }, account: ready() });
    });
  test("a folder without a login pauses the queue until there is one", async () => {
    account = { state: "loggedOut" };
    await prepare();
    await controller.run("capture");
    expect(controller.state).toMatchObject({ queue: { state: "paused", reason: "auth" }, capture: { state: "waiting" } });
    expect(translators).toHaveLength(0);
    account = ready();
    await controller.checkAccount();
    await done().toBe("done");
  });
  test("a different account pauses the queue until the user confirms it", async () => {
    await prepare();
    account = ready("b@example.com");
    await controller.checkAccount();
    expect(controller.state).toMatchObject({ queue: { state: "paused", reason: "account" }, accountChanged: true });
    expect(translators[0]?.stop).toHaveBeenCalled();
    await controller.run("capture");
    controller.resume();
    expect(controller.state.queue).toMatchObject({ state: "paused", reason: "account" });
    const again = make();
    await again.start();
    expect(again.state.accountChanged).toBe(true);
    await again.stop();
    await controller.confirmAccount();
    expect(controller.state.accountChanged).toBe(false);
    await done().toBe("done");
  });
  test("choosing a folder or logging in through the app is not an unexpected change", async () => {
    await prepare();
    account = ready("b@example.com");
    await controller.chooseFolder({ mode: "folder", path: "/other" });
    expect(controller.state.accountChanged).toBe(false);
    account = ready("c@example.com");
    expect(await controller.login()).toEqual({ opened: true, text: "claude" });
    await controller.checkAccount();
    expect(controller.state.accountChanged).toBe(false);
  });
  test("an account without a visible email is asked about once", async () => {
    await prepare();
    account = ready(null);
    await controller.checkAccount();
    expect(controller.state.accountChanged).toBe(true);
    await controller.confirmAccount();
    await controller.checkAccount();
    expect(controller.state.accountChanged).toBe(false);
  });
  test("checking the same account again keeps the running translator", async () => {
    await prepare();
    await controller.checkAccount();
    expect(translators).toHaveLength(1);
  });
  test("changing the model starts a new translator and stops the old one", async () => {
    await prepare();
    await controller.changeSettings({ model: "opus" });
    expect(translators.map((t) => t.model)).toEqual(["haiku", "opus"]);
    expect(translators[0]?.stop).toHaveBeenCalled();
  });
  test("resume does not get around a missing login", async () => {
    account = { state: "loggedOut" };
    await prepare();
    controller.resume();
    expect(controller.state.queue).toMatchObject({ reason: "auth" });
  });
});

describe("redo", () => {
  test("translates the capture on screen again, not the newest", async () => {
    expect(await controller.run("redo")).toEqual({ ok: false, reason: "no-account" });
    await prepare();
    expect(await controller.run("redo")).toEqual({ ok: true });
    await controller.run("capture");
    await controller.run("capture");
    await done().toBe("done");
    await controller.run("previous");
    const { requests } = translators.at(-1)?.translator ?? { requests: [] };
    const first = requests[0];
    await controller.run("redo");
    await expect.poll(() => controller.state.capture?.result?.blocks[0]?.translation).toBe("t3");
    expect(requests).toHaveLength(3);
    expect(requests[2]?.png).toEqual(first?.png);
    expect(controller.state).toMatchObject({ index: 0, count: 2 });
  });
  test("needs no window", async () => {
    await prepare();
    await controller.run("capture");
    await done().toBe("done");
    controller.setStreaming(false);
    expect(await controller.run("redo")).toEqual({ ok: true });
    await expect.poll(() => controller.state.capture?.result?.blocks[0]?.translation).toBe("t2");
  });
});

describe("an endpoint", () => {
  const KEY = "sk-secret-1234";
  async function useEndpoint(): Promise<void> {
    await controller.setTranslator("endpoint");
    await controller.setEndpoint({ address: "https://a.example/v1", model: "m1" });
    await controller.setEndpointKey(KEY);
    await controller.createProfile("Game");
    controller.setStreaming(true);
    await pause(0);
  }
  const options = () => endpoints.at(-1)?.options;

  test("translates, and Claude Code is left alone", async () => {
    await useEndpoint();
    await controller.run("capture");
    await done().toBe("done");
    expect(options()).toMatchObject({ address: "https://a.example/v1", key: KEY, model: "m1" });
    await controller.checkAccountAfterFocus();
    await controller.checkAccount();
    expect(findClaude).not.toHaveBeenCalled();
    expect(readAccount).not.toHaveBeenCalled();
    expect(translators).toEqual([]);
    expect(controller.state).toMatchObject({ translator: "endpoint", endpoint: { address: "https://a.example/v1", host: "a.example", model: "m1", key: "encrypted", isOpen: false } });
  });
  test("works without a key, but not without an address and a model", async () => {
    await controller.createProfile("Game");
    controller.setStreaming(true);
    await controller.setTranslator("endpoint");
    expect(await controller.run("capture")).toEqual({ ok: false, reason: "no-endpoint" });
    await controller.setEndpoint({ address: "localhost:1234/v1" });
    expect(await controller.run("capture")).toEqual({ ok: false, reason: "no-endpoint" });
    expect(endpoints).toEqual([]);
    await controller.setEndpoint({ model: "m1" });
    expect(await controller.run("capture")).toEqual({ ok: true });
    await done().toBe("done");
    expect(options()).toMatchObject({ address: "http://localhost:1234/v1", key: null });
  });
  test("is tried with one picture, which leaves nothing behind", async () => {
    await useEndpoint();
    const { context, truth } = await readTestPicture("tools/model-test/pictures", "small");
    const translator = endpoints.at(-1)?.translator;
    const blocks = truth.texts.slice(0, 11).map(({ text, box }, i) => ({ source: text, translation: "x", speaker: null, box: i === 0 ? null : box }));
    translator?.answers.push({ ok: true, result: result({ blocks, factChanges: [{ op: "add", text: "Made up" }] }) });
    const before = controller.state;
    expect(await controller.testModel()).toEqual({ ok: true, texts: 12, read: 11, placed: 10, seconds: 0 });
    expect(translator?.requests).toMatchObject([{ width: 1600, height: 900, context }]);
    expect(controller.state).toEqual(before);
  });
  test("says why a try failed, without a pause", async () => {
    expect(await controller.testModel()).toEqual({ ok: false, message: "Set up the endpoint first." });
    await useEndpoint();
    const answers = endpoints.at(-1)?.translator.answers;
    answers?.push({ ok: false, failure: { kind: "auth", message: "Unknown key" } }, { ok: false, failure: { kind: "timeout" } }, { ok: false, failure: { kind: "malformed" } });
    for (const message of ["Unknown key", "No answer came in time.", "The answer could not be read."]) expect(await controller.testModel()).toEqual({ ok: false, message });
    expect(controller.state.queue.state).not.toBe("paused");
  });
  test("is there again after a restart, with its key", async () => {
    await useEndpoint();
    const again = make();
    await again.start();
    expect(options()).toMatchObject({ key: KEY, model: "m1" });
    await again.stop();
  });
  test("is not asked for its key while Claude Code translates", async () => {
    await prepare();
    const again = make();
    await again.start();
    expect(keyFile.load).not.toHaveBeenCalled();
    await again.stop();
  });
  test("takes over a capture that Claude was translating, once", async () => {
    await controller.setEndpoint({ address: "https://a.example/v1", model: "m1" });
    await prepare();
    const claude = translators[0]?.translator;
    let release = (): void => undefined;
    if (claude) claude.hold = new Promise((resolve) => { release = resolve; });
    claude?.answers.push({ ok: false, failure: { kind: "process", message: "Claude Code was stopped" } });
    await controller.run("capture");
    await expect.poll(() => claude?.requests.length).toBe(1);
    translators[0]?.stop.mockImplementationOnce(() => { release(); return Promise.resolve(); });
    await controller.setTranslator("endpoint");
    await done().toBe("done");
    expect(translators[0]?.stop).toHaveBeenCalled();
    expect([claude?.requests.length, endpoints.flatMap((e) => e.translator.requests).length]).toEqual([1, 1]);
    await controller.setTranslator("claude");
    await controller.run("capture");
    await done().toBe("done");
    expect(translators.at(-1)?.translator.requests).toHaveLength(1);
  });
  test.each([[{ kind: "limit" as const, resetsAt: null }], [{ kind: "limit" as const, resetsAt: 1_900_000_000_000 }], [{ kind: "auth" as const }]])("ends a pause of the other translator: %j", async (failure) => {
    await controller.setEndpoint({ address: "https://a.example/v1", model: "m1" });
    await prepare();
    translators[0]?.translator.answers.push({ ok: false, failure });
    await controller.run("capture");
    await expect.poll(() => controller.state.queue.state).toBe("paused");
    await controller.setTranslator("endpoint");
    await done().toBe("done");
  });
  test("leaves a pause made by the user", async () => {
    await controller.setEndpoint({ address: "https://a.example/v1", model: "m1" });
    await prepare();
    controller.pause();
    await controller.run("capture");
    await controller.setTranslator("endpoint");
    expect(controller.state.queue).toMatchObject({ state: "paused", reason: "user" });
    controller.resume();
    await done().toBe("done");
  });
  test("a refused key waits for the user, and a new one goes on", async () => {
    await useEndpoint();
    endpoints.at(-1)?.translator.answers.push({ ok: false, failure: { kind: "auth", message: "Unknown key" } }, { ok: false, failure: { kind: "auth", message: "Still unknown" } });
    await controller.run("capture");
    await expect.poll(() => controller.state.queue).toMatchObject({ reason: "auth", message: "Unknown key" });
    await controller.checkAccountAfterFocus();
    expect(controller.state.queue).toMatchObject({ message: "Unknown key" });
    controller.resume();
    await expect.poll(() => controller.state.queue).toMatchObject({ reason: "auth", message: "Still unknown" });
    await controller.setEndpointKey("sk-other");
    await done().toBe("done");
    expect(options()?.key).toBe("sk-other");
  });
  test("the key never goes to another server", async () => {
    await useEndpoint();
    await controller.setEndpoint({ address: "https://a.example/other/v1" });
    expect(options()).toMatchObject({ address: "https://a.example/other/v1", key: KEY });
    const count = endpoints.length;
    await controller.setEndpoint({ address: "https://b.example/v1" });
    expect(endpoints.slice(count).map((e) => e.options.key)).toEqual([null]);
    expect(savedKey).toBeNull();
    expect(controller.state.endpoint.key).toBe("none");
  });
  test("a saved key without its settings goes to no server but its own", async () => {
    const file = join(root, "key.json");
    const first = make({ keyFile: new KeyFile(file, () => null) });
    await first.start();
    await first.setTranslator("endpoint");
    await first.setEndpointKey(KEY);
    await first.setEndpoint({ address: "https://a.example/v1", model: "m1" });
    expect(options()?.key).toBe(KEY);
    await first.stop();
    await rm(join(root, "settings.json"));
    const again = make({ store: new Store(root), keyFile: new KeyFile(file, () => null) });
    await again.start();
    const count = endpoints.length;
    await again.setTranslator("endpoint");
    await again.setEndpoint({ address: "https://b.example/v1", model: "m1" });
    expect(endpoints.slice(count).map((e) => e.options.key)).toEqual([null]);
    await again.setEndpoint({ address: "https://a.example/v1" });
    await again.setEndpointKey(KEY);
    await again.stop();
    const last = make({ store: new Store(root), keyFile: new KeyFile(file, () => null) });
    await last.start();
    expect(options()).toMatchObject({ address: "https://a.example/v1", key: KEY });
    await last.stop();
  });
  test("a key that was entered before the address is kept", async () => {
    await controller.setTranslator("endpoint");
    await controller.setEndpointKey(KEY);
    await controller.setEndpoint({ address: "https://a.example/v1", model: "m1" });
    expect(options()?.key).toBe(KEY);
  });
  test("nothing is sent while the saved key cannot be read", async () => {
    await useEndpoint();
    savedKey = null;
    keyFile.state = "lost";
    const count = endpoints.length;
    const again = make();
    await again.start();
    expect(endpoints).toHaveLength(count);
    expect(again.state.endpoint.key).toBe("lost");
    await again.stop();
  });
  test("unusable input changes nothing", async () => {
    await useEndpoint();
    await controller.setEndpoint({ address: "ftp://x" });
    await controller.setEndpointKey("two words");
    await controller.setEndpointKey("schlüssel\n");
    expect(options()).toMatchObject({ address: "https://a.example/v1", key: KEY });
    expect(savedKey).toBe(KEY);
  });
  test("the list of models corrects an address without its /v1", async () => {
    expect(await controller.models()).toEqual({ ok: false, message: "Enter the address first." });
    await useEndpoint();
    await controller.setEndpoint({ address: "https://a.example" });
    listModels.mockResolvedValueOnce({ ok: true, address: "https://a.example/v1", models: [] });
    expect(await controller.models()).toMatchObject({ ok: true });
    expect(listModels).toHaveBeenCalledWith({ address: "https://a.example", key: KEY });
    expect(options()).toMatchObject({ address: "https://a.example/v1", key: KEY });
  });
  test("the window is never told the key", async () => {
    await useEndpoint();
    expect(JSON.stringify([controller.state, controller.settings])).not.toContain(KEY);
  });
});
