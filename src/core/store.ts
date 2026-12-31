import { randomBytes, randomUUID } from "node:crypto";
import type { Dirent } from "node:fs";
import { copyFile, mkdir, open, readdir, readFile, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import type { Capture, Profile } from "../shared/types.ts";

const shortcut = z.string().nullable();
const settingsSchema = z.object({
  translator: z.enum(["claude", "endpoint"]).default("claude"),
  endpoint: z.object({ address: z.string().nullable(), model: z.string().nullable() }).default({ address: null, model: null }),
  configDir: z.discriminatedUnion("mode", [
    z.object({ mode: z.literal("unset") }),
    z.object({ mode: z.literal("default") }),
    z.object({ mode: z.literal("own") }),
    z.object({ mode: z.literal("folder"), path: z.string().min(1) }),
  ]),
  confirmedAccount: z.string().nullable(),
  claudePath: z.string().nullable(),
  model: z.string().min(1),
  shortcuts: z.object({ capture: shortcut, previous: shortcut, next: shortcut, view: shortcut, redo: shortcut.default(null) }),
  /** KDE's window for shortcuts was shown. */
  shortcutsAsked: z.boolean().default(false),
  urls: z.object({ enabled: z.boolean(), port: z.int().min(1).max(65_535), secret: z.string().min(32) }),
  onTop: z.boolean(),
  overlay: z.boolean(),
  activeProfile: z.string().nullable(),
});
export type Settings = z.infer<typeof settingsSchema>;

const factFields = { id: z.string(), text: z.string() };
const edge = z.int().min(0);
const profileSchema = z.object({
  id: z.string(),
  name: z.string(),
  sourceLanguage: z.string().nullable(),
  targetLanguage: z.string(),
  crop: z.object({ top: edge, right: edge, bottom: edge, left: edge }),
  autoCrop: z.boolean().optional(),
  facts: z.array(z.object({ ...factFields, locked: z.boolean() })),
  condenseFacts: z.boolean(),
}).transform((profile): Profile => ({
  // A crop that was set by hand already covers the title bar.
  ...profile, autoCrop: profile.autoCrop ?? Object.values(profile.crop).every((pixels) => pixels === 0),
}));

const captureSchema: z.ZodType<Capture> = z.object({
  id: z.string(),
  takenAt: z.number(),
  width: z.number(),
  height: z.number(),
  hash: z.string(),
  state: z.enum(["waiting", "translating", "done", "failed"]),
  result: z.object({
    kind: z.enum(["narration", "dialogue", "menu", "title", "other"]),
    blocks: z.array(z.object({
      source: z.string(),
      translation: z.string(),
      speaker: z.string().nullable(),
      box: z.object({ x1: z.number(), y1: z.number(), x2: z.number(), y2: z.number() }).nullable(),
    })),
    previousCorrection: z.string().nullable(),
    factChanges: z.array(z.discriminatedUnion("op", [
      z.object({ op: z.literal("add"), text: z.string() }),
      z.object({ op: z.literal("replace"), ...factFields }),
      z.object({ op: z.literal("remove"), id: z.string() }),
    ])),
    note: z.string().nullable(),
  }).nullable(),
  failure: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("limit"), resetsAt: z.number().nullable() }),
    z.object({ kind: z.literal("auth") }),
    z.object({ kind: z.literal("malformed") }),
    z.object({ kind: z.literal("timeout") }),
    z.object({ kind: z.literal("process"), message: z.string() }),
    z.object({ kind: z.literal("unavailable"), message: z.string() }),
  ]).nullable(),
  updated: z.boolean(),
});

export const newSecret = (): string => randomBytes(24).toString("hex");

const freshSettings = (): Settings => ({
  translator: "claude",
  endpoint: { address: null, model: null },
  configDir: { mode: "unset" },
  confirmedAccount: null,
  claudePath: null,
  model: "haiku",
  shortcuts: { capture: null, previous: null, next: null, view: null, redo: null },
  shortcutsAsked: false,
  urls: { enabled: false, port: 4817, secret: newSecret() },
  onTop: false,
  overlay: false,
  activeProfile: null,
});

export const newProfile = (id: string, name: string): Profile => ({
  id, name, sourceLanguage: null, targetLanguage: "English",
  crop: { top: 0, right: 0, bottom: 0, left: 0 }, autoCrop: true, facts: [], condenseFacts: false,
});

const isMissing = (error: unknown): boolean => error instanceof Error && "code" in error && error.code === "ENOENT";

const isId = (name: string): boolean => /^[\w-]+$/.test(name);

async function list(folder: string): Promise<Dirent[]> {
  try {
    return (await readdir(folder, { withFileTypes: true })).toSorted((a, b) => (a.name < b.name ? -1 : 1));
  } catch (error) {
    if (isMissing(error)) return [];
    throw error;
  }
}

/** Reads a JSON file: its content, or why there is none. */
async function read<T>(file: string, schema: z.ZodType<T>): Promise<T | "missing" | "damaged"> {
  let text: string;
  try {
    text = await readFile(file, "utf8");
  } catch (error) {
    if (isMissing(error)) return "missing";
    throw error;
  }
  try {
    return schema.parse(JSON.parse(text));
  } catch {
    return "damaged";
  }
}

/** Takes over every setting that is still valid. The rest starts afresh. */
function repairSettings(text: string): { settings: Settings; reset: "some" | "all" } {
  let found: Record<string, unknown> = {};
  try {
    found = z.record(z.string(), z.unknown()).parse(JSON.parse(text));
  } catch { /* nothing can be used */ }
  let settings = freshSettings();
  const kept = new Set<string>();
  for (const name of Object.keys(settingsSchema.shape)) {
    const { success, data } = settingsSchema.safeParse({ ...settings, [name]: found[name] });
    if (!success) continue;
    settings = data;
    if (name in found) kept.add(name);
  }
  // Without these it is not certain who the user wanted to translate, so the user is asked again.
  const isChoiceLost = !kept.has("confirmedAccount") || ("translator" in found && !kept.has("translator"));
  if (isChoiceLost) settings = { ...settings, configDir: { mode: "unset" }, confirmedAccount: null };
  return { settings, reset: kept.size > 0 ? "some" : "all" };
}

/** Keeps settings, profiles and captures as plain files under one folder. */
export class Store {
  readonly #root: string;
  /** A translation that ends after its profile was deleted must not bring the folder back. */
  readonly #deleted = new Set<string>();
  #lastWrite: Promise<unknown> = Promise.resolve();
  #settingsReset: "some" | "all" | null = null;

  constructor(root: string) {
    this.#root = root;
  }

  /** How much of the settings was damaged when they were loaded, and started afresh. */
  get settingsReset(): "some" | "all" | null {
    return this.#settingsReset;
  }

  async loadSettings(): Promise<Settings> {
    const file = join(this.#root, "settings.json");
    const settings = await read(file, settingsSchema);
    this.#settingsReset = null;
    if (settings !== "missing" && settings !== "damaged") return settings;
    let next = freshSettings();
    if (settings === "damaged") {
      await copyFile(file, `${file}.damaged`);
      ({ settings: next, reset: this.#settingsReset } = repairSettings(await readFile(file, "utf8")));
    }
    await this.saveSettings(next);
    return next;
  }

  async saveSettings(settings: Settings): Promise<void> {
    await this.#write(join(this.#root, "settings.json"), JSON.stringify(settings, null, 2));
  }

  async listProfiles(): Promise<Profile[]> {
    const profiles: Profile[] = [];
    for (const entry of await list(join(this.#root, "profiles"))) {
      const id = entry.name;
      if (!entry.isDirectory() || !isId(id)) continue;
      const file = join(this.#profile(id), "profile.json");
      const profile = await read(file, profileSchema);
      if (profile === "damaged") {
        await copyFile(file, `${file}.damaged`);
        profiles.push(newProfile(id, "Recovered profile"));
      } else if (profile !== "missing") profiles.push(profile);
    }
    return profiles;
  }

  async saveProfile(profile: Profile): Promise<void> {
    if (this.#deleted.has(profile.id)) return;
    await this.#write(join(this.#profile(profile.id), "profile.json"), JSON.stringify(profile, null, 2));
  }

  async deleteProfile(id: string): Promise<void> {
    const folder = this.#profile(id);
    this.#deleted.add(id);
    try {
      await this.#inOrder(() => rm(folder, { recursive: true, force: true }));
    } catch (error) {
      this.#deleted.delete(id);
      throw error;
    }
  }

  /** Captures in the order they were taken. Damaged ones stay on disk and are listed by ID. */
  async loadCaptures(profileId: string): Promise<{ captures: Capture[]; damaged: string[] }> {
    const captures: Capture[] = [];
    const damaged: string[] = [];
    const names = (await list(join(this.#profile(profileId), "captures"))).map((entry) => entry.name);
    for (const name of names.filter((n) => n.endsWith(".json"))) {
      const id = name.slice(0, -".json".length);
      if (!isId(id)) continue; // Such as a copy made by a sync program.
      const capture = await read(this.#capture(profileId, id, "json"), captureSchema);
      if (capture === "missing") continue;
      if (capture === "damaged" || !names.includes(`${id}.png`)) damaged.push(id);
      else captures.push(capture.state === "translating" ? { ...capture, state: "waiting" } : capture);
    }
    return { captures, damaged };
  }

  /** The picture goes first, so an entry never points to a picture that is not there. */
  async addCapture(profileId: string, capture: Capture, png: Uint8Array): Promise<void> {
    if (this.#deleted.has(profileId)) return;
    await this.#write(this.#capture(profileId, capture.id, "png"), png);
    await this.saveCapture(profileId, capture);
  }

  async saveCapture(profileId: string, capture: Capture): Promise<void> {
    if (this.#deleted.has(profileId)) return;
    await this.#write(this.#capture(profileId, capture.id, "json"), JSON.stringify(capture));
  }

  async readImage(profileId: string, captureId: string): Promise<Uint8Array> {
    return readFile(this.#capture(profileId, captureId, "png"));
  }

  async deleteCapture(profileId: string, captureId: string): Promise<void> {
    const files = [this.#capture(profileId, captureId, "json"), this.#capture(profileId, captureId, "png")];
    await this.#inOrder(async () => { for (const file of files) await rm(file, { force: true }); });
  }

  /** Waits for every save that has begun. */
  async finish(): Promise<void> {
    let last: unknown;
    do {
      last = this.#lastWrite;
      await last;
      await new Promise((resolve) => { setImmediate(resolve); }); // Some saves consist of several writes.
    } while (last !== this.#lastWrite);
  }

  #profile(id: string): string {
    if (!isId(id)) throw new Error(`Invalid ID: ${JSON.stringify(id)}`);
    return join(this.#root, "profiles", id);
  }

  #capture(profileId: string, id: string, kind: "json" | "png"): string {
    if (!isId(id)) throw new Error(`Invalid ID: ${JSON.stringify(id)}`);
    return join(this.#profile(profileId), "captures", `${id}.${kind}`);
  }

  /** Writes one after another, so the last save of a file is the one that stays. */
  #inOrder<T>(work: () => Promise<T>): Promise<T> {
    const next = this.#lastWrite.then(work, work);
    this.#lastWrite = next.catch(() => undefined);
    return next;
  }

  /** A power cut leaves either the old file or the new one, never half of one. */
  #write(file: string, data: string | Uint8Array): Promise<void> {
    return this.#inOrder(async () => {
      await mkdir(join(file, ".."), { recursive: true });
      const temporary = `${file}.${randomUUID()}.tmp`;
      try {
        {
          await using handle = await open(temporary, "w");
          await handle.writeFile(data);
          await handle.sync();
        }
        await rename(temporary, file);
      } catch (error) {
        await rm(temporary, { force: true });
        throw error;
      }
    });
  }
}
