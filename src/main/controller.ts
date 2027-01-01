import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { score } from "../core/score.ts";
import type { TestPicture } from "../core/test-picture.ts";
import type { Translator } from "../core/translator.ts";
import { withUserFact } from "../core/facts.ts";
import { Navigation } from "../core/navigation.ts";
import { nextFactId, Queue, type Resize } from "../core/queue.ts";
import { newProfile, newSecret, type Settings, type Store } from "../core/store.ts";
import { isKey, readAddress } from "../endpoint/address.ts";
import type { Connection } from "../endpoint/request.ts";
import { ACTIONS, perAction } from "../shared/actions.ts";
import { checkAccelerator } from "../shared/accelerator.ts";
import type { ActionReply, AppState, FolderChoice, KeyState, Problem, ShortcutState, System, TranslatorChoice } from "../shared/state.ts";
import type { ModelList, TryResult } from "../shared/tested-models.ts";
import type { AccountStatus, Action, Crop, Profile, Usage, WindowFrame } from "../shared/types.ts";

export interface Frame {
  png: Uint8Array;
  width: number;
  height: number;
}
export interface ControllerOptions {
  store: Store;
  dataFolder: string;
  grab: (crop: Crop, frame: WindowFrame | null) => Promise<Frame | null>;
  measureFrame: () => Promise<WindowFrame | null>;
  resize: Resize;
  urls: { start: (port: number, secret: string) => Promise<void>; stop: () => Promise<void> };
  now: () => number;
  system: System;
  shortcuts: {
    readonly states: Readonly<Record<Action, { accelerator?: string | null; state: ShortcutState; presses: number }>>;
    load: (keys: Settings["shortcuts"]) => void;
    set: (action: Action, accelerator: string | null) => void;
  };
  onTopPossible: boolean;
  setOnTop: (on: boolean) => Promise<"applied" | "unsupported" | "failed">;
  findClaude: (override: string | null) => Promise<string | null>;
  readAccount: (claudePath: string, configDir: string | null) => Promise<AccountStatus>;
  openLogin: (options: { claudePath: string; configDir: string | null }) => Promise<{ opened: boolean; text: string }>;
  makeClaude: (options: { claudePath: string; configDir: string | null; model: string }) => Translator;
  makeEndpoint: (options: Connection & { model: string }) => Translator;
  listModels: (connection: Connection) => Promise<ModelList>;
  testPicture: () => Promise<TestPicture>;
  keyFile: { readonly state: KeyState; load: (origin: string | null) => Promise<string | null>; save: (key: string | null, origin: string | null) => Promise<void> };
}

/** The server behind an address. */
const originOf = (address: string | null): string | null => (address === null ? null : (readAddress(address)?.origin ?? null));

/** Stands in while there is no usable account, so captures wait instead of failing. */
const unavailable: Translator = {
  translate: () => Promise.resolve({ ok: false, failure: { kind: "auth" } }),
  onUsage: () => undefined,
  refreshUsage: () => Promise.resolve(null),
  stop: () => Promise.resolve(),
};
const CHECK_AGAIN_MS = 60_000;
const LOGIN_MS = 15 * 60_000;
const QUIT_WAIT_MS = 2000;

/** What the app does, without Electron. Buttons, shortcuts and URLs all end up in `run`. */
export class Controller {
  readonly #o: ControllerOptions;
  readonly #queue: Queue;
  readonly #listeners: (() => void)[] = [];
  #settings: Settings | null = null;
  #navigation = new Navigation();
  #profiles: Profile[] = [];
  #shown: string | null = null;
  #opening = 0;
  #translator: Translator = unavailable;
  /** The login and model the translator was made with. */
  #connection: { configDir: string | null; claudePath: string; model: string; email: string } | null = null;
  #resumeWhenConnected = false;
  /** The key of the endpoint. Never part of the state, which the window sees. */
  #key: string | null = null;
  /** Until then a login may be under way in a terminal. */
  #loginUntil = 0;
  #account: AccountStatus | null = null;
  #accountChanged = false;
  #checkedAt = 0;
  #usage: Usage | null = null;
  #urlError: string | null = null;
  #onTopPossible: boolean;
  /** How the window is, while the settings say how the user wants it. */
  #onTop = false;
  #onTopFailed = false;
  /** How many windows of the system are open for the app. */
  #dialogs = 0;
  /** How the window really is, while `#onTop` is how it is when no such window is open. */
  #isRaised = false;
  #makingWay: Promise<void> | null = null;
  #arranging: Promise<unknown> = Promise.resolve();
  /** What has changes that could not be saved. */
  readonly #unsaved = new Set<"settings" | "game" | "key">();
  #settingsReset: AppState["settingsReset"] = null;
  #notDeleted: AppState["notDeleted"] = null;
  #streaming = false;
  #repeats = 0;
  #frame: WindowFrame | null = null;
  #measuring: Promise<void> | null = null;
  #tryingShortcuts = false;
  #problem: Problem | null = null;
  #lastCapture: Promise<unknown> = Promise.resolve();
  #lastCheck: Promise<unknown> = Promise.resolve();

  constructor(options: ControllerOptions) {
    this.#o = options;
    this.#onTopPossible = options.onTopPossible;
    const { store, resize, now } = options;
    this.#queue = new Queue({ store, translator: unavailable, resize, now });
    this.#queue.onChange(() => {
      const id = this.#queue.profile?.id ?? null;
      if (id !== this.#shown) {
        this.#shown = id;
        this.#navigation = new Navigation();
      }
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
      translator: this.settings.translator,
      endpoint: this.#endpointState(),
      folder: { mode: this.settings.configDir.mode, path: this.#configDir() },
      account: this.#account,
      accountChanged: this.#accountChanged,
      usage: this.#usage,
      streaming: this.#streaming,
      repeats: this.#repeats,
      frame: this.#frame,
      onTop: this.#onTop,
      onTopPossible: this.#onTopPossible,
      onTopFailed: this.#onTopFailed,
      unsaved: this.#unsaved.size > 0,
      settingsReset: this.#settingsReset,
      notDeleted: this.#notDeleted,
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
    this.#settingsReset = this.#o.store.settingsReset;
    this.#profiles = await this.#o.store.listProfiles();
    const active = this.#profiles.find((profile) => profile.id === this.settings.activeProfile) ?? this.#profiles[0];
    if (active) await this.#show(active);
    this.#o.shortcuts.load(this.settings.shortcuts);
    if (this.settings.translator === "endpoint") this.#key = await this.#o.keyFile.load(originOf(this.settings.endpoint.address));
    if (this.settings.urls.enabled) await this.#applyUrls();
  }

  /** Captures already made are still saved, but a picture that does not arrive is not waited for long. */
  async stop(): Promise<void> {
    await this.#o.urls.stop();
    await Promise.race([this.#lastCapture, new Promise((resolve) => { setTimeout(resolve, QUIT_WAIT_MS).unref(); })]);
    await this.#queue.added();
    this.#queue.close();
    await this.#translator.stop();
    await this.#o.store.finish();
  }

  async run(action: Action): Promise<ActionReply> {
    if (action !== "capture") this.#repeats = 0;
    const reply = await this.#act(action);
    if (!reply.ok) this.#problem = reply.reason;
    else if (this.#problem !== "window-closed") this.#problem = null;
    this.#changed();
    return reply;
  }

  async #act(action: Action): Promise<ActionReply> {
    switch (action) {
      case "capture": return this.#capture();
      case "previous": this.#navigation.previous(); break;
      case "next": this.#navigation.next(this.#queue.captures.length); break;
      case "redo": return this.#redo();
      case "view": await this.changeSettings({ overlay: !this.settings.overlay }); break;
    }
    return { ok: true };
  }

  /** What keeps the chosen translator from being used at all. */
  #missingTranslator(): "no-endpoint" | "no-account" | null {
    if (this.settings.translator === "endpoint") return this.#endpoint() ? null : "no-endpoint";
    return this.settings.configDir.mode === "unset" ? "no-account" : null;
  }

  /** Translates the capture on screen again. */
  async #redo(): Promise<ActionReply> {
    const reason = this.#missingTranslator();
    if (reason) return { ok: false, reason };
    const capture = this.#queue.captures[this.#navigation.index];
    if (capture) await this.#queue.redo(capture.id);
    return { ok: true };
  }

  async #capture(): Promise<ActionReply> {
    const { profile } = this.#queue;
    const missing = this.#missingTranslator();
    if (missing) return { ok: false, reason: missing };
    if (!profile) return { ok: false, reason: "no-profile" };
    if (!this.#streaming) return { ok: false, reason: "no-window" };
    // The picture is taken now, but added after those of earlier key presses.
    const grab = (): Promise<Frame | null> => this.#o.grab(profile.crop, profile.autoCrop ? this.#frame : null);
    const picture = profile.autoCrop && this.#measuring ? this.#measuring.then(grab) : grab();
    const added = this.#lastCapture.then(async (): Promise<ActionReply> => {
      const frame = await picture;
      if (!frame || this.#queue.profile?.id !== profile.id) return { ok: false, reason: "no-picture" };
      try {
        const last = this.#queue.captures.at(-1);
        const isRetry = last?.state === "failed";
        const capture = await this.#queue.add(frame.png, { width: frame.width, height: frame.height });
        this.#repeats = capture.id === last?.id && !isRetry ? this.#repeats + 1 : 0;
        return { ok: true };
      } catch {
        return { ok: false, reason: "save-failed" };
      }
    });
    this.#lastCapture = added;
    return added;
  }

  setStreaming(streaming: boolean): void {
    if (!streaming && this.#streaming) this.#problem = "window-closed";
    else if (streaming && (this.#problem === "no-window" || this.#problem === "window-closed")) this.#problem = null;
    this.#streaming = streaming;
    if (streaming) this.pictureResized();
    else this.#frame = null;
    this.#changed();
  }

  /** Another window, or another size of the same one, has another frame. */
  pictureResized(): void {
    const measuring = this.#o.measureFrame().catch(() => null).then((frame) => {
      if (this.#measuring !== measuring) return; // Measured again meanwhile.
      this.#measuring = null;
      this.#frame = this.#streaming ? frame : null;
      this.#changed();
    });
    this.#measuring = measuring;
  }

  // Queue

  pause(): void {
    this.#queue.pause("user");
  }

  resume(): void {
    if (this.#translator === unavailable) {
      this.#resumeWhenConnected = true;
      void this.checkAccount();
    } else this.#queue.resume();
  }

  async deleteCapture(captureId: string): Promise<void> {
    const index = this.#queue.captures.findIndex((capture) => capture.id === captureId);
    if (index < 0) return;
    this.#navigation.removed(index, this.#queue.captures.length - 1);
    if (await this.#delete("capture", this.#queue.remove(captureId))) return;
    const { captures } = this.#queue;
    const back = captures.findIndex((capture) => capture.id === captureId);
    if (back >= 0) this.#navigation.putBack(back, captures.length); // Unless another game was opened meanwhile.
    this.#changed();
  }

  // Profiles

  async createProfile(name: string): Promise<void> {
    this.#opening += 1;
    const opening = this.#opening;
    const profile = newProfile(randomUUID(), name);
    await this.#save("game", this.#o.store.saveProfile(profile));
    this.#profiles.push(profile);
    if (opening === this.#opening) await this.#show(profile);
  }

  async openProfile(id: string): Promise<void> {
    this.#opening += 1;
    const opening = this.#opening;
    await this.#o.store.finish(); // A fact learned just now may still be on its way to the disk.
    const profiles = await this.#o.store.listProfiles();
    if (opening !== this.#opening) return;
    this.#profiles = profiles;
    const profile = this.#profiles.find((p) => p.id === id);
    if (profile) await this.#show(profile);
  }

  async changeProfile(change: (profile: Profile) => Profile): Promise<void> {
    await this.#save("game", this.#queue.changeProfile(change));
    const { profile } = this.#queue;
    if (profile) this.#profiles = this.#profiles.map((p) => (p.id === profile.id ? profile : p));
    this.#changed();
  }

  async deleteProfile(id: string): Promise<void> {
    const wasOpen = this.#queue.profile?.id === id;
    if (wasOpen) this.#queue.close();
    const isDeleted = await this.#delete("game", this.#o.store.deleteProfile(id));
    // After a failure only the disk knows what is left of it.
    this.#profiles = isDeleted ? this.#profiles.filter((profile) => profile.id !== id) : await this.#o.store.listProfiles();
    const next = this.#profiles.find((profile) => profile.id === id) ?? this.#profiles[0];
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
    const opened = await this.#queue.open(profile);
    if (opened && this.settings.activeProfile !== profile.id) await this.changeSettings({ activeProfile: profile.id });
  }

  // Saving

  /** A full disk stops nothing else: the change is used, and the window says that it is not saved. */
  async #save(what: "settings" | "game" | "key", saving: Promise<void>): Promise<void> {
    try {
      await saving;
      this.#unsaved.delete(what);
    } catch (error) {
      console.error(`The ${what} could not be saved:`, error);
      this.#unsaved.add(what);
    }
    this.#changed();
  }

  async saveAgain(): Promise<void> {
    if (this.#unsaved.has("game")) {
      if (this.#queue.profile) await this.changeProfile((profile) => profile);
      else this.#unsaved.delete("game"); // It was deleted meanwhile.
    }
    if (this.#unsaved.has("settings")) await this.changeSettings({});
    if (this.#unsaved.has("key")) await this.#reconnect(this.#saveKey());
  }

  #saveKey(): Promise<void> {
    return this.#save("key", this.#o.keyFile.save(this.#key, originOf(this.settings.endpoint.address)));
  }

  /** False when it is still on the disk. The window says so. */
  async #delete(what: "capture" | "game", deleting: Promise<void>): Promise<boolean> {
    this.#notDeleted = null;
    try {
      await deleting;
    } catch (error) {
      console.error(`The ${what} could not be deleted:`, error);
      this.#notDeleted = what;
    }
    this.#changed();
    return this.#notDeleted === null;
  }

  notDeletedSeen(): void {
    this.#notDeleted = null;
    this.#changed();
  }

  settingsResetSeen(): void {
    this.#settingsReset = null;
    this.#changed();
  }

  // Settings and account

  async changeSettings(change: Partial<Settings>): Promise<void> {
    const before = this.settings;
    const after = { ...before, ...change };
    this.#settings = after;
    this.#changed();
    await this.#save("settings", this.#o.store.saveSettings(after));
    // Not compared with the current settings: another change made during the save starts its own check.
    if (after.translator === "claude" && (after.model !== before.model || after.claudePath !== before.claudePath)) {
      await this.#disconnect();
      await this.checkAccount();
    }
  }

  async setShortcut(action: Action, accelerator: string | null): Promise<void> {
    if (accelerator !== null) {
      const others = Object.entries(this.settings.shortcuts).flatMap(([name, key]) => (name === action || key === null ? [] : [key]));
      if (!checkAccelerator(accelerator, this.#o.system, others).ok) return;
    }
    this.#o.shortcuts.set(action, accelerator);
    await this.changeSettings({ shortcuts: { ...this.settings.shortcuts, [action]: accelerator } });
  }

  setTryingShortcuts(on: boolean): void {
    this.#tryingShortcuts = on;
  }

  /** With the shortcut settings in front the user is trying shortcuts out, which should not send captures to Claude. */
  async shortcutPressed(action: Action, windowHasFocus: boolean): Promise<void> {
    if (!(this.#tryingShortcuts && windowHasFocus)) await this.run(action);
  }

  /** The system can have other keys than the ones saved here, such as after a change in its own settings. */
  async shortcutKeysFound(keys: Settings["shortcuts"]): Promise<void> {
    const { shortcuts } = this.settings;
    if (ACTIONS.every((action) => keys[action] === shortcuts[action])) return;
    await this.changeSettings({ shortcuts: keys });
  }

  shortcutsChanged(): void {
    this.#changed();
  }

  #shortcutStates(): AppState["shortcuts"] {
    const { shortcuts } = this.settings;
    const { states } = this.#o.shortcuts;
    const of = (action: Action): AppState["shortcuts"][Action] => ({ accelerator: shortcuts[action], ...states[action] });
    return perAction(of);
  }

  async setOnTop(on: boolean): Promise<void> {
    if (this.#dialogs > 0) { // Applied once they are closed.
      this.#onTop = on;
      this.#onTopFailed = false;
      await this.changeSettings({ onTop: on });
      return;
    }
    const outcome = await this.#arrange(on);
    this.#onTopFailed = outcome === "failed";
    if (outcome === "unsupported") this.#onTopPossible = false;
    if (outcome !== "failed") this.#onTop = on && outcome === "applied";
    // What the user wants is kept after a failure, so the next start tries it again.
    await this.changeSettings({ onTop: on && outcome !== "unsupported" });
  }

  /** One after another, so the last one counts. */
  #arrange(on: boolean): Promise<"applied" | "unsupported" | "failed"> {
    const next = this.#arranging.then(async () => {
      const outcome = await this.#o.setOnTop(on);
      if (outcome === "applied") this.#isRaised = on;
      return outcome;
    });
    this.#arranging = next.catch(() => undefined);
    return next;
  }

  async #makeWay(): Promise<void> {
    await this.#arranging;
    if (this.#isRaised) await this.#arrange(false);
  }

  /**
   * Runs something that can open a window of the system. On Wayland such a window does not know that it belongs to the app, and
   * would open behind it while the app is on top.
   */
  async behindDialog<T>(show: () => Promise<T>): Promise<T> {
    if (!this.#o.system.wayland) return show();
    this.#dialogs += 1;
    try {
      // Several at once wait for the same step.
      this.#makingWay ??= this.#makeWay().finally(() => { this.#makingWay = null; });
      await this.#makingWay;
      return await show();
    } finally {
      this.#dialogs -= 1;
      if (this.#dialogs === 0 && this.#onTop) {
        const outcome = await this.#arrange(true);
        this.#onTop = outcome === "applied";
        this.#onTopFailed = outcome === "failed";
        this.#changed();
      }
    }
  }

  /** The user gives up on a change that failed. */
  async leaveOnTop(): Promise<void> {
    this.#onTopFailed = false;
    await this.changeSettings({ onTop: this.#onTop });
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

  async setTranslator(translator: TranslatorChoice): Promise<void> {
    if (translator === this.settings.translator) return;
    if (translator === "endpoint") this.#key = await this.#o.keyFile.load(originOf(this.settings.endpoint.address));
    await this.#reconnect(this.changeSettings({ translator }));
  }

  /** An empty text removes the address or the model. An address that makes no sense changes nothing. */
  async setEndpoint(change: { address?: string; model?: string }): Promise<void> {
    const before = this.settings.endpoint;
    const read = change.address ? readAddress(change.address) : null;
    if (change.address && !read) return;
    const endpoint = {
      address: change.address === undefined ? before.address : (read?.address ?? null),
      model: change.model === undefined ? before.model : (change.model === "" ? null : change.model),
    };
    // The key was meant for the old server. Forgotten before anything can be sent to the new one.
    const origin = originOf(endpoint.address);
    const isOther = originOf(before.address) !== origin;
    if (before.address !== null && isOther) this.#key = null;
    const saved = this.changeSettings({ endpoint });
    await this.#reconnect(isOther ? Promise.all([saved, this.#saveKey()]) : saved);
  }

  async setEndpointKey(text: string | null): Promise<void> {
    const key = text?.trim() ?? null;
    if (key !== null && !isKey(key)) return;
    this.#key = key;
    await this.#reconnect(this.#saveKey());
  }

  async models(): Promise<ModelList> {
    const { address } = this.settings.endpoint;
    if (address === null) return { ok: false, message: "Enter the address first." };
    const list = await this.#o.listModels({ address, key: this.#key });
    if (list.ok && list.address !== address && this.settings.endpoint.address === address) await this.setEndpoint({ address: list.address });
    return list;
  }

  /** Waits its turn behind a capture under way. Changes nothing, whatever comes back. */
  async testModel(): Promise<TryResult> {
    const translator = this.#translator;
    if (this.settings.translator !== "endpoint" || translator === unavailable) return { ok: false, message: "Set up the endpoint first." };
    const { png, truth, context } = await this.#o.testPicture();
    const size = { width: truth.width, height: truth.height };
    let started = this.#o.now();
    const outcome = await translator.translate({ png, ...size, original: size, context, onStart: () => { started = this.#o.now(); } });
    if (outcome.ok) {
      const { texts, read, placed } = score(outcome.result, truth);
      return { ok: true, texts, read, placed, seconds: (this.#o.now() - started) / 1000 };
    }
    const { failure } = outcome;
    if (failure.kind === "timeout") return { ok: false, message: "No answer came in time." };
    return { ok: false, message: "message" in failure && failure.message !== undefined ? failure.message : "The answer could not be read." };
  }

  /** What is needed to translate, or null while something is missing. */
  #endpoint(): (Connection & { model: string }) | null {
    const { address, model } = this.settings.endpoint;
    return address === null || model === null || this.#o.keyFile.state === "lost" ? null : { address, model, key: this.#key };
  }

  #endpointState(): AppState["endpoint"] {
    const { address, model } = this.settings.endpoint;
    const read = address === null ? null : readAddress(address);
    return { address, model, host: read?.host ?? null, isOpen: read?.isOpen ?? false, key: this.#o.keyFile.state };
  }

  /** After a change of the translator. Whatever made the old one wait says nothing about the new one. */
  async #reconnect(saved: Promise<unknown>): Promise<void> {
    const { status } = this.#queue;
    if (status.state === "paused" && status.reason === "limit") this.#queue.pause("auth");
    await this.#disconnect();
    await saved;
    await this.checkAccount();
    this.#changed();
  }

  async chooseFolder(choice: FolderChoice): Promise<void> {
    this.#queue.pause("auth");
    this.#account = null;
    this.#usage = null;
    // Changed before anything is waited for, so a check that is under way notices.
    const saved = this.changeSettings({ configDir: choice, confirmedAccount: null });
    await this.#disconnect();
    await saved;
    await this.checkAccount();
  }

  /** Opens a terminal to log in. The user asked for it, so whichever account appears next is the chosen one. */
  async login(): Promise<{ opened: boolean; text: string } | null> {
    if (this.settings.configDir.mode === "unset") return null;
    const claudePath = await this.#o.findClaude(this.settings.claudePath);
    if (!claudePath) return null;
    this.#loginUntil = this.#o.now() + LOGIN_MS;
    // The running process still holds the old login, so captures wait for the next check.
    await this.#disconnect();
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
    if (this.settings.translator === "endpoint") return; // Only a request shows whether it works.
    const isLoggingIn = this.#o.now() < this.#loginUntil;
    if (!isLoggingIn && this.#account?.state === "ready" && this.#o.now() - this.#checkedAt < CHECK_AGAIN_MS) return;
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

  /** Connects the endpoint. Nothing is sent before there is something to translate. */
  #checkEndpoint(): void {
    if (this.#translator !== unavailable) return;
    const endpoint = this.#endpoint();
    if (!endpoint) {
      if (this.#queue.status.state !== "paused") this.#queue.pause("auth");
      return;
    }
    this.#connect(this.#o.makeEndpoint(endpoint));
    this.#resumeIfHeld();
  }

  /** Goes on after a pause that was about the connection. */
  #resumeIfHeld(): void {
    const { status } = this.#queue;
    const isHeld = status.state === "paused" && (status.reason === "auth" || status.reason === "account");
    if (isHeld || this.#resumeWhenConnected) this.#queue.resume();
    this.#resumeWhenConnected = false;
    this.#changed();
  }

  async #check(): Promise<void> {
    if (this.settings.translator === "endpoint") { this.#checkEndpoint(); return; }
    if (this.settings.configDir.mode === "unset") return;
    const begun = this.settings;
    const { model } = begun;
    const configDir = this.#configDir();
    const claudePath = await this.#o.findClaude(begun.claudePath);
    const account: AccountStatus = claudePath ? await this.#o.readAccount(claudePath, configDir) : { state: "noClaude" };
    const isOutdated = (): boolean => this.settings.translator !== "claude" || begun.configDir !== this.settings.configDir || begun.claudePath !== this.settings.claudePath || model !== this.settings.model;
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
    // The account that appears after "Log in" is the one the user chose, also if the window had the focus in between.
    const isNew = this.settings.confirmedAccount !== null && this.settings.confirmedAccount !== email;
    this.#accountChanged = isNew && this.#o.now() >= this.#loginUntil;
    if (this.#accountChanged) {
      this.#queue.pause("account");
      await this.#disconnect();
      return;
    }
    if (isNew) this.#loginUntil = 0;
    if (this.settings.confirmedAccount !== email) await this.changeSettings({ confirmedAccount: email });
    if (isOutdated()) return;
    const old = this.#connection;
    const isOtherLogin = old !== null && (old.email !== email || old.configDir !== configDir);
    const isHeld = (): boolean => {
      const { status } = this.#queue;
      return status.state === "paused" && (status.reason === "auth" || status.reason === "account" || (isOtherLogin && status.reason === "limit"));
    };
    // After a failed login the running process may still hold the old one, so it is replaced as well.
    if (this.#translator === unavailable || isHeld() || isOtherLogin || old?.claudePath !== claudePath || old.model !== model) {
      await this.#disconnect();
      if (isOutdated()) return;
      if (isOtherLogin) this.#usage = null;
      this.#connection = { configDir, claudePath, model, email };
      this.#connect(this.#o.makeClaude({ claudePath, configDir, model }));
    }
    if (isHeld()) this.#queue.resume();
    this.#resumeIfHeld();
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
    // A capture under way goes back to waiting, and must not be tried without an account.
    if (this.#queue.status.state !== "paused") this.#queue.pause("auth");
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
