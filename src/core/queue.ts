import { createHash } from "node:crypto";
import type { Capture, Failure, Profile } from "../shared/types.ts";
import { buildContext, storyLine } from "./context.ts";
import { applyFactChanges } from "./facts.ts";
import { fitForClaude, type Size } from "./image-size.ts";
import type { Store } from "./store.ts";
import type { Outcome, Translator } from "./translator.ts";

export type PauseReason = "limit" | "auth" | "account" | "restart" | "user";
export type QueueStatus =
  | { state: "running" | "idle" }
  | { state: "paused"; reason: PauseReason; resumesAt: number | null; message: string | null };
export type Resize = (png: Uint8Array, to: Size) => Promise<Uint8Array>;

/** One opened profile. Answers that arrive after another profile was opened find that theirs is no longer current. */
interface Session {
  profile: Profile;
  captures: Capture[];
  damaged: number;
}

const RECHECK_MS = 60_000;
const RETRIED: readonly Failure["kind"][] = ["process", "timeout", "malformed"];

function nextId(now: number, last: string | undefined): string {
  const [time = "0", number = "0"] = last?.split("-") ?? [];
  // A clock that goes back must not put a new capture before older ones.
  const stamp = Math.max(now, Number(time));
  const sequence = stamp === Number(time) ? Number(number) + 1 : 0;
  return `${String(stamp).padStart(14, "0")}-${String(sequence).padStart(4, "0")}`;
}

export function nextFactId(profile: Profile): () => string {
  let highest = Math.max(0, ...profile.facts.map((fact) => Number(/^f(\d+)$/.exec(fact.id)?.[1] ?? 0)));
  return () => {
    highest += 1;
    return `f${String(highest)}`;
  };
}

/** Saves every capture first, then translates them one at a time and in order. */
export class Queue {
  readonly #store: Store;
  readonly #resize: Resize;
  readonly #now: () => number;
  readonly #listeners: (() => void)[] = [];
  #translator: Translator;
  #session: Session | null = null;
  #paused: { reason: PauseReason; resumesAt: number | null; message: string | null } | null = null;
  #timer: NodeJS.Timeout | undefined;
  #working = false;
  #opening = 0;
  #adding: Promise<unknown> = Promise.resolve();

  constructor(options: { store: Store; translator: Translator; resize: Resize; now: () => number }) {
    this.#store = options.store;
    this.#translator = options.translator;
    this.#resize = options.resize;
    this.#now = options.now;
  }

  get profile(): Profile | null {
    return this.#session?.profile ?? null;
  }

  get captures(): readonly Capture[] {
    return this.#session?.captures ?? [];
  }

  get damaged(): number {
    return this.#session?.damaged ?? 0;
  }

  get status(): QueueStatus {
    if (this.#paused) return { state: "paused", ...this.#paused };
    return { state: this.#working ? "running" : "idle" };
  }

  onChange(listener: () => void): void {
    this.#listeners.push(listener);
  }

  /** Shows another profile. Captures it left unfinished wait until the user resumes. False when a later choice replaced this one. */
  async open(profile: Profile): Promise<boolean> {
    this.#opening += 1;
    const opening = this.#opening;
    const { captures, damaged } = await this.#store.loadCaptures(profile.id);
    if (opening !== this.#opening) return false;
    this.#session = { profile, captures, damaged: damaged.length };
    if (this.#paused?.reason === "restart") this.#paused = null;
    if (!this.#paused && captures.some((capture) => capture.state === "waiting")) this.#paused = { reason: "restart", resumesAt: null, message: null };
    this.#changed();
    return true;
  }

  close(): void {
    this.#opening += 1;
    this.#session = null;
    this.#changed();
  }

  add(png: Uint8Array, size: Size): Promise<Capture> {
    const session = this.#current();
    const added = this.#adding.then(async () => {
      const hash = createHash("sha256").update(png).digest("hex");
      const last = session.captures.at(-1);
      if (last?.hash === hash) {
        if (last.state === "failed") await this.#redo(session, last.id);
        return last;
      }
      const now = this.#now();
      const capture: Capture = {
        id: nextId(now, last?.id), takenAt: now, width: size.width, height: size.height, hash,
        state: "waiting", result: null, failure: null, updated: false,
      };
      await this.#store.addCapture(session.profile.id, capture, png);
      session.captures.push(capture);
      this.#changed();
      void this.#work();
      return capture;
    });
    this.#adding = added.catch(() => undefined);
    return added;
  }

  /** Waits until the captures handed over so far are saved. */
  async added(): Promise<void> {
    await this.#adding;
  }

  /** Translates a capture again. Its old translation stays until there is a new one. */
  redo(captureId: string): Promise<void> {
    return this.#redo(this.#current(), captureId);
  }

  async remove(captureId: string): Promise<void> {
    const session = this.#current();
    const capture = session.captures.find((c) => c.id === captureId);
    if (!capture) return;
    session.captures = session.captures.filter((c) => c !== capture);
    this.#changed();
    try {
      await this.#store.deleteCapture(session.profile.id, captureId);
    } catch (error) {
      this.#putBack(session, capture);
      throw error;
    }
  }

  /** It is still on the disk. A translation that was under way may have ended without it. */
  #putBack(session: Session, capture: Capture): void {
    const back: Capture = capture.state === "translating" ? { ...capture, state: "waiting" } : capture;
    session.captures = [...session.captures, back].toSorted((a, b) => (a.id < b.id ? -1 : 1));
    this.#changed();
    void this.#work();
  }

  async changeProfile(change: (profile: Profile) => Profile): Promise<void> {
    const session = this.#current();
    session.profile = change(session.profile);
    this.#changed();
    await this.#store.saveProfile(session.profile);
  }

  /** Continues with another translator. A capture the old one was working on is translated again. */
  useTranslator(translator: Translator): void {
    this.#translator = translator;
  }

  pause(reason: "account" | "auth" | "user"): void {
    this.#pause(reason, null);
  }

  resume(): void {
    clearTimeout(this.#timer);
    this.#paused = null;
    this.#changed();
    void this.#work();
  }

  #current(): Session {
    if (!this.#session) throw new Error("No game profile is open");
    return this.#session;
  }

  #changed(): void {
    for (const listener of this.#listeners) listener();
  }

  #pause(reason: PauseReason, resumesAt: number | null, message: string | null = null): void {
    clearTimeout(this.#timer);
    this.#paused = { reason, resumesAt, message };
    if (resumesAt !== null) this.#waitUntil(resumesAt);
    this.#changed();
  }

  /** Looks at the clock now and then, because one long timer would run late after the computer slept. */
  #waitUntil(time: number): void {
    const left = time - this.#now();
    if (left <= 0) this.resume();
    else this.#timer = setTimeout(() => { this.#waitUntil(time); }, Math.min(left, RECHECK_MS));
  }

  async #redo(session: Session, captureId: string): Promise<void> {
    const capture = session.captures.find((c) => c.id === captureId);
    if (capture?.state !== "failed" && capture?.state !== "done") return;
    await this.#save(session, { ...capture, state: "waiting", failure: null });
    void this.#work();
  }

  /** Replaces a capture and saves it, unless it was deleted or its profile closed in the meantime. */
  async #save(session: Session, capture: Capture): Promise<void> {
    const index = session.captures.findIndex((c) => c.id === capture.id);
    if (index < 0 || session !== this.#session) return;
    session.captures[index] = capture;
    this.#changed();
    await this.#store.saveCapture(session.profile.id, capture);
  }

  async #work(): Promise<void> {
    if (this.#working) return;
    this.#working = true;
    try {
      for (;;) {
        const session = this.#session;
        const capture = session?.captures.find((c) => c.state === "waiting");
        if (this.#paused || !session || !capture) break;
        await this.#process(session, capture);
      }
    } finally {
      this.#working = false;
      this.#changed();
    }
  }

  async #process(session: Session, capture: Capture): Promise<void> {
    try {
      await this.#save(session, { ...capture, state: "translating", failure: null });
      const translator = this.#translator;
      const lastLine = this.#before(session, capture).findLast((c) => storyLine(c) !== null)?.id;
      let outcome = await this.#translate(session, capture, translator);
      const isCurrent = (): boolean => session === this.#session && translator === this.#translator;
      if (!outcome.ok && RETRIED.includes(outcome.failure.kind) && isCurrent()) {
        outcome = await this.#translate(session, capture, translator);
      }
      if (session !== this.#session) return;
      if (outcome.ok) await this.#finish(session, capture, outcome, lastLine);
      else if (!isCurrent()) await this.#save(session, { ...capture, state: "waiting" });
      else await this.#fail(session, capture, outcome.failure);
    } catch (error) {
      // Such as a full disk or a missing picture. The capture must leave the queue, or it would be tried forever.
      const failure: Failure = { kind: "process", message: error instanceof Error ? error.message : String(error) };
      await this.#giveUp(session, capture, failure).catch(() => undefined);
    }
  }

  async #translate(session: Session, capture: Capture, translator: Translator): Promise<Outcome> {
    const original = { width: capture.width, height: capture.height };
    const fitted = fitForClaude(capture.width, capture.height);
    let png = await this.#store.readImage(session.profile.id, capture.id);
    if (fitted.width !== original.width || fitted.height !== original.height) png = await this.#resize(png, fitted);
    return translator.translate({ png, ...fitted, original, context: buildContext(session.profile, this.#before(session, capture)) });
  }

  #before(session: Session, capture: Capture): Capture[] {
    return session.captures.slice(0, Math.max(session.captures.findIndex((c) => c.id === capture.id), 0));
  }

  async #finish(session: Session, capture: Capture, { result }: Extract<Outcome, { ok: true }>, lastLine: string | undefined): Promise<void> {
    if (!session.captures.some((c) => c.id === capture.id)) return;
    // A capture that already had a translation has had its say about the one before it.
    if (result.previousCorrection !== null && capture.result === null) await this.#correct(session, lastLine, result.previousCorrection);
    await this.#save(session, { ...capture, state: "done", result, failure: null, updated: false });
    const { profile } = session;
    const { facts, dropped } = applyFactChanges(profile.facts, result.factChanges, nextFactId(profile));
    if (result.factChanges.length > 0 || profile.condenseFacts !== dropped > 0) {
      session.profile = { ...profile, facts, condenseFacts: dropped > 0 };
      this.#changed();
      await this.#store.saveProfile(session.profile);
    }
  }

  /** The correction is about the last story line Claude was told, which may lie before a menu and may be deleted by now. */
  async #correct(session: Session, lastLine: string | undefined, translation: string): Promise<void> {
    const previous = session.captures.find((c) => c.id === lastLine);
    const [block, ...others] = previous?.result?.blocks ?? [];
    if (!previous?.result || !block || others.length > 0) return;
    await this.#save(session, { ...previous, updated: true, result: { ...previous.result, blocks: [{ ...block, translation }] } });
  }

  async #fail(session: Session, capture: Capture, failure: Failure): Promise<void> {
    if (failure.kind === "limit" || failure.kind === "auth") {
      // A reset time that already passed must not turn into one request after another.
      const resumesAt = failure.kind === "limit" && failure.resetsAt !== null ? Math.max(failure.resetsAt, this.#now() + RECHECK_MS) : null;
      if (!this.#paused) this.#pause(failure.kind, resumesAt, failure.message ?? null);
      await this.#save(session, { ...capture, state: "waiting" });
    } else await this.#giveUp(session, capture, failure);
  }

  #giveUp(session: Session, capture: Capture, failure: Failure): Promise<void> {
    return this.#save(session, { ...capture, state: capture.result ? "done" : "failed", failure });
  }
}
