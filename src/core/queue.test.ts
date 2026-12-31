import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { FakeTranslator } from "../../tests/support/fake-translator.ts";
import { fact, profile, result, said } from "../../tests/support/samples.ts";
import type { Failure } from "../shared/types.ts";
import { Queue } from "./queue.ts";
import { Store } from "./store.ts";
import type { Outcome } from "./translator.ts";

const size = { width: 1440, height: 1080 };
const failed = (failure: Failure) => ({ ok: false as const, failure });
const png = (n: number): Uint8Array => new Uint8Array([n, 1, 2]);

let root: string;
let store: Store;
let translator: FakeTranslator;
let queue: Queue;
let clock: number;
const resize = vi.fn(async (_png: Uint8Array, to: { width: number; height: number }) => new Uint8Array([to.width % 256]));
const make = (): Queue => new Queue({ store, translator, resize, now: () => clock });
const states = (): string[] => queue.captures.map((c) => c.state);
const translations = (): (string | undefined)[] => queue.captures.map((c) => c.result?.blocks[0]?.translation);
const settled = async (): Promise<void> => { await expect.poll(() => queue.status.state).not.toBe("running"); };

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "queue "));
  store = new Store(root);
  translator = new FakeTranslator();
  clock = 1_800_000_000_000;
  resize.mockClear();
  queue = make();
  await store.saveProfile(profile());
  await queue.open(profile());
});
// A translation may still be running. Deleting its profile first makes the store ignore what it saves.
afterEach(async () => { vi.useRealTimers(); queue.pause("user"); for (const { id } of await store.listProfiles()) await store.deleteProfile(id); await rm(root, { recursive: true, force: true }); });

describe("adding", () => {
  test("ten captures at once are all stored and translated in order, one at a time", async () => {
    await Promise.all(Array.from({ length: 10 }, (_, n) => queue.add(png(n), size)));
    await settled();
    expect(translator.requests.map((r) => r.png[0])).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(translator.mostAtOnce).toBe(1);
    expect(translations()).toEqual(["t1", "t2", "t3", "t4", "t5", "t6", "t7", "t8", "t9", "t10"]);
    const loaded = await new Store(root).loadCaptures("p1");
    expect(loaded.captures).toEqual(queue.captures);
  });
  test("the picture is on disk before translation starts", async () => {
    let files: string[] = [];
    translator.onRequest = async () => { files = await readdir(join(root, "profiles", "p1", "captures")); };
    const { id } = await queue.add(png(1), size);
    await settled();
    expect(files).toEqual([`${id}.json`, `${id}.png`]);
  });
  test("order survives a clock that goes back", async () => {
    await queue.add(png(1), size);
    clock -= 60_000;
    await queue.add(png(2), size);
    await settled();
    expect((await store.loadCaptures("p1")).captures.map((c) => c.id)).toEqual(queue.captures.map((c) => c.id));
  });
  test("a large capture is stored whole and sent smaller", async () => {
    const { id } = await queue.add(png(1), { width: 3840, height: 2160 });
    await queue.add(png(2), size);
    await settled();
    expect(await store.readImage("p1", id).then((b) => [...b])).toEqual([1, 1, 2]);
    expect(translator.requests[0]).toMatchObject({ width: 2576, height: 1449, original: { width: 3840, height: 2160 }, png: new Uint8Array([2576 % 256]) });
    expect(translator.requests[1]).toMatchObject({ ...size, original: size });
    expect(resize).toHaveBeenCalledTimes(1);
  });
  test("a repeated picture is not translated again", async () => {
    const [first, second] = await Promise.all([queue.add(png(1), size), queue.add(png(1), size)]);
    await settled();
    expect(second.id).toBe(first.id);
    expect(translator.requests).toHaveLength(1);
    await queue.add(png(2), size);
    await queue.add(png(1), size);
    expect(queue.captures).toHaveLength(3);
  });
  test("a repeated picture is tried again when it had failed", async () => {
    translator.answers.push(failed({ kind: "timeout" }), failed({ kind: "timeout" }));
    const first = await queue.add(png(1), size);
    await settled();
    expect((await queue.add(png(1), size)).id).toBe(first.id);
    await settled();
    expect(states()).toEqual(["done"]);
  });
});

describe("context", () => {
  test("holds the translations before the capture, not those after it", async () => {
    translator.answers.push({ ok: true, result: said("one", "One") }, failed({ kind: "malformed" }), failed({ kind: "malformed" }));
    await queue.add(png(1), size);
    const second = await queue.add(png(2), size);
    await queue.add(png(3), size);
    await settled();
    await queue.redo(second.id);
    await settled();
    expect(translator.requests.at(-1)?.context.recent).toEqual([{ source: "one", translation: "One" }]);
  });
  test("a correction replaces the last story line and marks it", async () => {
    translator.answers.push({ ok: true, result: said("half", "Half") }, { ok: true, result: result({ kind: "menu" }) },
      { ok: true, result: { ...said("rest", "Rest"), previousCorrection: "Better half" } });
    for (const n of [1, 2, 3]) await queue.add(png(n), size);
    await settled();
    expect(translations()).toEqual(["Better half", "Text", "Rest"]);
    expect(queue.captures.map((c) => c.updated)).toEqual([true, false, false]);
    expect((await store.loadCaptures("p1")).captures[0]?.updated).toBe(true);
  });
  test("a correction of a capture with several blocks is ignored", async () => {
    const block = { source: "s", translation: "t", speaker: null, box: null };
    translator.answers.push({ ok: true, result: result({ blocks: [block, block] }) }, { ok: true, result: { ...said("a", "A"), previousCorrection: "X" } });
    for (const n of [1, 2]) await queue.add(png(n), size);
    await settled();
    expect(queue.captures[0]?.updated).toBe(false);
  });
  test("facts are saved, and dropped ones ask Claude to condense until all fit", async () => {
    await queue.changeProfile((p) => ({ ...p, facts: Array.from({ length: 30 }, (_, i) => fact(`f${String(i + 1)}`)) }));
    translator.answers.push({ ok: true, result: result({ factChanges: [{ op: "add", text: "New" }] }) },
      { ok: true, result: result({ factChanges: [{ op: "remove", id: "f1" }, { op: "add", text: "New" }] }) });
    await queue.add(png(1), size);
    await settled();
    expect(queue.profile?.condenseFacts).toBe(true);
    await queue.add(png(2), size);
    await settled();
    expect(translator.requests[1]?.context.condenseFacts).toBe(true);
    expect(queue.profile?.condenseFacts).toBe(false);
    expect(queue.profile?.facts.at(-1)).toEqual({ id: "f31", text: "New", locked: false });
    expect((await store.listProfiles())[0]).toEqual(queue.profile);
  });
});

describe("failures", () => {
  test.each<Failure>([{ kind: "process", message: "x" }, { kind: "timeout" }, { kind: "malformed" }])("%j is retried once", async (failure) => {
    translator.answers.push(failed(failure));
    await queue.add(png(1), size);
    await settled();
    expect(states()).toEqual(["done"]);
    translator.answers.push(failed(failure), failed(failure));
    await queue.add(png(2), size);
    await queue.add(png(3), size);
    await settled();
    expect(states()).toEqual(["done", "failed", "done"]);
    expect(queue.captures[1]?.failure).toEqual(failure);
  });
  test("a limit pauses the queue and continues after the reset", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    translator.answers.push(failed({ kind: "limit", resetsAt: clock + 120_000 }));
    await queue.add(png(1), size);
    await vi.waitFor(() => { expect(queue.status).toEqual({ state: "paused", reason: "limit", resumesAt: clock + 120_000, message: null }); });
    expect(states()).toEqual(["waiting"]);
    await vi.advanceTimersByTimeAsync(119_000);
    expect(queue.status.state).toBe("paused");
    clock += 121_000;
    await vi.advanceTimersByTimeAsync(60_000);
    vi.useRealTimers();
    await expect.poll(states).toEqual(["done"]);
  });
  test("a limit whose reset has already passed still waits a minute", async () => {
    translator.answers.push(failed({ kind: "limit", resetsAt: clock - 5000 }));
    await queue.add(png(1), size);
    await settled();
    expect(queue.status).toEqual({ state: "paused", reason: "limit", resumesAt: clock + 60_000, message: null });
    expect(translator.requests).toHaveLength(1);
  });
  test("a missing login pauses the queue until it is resumed", async () => {
    translator.answers.push(failed({ kind: "auth" }));
    await queue.add(png(1), size);
    await settled();
    await queue.add(png(2), size);
    expect(queue.status).toEqual({ state: "paused", reason: "auth", resumesAt: null, message: null });
    expect(states()).toEqual(["waiting", "waiting"]);
    queue.resume();
    await settled();
    expect(states()).toEqual(["done", "done"]);
  });
  test("the words of the service are kept with the pause", async () => {
    translator.answers.push(failed({ kind: "auth", message: "Unknown key" }));
    await queue.add(png(1), size);
    await settled();
    expect(queue.status).toEqual({ state: "paused", reason: "auth", resumesAt: null, message: "Unknown key" });
    translator.answers.push(failed({ kind: "limit", resetsAt: null, message: "Out of credits" }));
    queue.resume();
    await vi.waitFor(() => { expect(queue.status).toMatchObject({ reason: "limit", message: "Out of credits" }); });
  });
  test("what cannot get better by itself is not tried twice, and does not block the next capture", async () => {
    translator.answers.push(failed({ kind: "unavailable", message: "No such model" }));
    await queue.add(png(1), size);
    await queue.add(png(2), size);
    await settled();
    expect(states()).toEqual(["failed", "done"]);
    expect(translator.requests).toHaveLength(2);
    expect((await new Store(root).loadCaptures("p1")).captures[0]?.failure).toEqual({ kind: "unavailable", message: "No such model" });
  });
  test("a picture that cannot be read fails alone", async () => {
    queue.pause("user");
    const { id } = await queue.add(png(1), size);
    await queue.add(png(2), size);
    await rm(join(root, "profiles", "p1", "captures", `${id}.png`));
    queue.resume();
    await settled();
    expect(states()).toEqual(["failed", "done"]);
  });
});

describe("opening and changing", () => {
  test("unfinished captures wait for the user after a restart", async () => {
    queue.pause("user");
    await queue.add(png(1), size);
    queue = make();
    await queue.open(profile());
    expect(queue.status).toEqual({ state: "paused", reason: "restart", resumesAt: null, message: null });
    expect(translator.requests).toHaveLength(0);
    queue.resume();
    await settled();
    expect(states()).toEqual(["done"]);
  });
  test("an answer that arrives after switching profiles does not end up in the other one", async () => {
    let release = (): void => undefined;
    translator.hold = new Promise((resolve) => { release = resolve; });
    await queue.add(png(1), size);
    await expect.poll(() => translator.requests.length).toBe(1);
    await queue.open(profile({ id: "p2" }));
    release();
    await queue.add(png(2), size);
    await settled();
    expect(queue.captures).toHaveLength(1);
    expect((await store.loadCaptures("p1")).captures.map((c) => c.state)).toEqual(["waiting"]);
    await queue.open(profile());
    expect(queue.status).toMatchObject({ reason: "restart" });
  });
  test("a new translator takes over the interrupted capture", async () => {
    let release = (): void => undefined;
    translator.hold = new Promise((resolve) => { release = resolve; });
    translator.answers.push(failed({ kind: "process", message: "stopped" }));
    await queue.add(png(1), size);
    await expect.poll(() => translator.requests.length).toBe(1);
    const next = new FakeTranslator();
    queue.useTranslator(next);
    release();
    await expect.poll(states).toEqual(["done"]);
    expect(translator.requests).toHaveLength(1);
    expect(next.requests).toHaveLength(1);
  });
  test("a deleted capture is gone, also when its answer arrives later", async () => {
    let release = (): void => undefined;
    translator.hold = new Promise((resolve) => { release = resolve; });
    const { id } = await queue.add(png(1), size);
    await expect.poll(() => translator.requests.length).toBe(1);
    await queue.remove(id);
    release();
    await settled();
    expect(queue.captures).toEqual([]);
    expect(await store.loadCaptures("p1")).toEqual({ captures: [], damaged: [] });
  });
  test("a capture that could not be deleted while it was translated is translated after all", async () => {
    let release = (): void => undefined;
    translator.hold = new Promise((resolve) => { release = resolve; });
    const { id } = await queue.add(png(1), size);
    await expect.poll(() => translator.requests.length).toBe(1);
    const { promise, reject } = Promise.withResolvers<undefined>();
    const deleting = vi.spyOn(store, "deleteCapture").mockReturnValueOnce(promise.then(() => undefined));
    const removed = queue.remove(id);
    translator.hold = null;
    release();
    await settled();
    reject(new Error("EACCES"));
    await expect(removed).rejects.toThrow("EACCES");
    await expect.poll(states).toEqual(["done"]);
    deleting.mockRestore();
  });
  test("damaged captures are reported", async () => {
    await queue.add(png(1), size);
    await settled();
    await rm(join(root, "profiles", "p1", "captures", `${queue.captures[0]?.id ?? ""}.png`));
    await queue.open(profile());
    expect(queue.damaged).toBe(1);
  });
  test("listeners hear about changes", async () => {
    const seen: string[] = [];
    queue.onChange(() => { seen.push(states().join()); });
    await queue.add(png(1), size);
    await settled();
    expect(seen).toEqual(expect.arrayContaining(["waiting", "translating", "done"]));
  });
});

test("a correction is dropped when its line was deleted meanwhile", async () => {
  translator.answers.push({ ok: true, result: said("one", "One") }, { ok: true, result: said("two", "Two") }, { ok: true, result: { ...said("three", "Three"), previousCorrection: "Two, corrected" } });
  await queue.add(png(1), size);
  const second = await queue.add(png(2), size);
  await settled();
  translator.onRequest = async () => { await queue.remove(second.id); };
  await queue.add(png(3), size);
  await settled();
  expect(translations()).toEqual(["One", "Three"]);
});

describe("redo", () => {
  const add = async (...outcomes: Outcome[]): Promise<string> => {
    translator.answers.push(...outcomes);
    const { id } = await queue.add(png(1), size);
    await settled();
    return id;
  };
  const good = (translation: string): Outcome => ({ ok: true, result: said("a", translation) });

  test("keeps the old translation in sight until the new one is there", async () => {
    const id = await add(good("Old"));
    const seen: unknown[] = [];
    translator.onRequest = () => { seen.push([states(), translations()]); return Promise.resolve(); };
    translator.answers.push(good("New"));
    await queue.redo(id);
    await settled();
    expect(seen).toEqual([[["translating"], ["Old"]]]);
    expect(translations()).toEqual(["New"]);
    expect((await new Store(root).loadCaptures("p1")).captures).toEqual(queue.captures);
  });
  test("that fails keeps the old translation and says why", async () => {
    const id = await add(good("Old"), failed({ kind: "malformed" }), failed({ kind: "malformed" }));
    await queue.redo(id);
    await settled();
    expect(queue.captures[0]).toMatchObject({ state: "done", failure: { kind: "malformed" }, result: { blocks: [{ translation: "Old" }] } });
    expect((await new Store(root).loadCaptures("p1")).captures).toEqual(queue.captures);
    await queue.redo(id);
    await settled();
    expect(queue.captures[0]).toMatchObject({ state: "done", failure: null });
  });
  test("asked for twice is done once", async () => {
    const id = await add(good("Old"));
    let release = (): void => undefined;
    translator.hold = new Promise((resolve) => { release = resolve; });
    await Promise.all([queue.redo(id), queue.redo(id)]);
    await expect.poll(() => translator.requests.length).toBe(2);
    await queue.redo(id);
    release();
    await settled();
    expect(translator.requests).toHaveLength(2);
  });
  test("leaves the capture before it alone", async () => {
    await add(good("First"));
    translator.answers.push(good("Second"), { ok: true, result: { ...said("b", "Again"), previousCorrection: "Changed" } });
    const { id } = await queue.add(png(2), size);
    await settled();
    await queue.redo(id);
    await settled();
    expect(translations()).toEqual(["First", "Again"]);
  });
  test("waits through a pause, also with its old translation", async () => {
    const id = await add(good("Old"), failed({ kind: "limit", resetsAt: null }), good("New"));
    await queue.redo(id);
    await settled();
    expect(queue.captures[0]).toMatchObject({ state: "waiting", result: { blocks: [{ translation: "Old" }] } });
    queue.resume();
    await settled();
    expect(translations()).toEqual(["New"]);
  });
  test("is no longer marked as updated by a later capture", async () => {
    const id = await add(good("Half"));
    translator.answers.push({ ok: true, result: { ...said("b", "Rest"), previousCorrection: "Better" } });
    await queue.add(png(2), size);
    await settled();
    expect(queue.captures[0]?.updated).toBe(true);
    await queue.redo(id);
    await settled();
    expect(queue.captures[0]?.updated).toBe(false);
  });
});
