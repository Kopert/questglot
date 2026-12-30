import { randomUUID } from "node:crypto";
import { join } from "node:path";
import type { Translator } from "../claude/translator.ts";
import { withUserFact } from "../core/facts.ts";
import { Navigation } from "../core/navigation.ts";
import { nextFactId, Queue, type Resize } from "../core/queue.ts";
import { newProfile, newSecret, type Settings, type Store } from "../core/store.ts";
import { checkAccelerator } from "../shared/accelerator.ts";
import type { ActionReply, AppState, FolderChoice, Problem, ShortcutState, System } from "../shared/state.ts";
import type { AccountStatus, Action, Crop, Profile, Usage } from "../shared/types.ts";

export interface Frame {
  png: Uint8Array;
  width: number;
  height: number;
}
export interface ControllerOptions {
  store: Store;
  dataFolder: string;
  grab: (crop: Crop) => Promise<Frame | null>;
  resize: Resize;
  urls: { start: (port: number, secret: string) => Promise<void>; stop: () => Promise<void> };
  now: () => number;
  system: System;
  shortcuts: {
    readonly states: Readonly<Record<Action, ShortcutState>>;
    load: (keys: Settings["shortcuts"]) => void;
    set: (action: Action, accelerator: string | null) => void;
  };
  onTopPossible: boolean;
  setOnTop: (on: boolean) => Promise<"applied" | "unsupported">;
  findClaude: (override: string | null) => Promise<string | null>;
  readAccount: (claudePath: string, configDir: string | null) => Promise<AccountStatus>;
  openLogin: (options: { claudePath: string; configDir: string | null }) => Promise<{ opened: boolean; text: string }>;
  makeTranslator: (options: { claudePath: string; configDir: string | null; model: string }) => Translator;
}

/** Stands in while there is no usable account, so captures wait instead of failing. */
const unavailable: Translator = {
  translate: () => Promise.resolve({ ok: false, failure: { kind: "auth" } }),
  onUsage: () => undefined,
  refreshUsage: () => Promise.resolve(null),
  stop: () => Promise.resolve(),
};
const CHECK_AGAIN_MS = 60_000;

/** What the app does, without Electron. Buttons, shortcuts and URLs all end up in `run`. */
export class Controller {
  readonly #o: ControllerOptions;
  readonly #queue: Queue;
  readonly #listeners: (() => void)[] = [];
  #settings: Settings | null = null;
  #navigation = new Navigation();
  #profiles: Profile[] = [];
  #translator: Translator = unavailable;
  #account: AccountStatus | null = null;
  #accountChanged = false;
  #checkedAt = 0;
  #usage: Usage | null = null;
  #urlError: string | null = null;
  #onTopPossible: boolean;
  #streaming = false;
  #problem: Problem | null = null;
  #lastCapture: Promise<unknown> = Promise.resolve();
  #lastCheck: Promise<unknown> = Promise.resolve();

  constructor(options: ControllerOptions) {
    this.#o = options;
    this.#onTopPossible = options.onTopPossible;
    const { store, resize, now } = options;
    this.#queue = new Queue({ store, translator: unavailable, resize, now });
    this.#queue.onChange(() => {
      if (this.#queue.captures.length > this.#navigation.count) this.#navigation.added(this.#queue.captures.length);
      this.#changed();
    });
  }

  get settings(): Settings {
    if (!this.#settings) throw new Error("The app has not started yet");
    return this.#settings;
  }

  get state(): AppState {
    const { captures, profile, damaged, status } = this.#queue;
    const { index } = this.#navigation;
    return {
      profile, damaged, index, queue: status,
      profiles: this.#profiles.map(({ id, name }) => ({ id, name })),
      capture: captures[index] ?? null,
      count: captures.length,
      waiting: captures.filter((capture) => capture.state === "waiting" || capture.state === "translating").length,
      overlay: this.settings.overlay,
      folder: { mode: this.settings.configDir.mode, path: this.#configDir() },
      account: this.#account,
      accountChanged: this.#accountChanged,
      usage: this.#usage,
      streaming: this.#streaming,
      onTop: this.settings.onTop,
      onTopPossible: this.#onTopPossible,
      shortcuts: this.#shortcutStates(),
      model: this.settings.model,
      claudePath: this.settings.claudePath,
      system: this.#o.system,
      urls: { ...this.settings.urls, error: this.#urlError },
      problem: this.#problem,
    };
  }

  onChange(listener: () => void): void {
    this.#listeners.push(listener);
  }

  async start(): Promise<void> {
    await this.load();
    await this.checkAccount();
  }

  /** Reads settings, profiles and history. Claude Code is not touched. */
  async load(): Promise<void> {
    this.#settings = await this.#o.store.loadSettings();
    this.#profiles = await this.#o.store.listProfiles();
    const active = this.#profiles.find((profile) => profile.id === this.settings.activeProfile) ?? this.#profiles[0];
    if (active) await this.#show(active);
    this.#o.shortcuts.load(this.settings.shortcuts);
    if (this.settings.urls.enabled) await this.#applyUrls();
  }

  async stop(): Promise<void> {
    this.#queue.close();
    await this.#o.urls.stop();
    await this.#translator.stop();
    await this.#o.store.finish();
  }

  async run(action: Action): Promise<ActionReply> {
    const reply = await this.#act(action);
    this.#problem = reply.ok ? null : reply.reason;
    this.#changed();
    return reply;
  }

  async #act(action: Action): Promise<ActionReply> {
    switch (action) {
      case "capture": return this.#capture();
      case "previous": this.#navigation.previous(); break;
      case "next": this.#navigation.next(this.#queue.captures.length); break;
      case "view": await this.changeSettings({ overlay: !this.settings.overlay }); break;
    }
    return { ok: true };
  }

  async #capture(): Promise<ActionReply> {
    const { profile } = this.#queue;
    if (this.settings.configDir.mode === "unset") return { ok: false, reason: "no-account" };
    if (!profile) return { ok: false, reason: "no-profile" };
    if (!this.#streaming) return { ok: false, reason: "no-window" };
    // The picture is taken now, but added after those of earlier key presses.
    const picture = this.#o.grab(profile.crop);
    const added = this.#lastCapture.then(async (): Promise<ActionReply> => {
      const frame = await picture;
      if (!frame || this.#queue.profile?.id !== profile.id) return { ok: false, reason: "no-picture" };
      try {
        await this.#queue.add(frame.png, { width: frame.width, height: frame.height });
        return { ok: true };
      } catch {
        return { ok: false, reason: "save-failed" };
      }
    });
    this.#lastCapture = added;
    return added;
  }

  setStreaming(streaming: boolean): void {
    this.#streaming = streaming;
    if (streaming && this.#problem === "no-window") this.#problem = null;
    this.#changed();
  }

  // Queue

  pause(): void {
    this.#queue.pause("user");
  }

  resume(): void {
    if (this.#translator === unavailable) void this.checkAccount();
    else this.#queue.resume();
  }

  async retry(captureId: string): Promise<void> {
    await this.#queue.retry(captureId);
  }

  async deleteCapture(captureId: string): Promise<void> {
    const index = this.#queue.captures.findIndex((capture) => capture.id === captureId);
    if (index < 0) return;
    this.#navigation.removed(index, this.#queue.captures.length - 1);
    await this.#queue.remove(captureId);
  }

  // Profiles

  async createProfile(name: string): Promise<void> {
    const profile = newProfile(randomUUID(), name);
    await this.#o.store.saveProfile(profile);
    this.#profiles.push(profile);
    await this.#show(profile);
  }

  async openProfile(id: string): Promise<void> {
    this.#profiles = await this.#o.store.listProfiles();
    const profile = this.#profiles.find((p) => p.id === id);
    if (profile) await this.#show(profile);
  }

  async changeProfile(change: (profile: Profile) => Profile): Promise<void> {
    await this.#queue.changeProfile(change);
    const { profile } = this.#queue;
    if (profile) this.#profiles = this.#profiles.map((p) => (p.id === profile.id ? profile : p));
    this.#changed();
  }

  async deleteProfile(id: string): Promise<void> {
    const wasOpen = this.#queue.profile?.id === id;
    if (wasOpen) {
      this.#navigation = new Navigation();
      this.#queue.close();
    }
    await this.#o.store.deleteProfile(id);
    this.#profiles = this.#profiles.filter((profile) => profile.id !== id);
    const [next] = this.#profiles;
    if (wasOpen && next) await this.openProfile(next.id);
    this.#changed();
  }

  /** Adds a fact when `id` is null. A fact that does not fit is not saved; the window explains this beforehand. */
  async saveFact(id: string | null, text: string): Promise<void> {
    await this.changeProfile((profile) => {
      const facts = withUserFact(profile.facts, { id: id ?? nextFactId(profile)(), text });
      return facts ? { ...profile, facts } : profile;
    });
  }

  async deleteFact(id: string): Promise<void> {
    await this.changeProfile((profile) => ({ ...profile, facts: profile.facts.filter((fact) => fact.id !== id) }));
  }

  async #show(profile: Profile): Promise<void> {
    this.#navigation = new Navigation();
    await this.#queue.open(profile);
    if (this.settings.activeProfile !== profile.id) await this.changeSettings({ activeProfile: profile.id });
  }

  // Settings and account

  async changeSettings(change: Partial<Settings>): Promise<void> {
    const before = this.settings;
    const after = { ...before, ...change };
    this.#settings = after;
    this.#changed();
    await this.#o.store.saveSettings(after);
    // Not compared with the current settings: another change made during the save starts its own check.
    if (after.model !== before.model || after.claudePath !== before.claudePath) {
      await this.#disconnect();
      await this.checkAccount();
    }
  }

  async setShortcut(action: Action, accelerator: string | null): Promise<void> {
    if (accelerator !== null) {
      const others = Object.entries(this.settings.shortcuts).flatMap(([name, key]) => (name === action || key === null ? [] : [key]));
      if (!checkAccelerator(accelerator, this.#o.system.platform, this.#o.system.wayland, others).ok) return;
    }
    this.#o.shortcuts.set(action, accelerator);
    await this.changeSettings({ shortcuts: { ...this.settings.shortcuts, [action]: accelerator } });
  }

  shortcutsChanged(): void {
    this.#changed();
  }

  #shortcutStates(): AppState["shortcuts"] {
    const { shortcuts } = this.settings;
    const { states } = this.#o.shortcuts;
    const of = (action: Action): AppState["shortcuts"][Action] => ({ accelerator: shortcuts[action], state: states[action] });
    return { capture: of("capture"), previous: of("previous"), next: of("next"), view: of("view") };
  }

  async setOnTop(on: boolean): Promise<void> {
    const applied = await this.#o.setOnTop(on) === "applied";
    if (!applied) this.#onTopPossible = false;
    await this.changeSettings({ onTop: on && applied });
  }

  /** The window is on screen, so what was set for it last time can be applied. */
  async windowReady(): Promise<void> {
    if (this.settings.onTop) await this.setOnTop(true);
  }

  /** `secret: "new"` replaces the secret, so URLs handed out before stop working. */
  async changeUrls(change: { enabled?: boolean; port?: number; secret?: "new" }): Promise<void> {
    const { enabled, port, secret } = this.settings.urls;
    await this.changeSettings({ urls: { enabled: change.enabled ?? enabled, port: change.port ?? port, secret: change.secret ? newSecret() : secret } });
    await this.#applyUrls();
  }

  async #applyUrls(): Promise<void> {
    const { enabled, port, secret } = this.settings.urls;
    this.#urlError = null;
    try {
      if (enabled) await this.#o.urls.start(port, secret);
      else await this.#o.urls.stop();
    } catch (error) {
      this.#urlError = error instanceof Error ? error.message : String(error);
    }
    this.#changed();
  }

  async chooseFolder(choice: FolderChoice): Promise<void> {
    this.#queue.pause("auth");
    await this.#disconnect();
    this.#account = null;
    this.#usage = null;
    await this.changeSettings({ configDir: choice, confirmedAccount: null });
    await this.checkAccount();
  }

  /** Opens a terminal to log in. The user asked for it, so whichever account appears next is the chosen one. */
  async login(): Promise<{ opened: boolean; text: string } | null> {
    if (this.settings.configDir.mode === "unset") return null;
    const claudePath = await this.#o.findClaude(this.settings.claudePath);
    if (!claudePath) return null;
    await this.changeSettings({ confirmedAccount: null });
    return this.#o.openLogin({ claudePath, configDir: this.#configDir() });
  }

  async confirmAccount(): Promise<void> {
    if (this.#account?.state !== "ready") return;
    await this.changeSettings({ confirmedAccount: this.#account.email ?? "unknown" });
    await this.checkAccount();
  }

  /** Called whenever the app gets the focus. Another check soon after a good one is skipped. */
  async checkAccountAfterFocus(): Promise<void> {
    if (this.#account?.state === "ready" && this.#o.now() - this.#checkedAt < CHECK_AGAIN_MS) return;
    await this.checkAccount();
  }

  checkAccount(): Promise<void> {
    const next = this.#lastCheck.then(() => this.#check());
    this.#lastCheck = next.catch(() => undefined);
    return next;
  }

  async refreshUsage(): Promise<void> {
    await this.#lastCheck; // It may be about to connect.
    await this.#translator.refreshUsage();
  }

  async #check(): Promise<void> {
    if (this.settings.configDir.mode === "unset") return;
    const begun = this.settings;
    const { model } = begun;
    const configDir = this.#configDir();
    const claudePath = await this.#o.findClaude(begun.claudePath);
    const account: AccountStatus = claudePath ? await this.#o.readAccount(claudePath, configDir) : { state: "noClaude" };
    const isOutdated = (): boolean => begun.configDir !== this.settings.configDir || begun.claudePath !== this.settings.claudePath || model !== this.settings.model;
    if (isOutdated()) return; // Changed meanwhile; that change starts its own check.
    this.#account = account;
    this.#checkedAt = this.#o.now();
    if (account.state !== "ready" || !claudePath) {
      this.#accountChanged = false;
      this.#queue.pause("auth");
      await this.#disconnect();
      return;
    }
    const email = account.email ?? "unknown";
    this.#accountChanged = this.settings.confirmedAccount !== null && this.settings.confirmedAccount !== email;
    if (this.#accountChanged) {
      this.#queue.pause("account");
      await this.#disconnect();
      return;
    }
    if (this.settings.confirmedAccount === null) await this.changeSettings({ confirmedAccount: email });
    if (isOutdated()) return;
    const { status } = this.#queue;
    const held = status.state === "paused" && (status.reason === "auth" || status.reason === "account");
    // After a failed login the running process may still hold the old one, so it is replaced as well.
    if (this.#translator === unavailable || held) {
      await this.#disconnect();
      this.#connect(this.#o.makeTranslator({ claudePath, configDir, model }));
    }
    if (held) this.#queue.resume();
    this.#changed();
  }

  #connect(translator: Translator): void {
    translator.onUsage((usage) => {
      this.#usage = usage;
      this.#changed();
    });
    this.#translator = translator;
    this.#queue.useTranslator(translator);
  }

  async #disconnect(): Promise<void> {
    const old = this.#translator;
    this.#translator = unavailable;
    this.#queue.useTranslator(unavailable);
    await old.stop();
  }

  #configDir(): string | null {
    const choice = this.settings.configDir;
    if (choice.mode === "folder") return choice.path;
    return choice.mode === "own" ? join(this.#o.dataFolder, "claude") : null;
  }

  #changed(): void {
    for (const listener of this.#listeners) listener();
  }
}
