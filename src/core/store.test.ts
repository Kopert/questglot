import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { capture, fact, profile, result } from "../../tests/support/samples.ts";
import { Store } from "./store.ts";

let root: string;
let store: Store;
const png = new Uint8Array([137, 80, 78, 71]);
const captures = (): string => join(root, "profiles", "p1", "captures");

beforeEach(async () => { root = await mkdtemp(join(tmpdir(), "José Silva ")); store = new Store(root); });
afterEach(async () => { await rm(root, { recursive: true }); });

describe("settings", () => {
  test("start with nothing chosen and nothing switched on", async () => {
    const settings = await store.loadSettings();
    expect(settings).toMatchObject({
      configDir: { mode: "unset" }, confirmedAccount: null, claudePath: null, model: "haiku",
      shortcuts: { capture: null, previous: null, next: null, view: null, redo: null },
      urls: { enabled: false, port: 4817 }, onTop: false, overlay: false, activeProfile: null });
    expect(settings.urls.secret.length).toBeGreaterThanOrEqual(32);
  });
  test("keep the first secret, and give another installation a different one", async () => {
    const { urls } = await store.loadSettings();
    expect((await new Store(root).loadSettings()).urls.secret).toBe(urls.secret);
    expect((await new Store(join(root, "other")).loadSettings()).urls.secret).not.toBe(urls.secret);
  });
  test("survive a reload", async () => {
    const settings = { ...await store.loadSettings(), configDir: { mode: "folder" as const, path: "/tmp/José Silva/claude" }, onTop: true };
    await store.saveSettings(settings);
    expect(await new Store(root).loadSettings()).toEqual(settings);
  });
  test("start again after damage, keeping the damaged file", async () => {
    await store.loadSettings();
    await writeFile(join(root, "settings.json"), '{"model":');
    expect((await store.loadSettings()).configDir).toEqual({ mode: "unset" });
    expect(await readFile(join(root, "settings.json.damaged"), "utf8")).toBe('{"model":');
  });
  test("keep what is still valid when one value is damaged", async () => {
    const settings = { ...await store.loadSettings(), configDir: { mode: "own" as const }, confirmedAccount: "a@example.com", overlay: true };
    await writeFile(join(root, "settings.json"), JSON.stringify({ ...settings, model: 7, onTop: "yes" }));
    expect(await store.loadSettings()).toEqual({ ...settings, model: "haiku", onTop: false });
    expect(store.settingsReset).toBe("some");
    expect(await readFile(join(root, "settings.json.damaged"), "utf8")).toContain('"onTop":"yes"');
    const again = new Store(root);
    expect(await again.loadSettings()).toEqual({ ...settings, model: "haiku", onTop: false });
    expect(again.settingsReset).toBeNull();
  });
  test.each(["{", "[]", "null", "{}"])("are all reset when nothing in them can be used: %s", async (text) => {
    await writeFile(join(root, "settings.json"), text);
    expect((await store.loadSettings()).configDir).toEqual({ mode: "unset" });
    expect(store.settingsReset).toBe("all");
  });
  test.each([{ confirmedAccount: 7 }, { translator: "other" }])("ask for the account again when it is not certain which translator was chosen: %j", async (damage) => {
    const settings = { ...await store.loadSettings(), configDir: { mode: "default" }, confirmedAccount: "a@example.com" };
    await writeFile(join(root, "settings.json"), JSON.stringify({ ...settings, ...damage }));
    expect(await store.loadSettings()).toMatchObject({ translator: "claude", configDir: { mode: "unset" }, confirmedAccount: null });
  });
  test("saved at the same moment end with the last one", async () => {
    const settings = await store.loadSettings();
    await Promise.all(["a", "b", "c", "d", "e"].map((model) => store.saveSettings({ ...settings, model })));
    expect((await store.loadSettings()).model).toBe("e");
  });
});

describe("profiles", () => {
  test("survive a reload and can be deleted with their history", async () => {
    const saved = profile({ facts: [fact("a", "A", true)] });
    expect(await store.listProfiles()).toEqual([]);
    await store.saveProfile(saved);
    await store.addCapture("p1", capture("c1"), png);
    expect(await new Store(root).listProfiles()).toEqual([saved]);
    await store.deleteProfile("p1");
    expect(await store.listProfiles()).toEqual([]);
    expect(await readdir(join(root, "profiles"))).toEqual([]);
  });
  test("with a damaged file still give access to their history", async () => {
    await store.saveProfile(profile());
    await writeFile(join(root, "profiles", "p1", "profile.json"), "{");
    expect(await store.listProfiles()).toMatchObject([{ id: "p1", name: "Recovered profile", targetLanguage: "English" }]);
    expect(await readFile(join(root, "profiles", "p1", "profile.json.damaged"), "utf8")).toBe("{");
  });
});

describe("captures", () => {
  test("survive a reload in order, with their pictures", async () => {
    const [first, second] = [capture("a1"), capture("b2", { result: result({ blocks: [{ source: "s", translation: "t", speaker: "x", box: { x1: 1, y1: 2, x2: 3, y2: 4 } }] }) })];
    await store.addCapture("p1", second, png);
    await store.addCapture("p1", first, png);
    const again = new Store(root);
    expect(await again.loadCaptures("p1")).toEqual({ captures: [first, second], damaged: [] });
    expect(new Uint8Array(await again.readImage("p1", "a1"))).toEqual(png);
  });
  test("interrupted during translation are waiting again", async () => {
    await store.addCapture("p1", capture("a", { state: "waiting", result: null }), png);
    await store.saveCapture("p1", capture("a", { state: "translating", result: null }));
    expect((await store.loadCaptures("p1")).captures[0]?.state).toBe("waiting");
  });
  test("that are damaged are reported and kept, and the others load", async () => {
    for (const id of ["a", "b", "c"]) await store.addCapture("p1", capture(id), png);
    await writeFile(join(captures(), "a.json"), '{"id":"a","tak');
    await rm(join(captures(), "c.png"));
    const loaded = await store.loadCaptures("p1");
    expect(loaded.captures.map((c) => c.id)).toEqual(["b"]);
    expect(loaded.damaged).toEqual(["a", "c"]);
    expect(await readdir(captures())).toEqual(expect.arrayContaining(["a.json", "a.png", "c.json"]));
  });
  test("get no entry when their picture cannot be written", async () => {
    await mkdir(join(captures(), "a.png", "in the way"), { recursive: true });
    await expect(store.addCapture("p1", capture("a"), png)).rejects.toThrow();
    expect(await readdir(captures())).toEqual(["a.png"]);
  });
  test("can be deleted", async () => {
    await store.addCapture("p1", capture("a"), png);
    await store.deleteCapture("p1", "a");
    expect(await readdir(captures())).toEqual([]);
  });
  test("of a new profile are empty", async () => {
    expect(await store.loadCaptures("p1")).toEqual({ captures: [], damaged: [] });
  });
});

test.each(["..", "../x", "a/b", "a\\b", "", "a.b"])("the ID %j is rejected", async (id) => {
  await expect(store.readImage("p1", id)).rejects.toThrow("Invalid ID");
  await expect(store.addCapture(id, capture("a"), png)).rejects.toThrow("Invalid ID");
  await expect(store.saveCapture("p1", capture(id))).rejects.toThrow("Invalid ID");
  await expect(store.deleteProfile(id)).rejects.toThrow("Invalid ID");
});

test("nothing that is still being saved brings a deleted profile back", async () => {
  await store.saveProfile(profile());
  const adding = store.addCapture("p1", capture("1"), png);
  await store.deleteProfile("p1");
  await adding;
  await store.saveCapture("p1", capture("1"));
  await store.saveProfile(profile());
  expect(await readdir(join(root, "profiles"))).toEqual([]);
});

test("files that do not belong to the app are left alone", async () => {
  await store.saveProfile(profile());
  await store.addCapture("p1", capture("1"), png);
  await writeFile(join(root, "profiles", ".directory"), "x");
  await writeFile(join(root, "profiles", "notes"), "x");
  await writeFile(join(captures(), "1 (conflicted copy).json"), "x");
  expect(await store.listProfiles()).toEqual([profile()]);
  expect((await store.loadCaptures("p1")).captures).toHaveLength(1);
});
test.skipIf(process.platform === "win32")("a profile that could not be deleted can still be saved", async () => {
  await store.saveProfile(profile());
  await chmod(join(root, "profiles"), 0o555);
  await expect(store.deleteProfile("p1")).rejects.toThrow("EACCES");
  await chmod(join(root, "profiles"), 0o755);
  await store.saveProfile({ ...profile(), name: "Kept" });
  expect((await store.listProfiles())[0]?.name).toBe("Kept");
});

test("profiles from before automatic cropping keep a crop that was set by hand", async () => {
  const { autoCrop: _new, ...old } = profile();
  for (const [id, top] of [["a", 0], ["b", 51]] as const) {
    await mkdir(join(root, "profiles", id), { recursive: true });
    await writeFile(join(root, "profiles", id, "profile.json"), JSON.stringify({ ...old, id, crop: { ...old.crop, top } }));
  }
  expect((await store.listProfiles()).map((p) => p.autoCrop)).toEqual([true, false]);
});
test("settings of version 0.1.0 keep translating with Claude", async () => {
  const { translator: _translator, endpoint: _endpoint, ...old } = await store.loadSettings();
  const shortcuts = { capture: "Control+7", previous: null, next: null, view: null };
  await writeFile(join(root, "settings.json"), JSON.stringify({ ...old, shortcuts }));
  expect(await store.loadSettings()).toEqual({ ...old, shortcuts: { ...shortcuts, redo: null }, translator: "claude", endpoint: { address: null, model: null } });
});
