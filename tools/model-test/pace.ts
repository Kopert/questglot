/** Nothing more is sent in this run. */
export class StoppedError extends Error {}

export interface Attempt<T> {
  refused: { retryAfterMs: number | null } | null;
  value: T;
}
interface Waiting {
  model: string;
  start: () => void;
  fail: (reason: Error) => void;
}

/** On 2026-12-30 a service refused many of 40 requests that came at once. This may be lowered, not raised. */
export const MOST_AT_ONCE = 4;
const BETWEEN_STARTS_MS = 1000;
const FIRST_PAUSE_MS = 30_000;
const MOST_REFUSALS = 5;

/** Decides when a request may start, so that a test never strains the endpoint. */
export class Pace {
  readonly #atOnce: number;
  readonly #now: () => number;
  readonly #wait: (ms: number) => Promise<void>;
  readonly #queue: Waiting[] = [];
  readonly #running = new Set<string>();
  #nextStart = -Infinity;
  #isWaiting = false;
  #refusals = 0;
  #lastRefusal = -Infinity;
  #stopped: Error | null = null;

  constructor({ atOnce, now, wait }: { atOnce: number; now: () => number; wait: (ms: number) => Promise<void> }) {
    this.#atOnce = Math.min(atOnce, MOST_AT_ONCE);
    this.#now = now;
    this.#wait = wait;
  }

  /** Repeats `work` while it is refused. When it throws, nothing else is started either. */
  async run<T>(model: string, work: () => Promise<Attempt<T>>): Promise<T> {
    for (let attempt = 1; ; attempt += 1) {
      await this.#turn(model, attempt > 1);
      const started = this.#now();
      try {
        const { refused, value } = await work();
        if (!refused) {
          if (started >= this.#lastRefusal) this.#refusals = 0;
          return value;
        }
        this.#refused(started, refused.retryAfterMs, attempt);
      } catch (error) {
        this.#stop(error instanceof Error ? error : new Error(String(error)));
        throw error;
      } finally {
        this.#running.delete(model);
        this.#startNext();
      }
    }
  }

  #refused(started: number, retryAfterMs: number | null, attempt: number): void {
    const now = this.#now();
    // Requests that were already under way at the last refusal say nothing new.
    if (started >= this.#lastRefusal) {
      this.#refusals += 1;
      this.#lastRefusal = now;
    }
    if (Math.max(this.#refusals, attempt) >= MOST_REFUSALS) throw new StoppedError(`The endpoint refused ${String(MOST_REFUSALS)} times in a row as too many requests.`);
    this.#nextStart = Math.max(this.#nextStart, now + (retryAfterMs ?? FIRST_PAUSE_MS * 2 ** (this.#refusals - 1)));
  }

  #turn(model: string, isRepeated: boolean): Promise<void> {
    return new Promise((start, fail) => {
      if (this.#stopped) { fail(this.#stopped); return; }
      const entry = { model, start, fail };
      if (isRepeated) this.#queue.unshift(entry);
      else this.#queue.push(entry);
      this.#startNext();
    });
  }

  #startNext(): void {
    if (this.#running.size >= this.#atOnce || this.#isWaiting) return;
    const place = this.#queue.findIndex(({ model }) => !this.#running.has(model));
    const next = this.#queue[place];
    if (!next) return;
    const now = this.#now();
    if (now < this.#nextStart) {
      this.#isWaiting = true;
      void this.#wait(this.#nextStart - now).then(() => {
        this.#isWaiting = false;
        this.#startNext();
      });
      return;
    }
    this.#queue.splice(place, 1);
    this.#running.add(next.model);
    this.#nextStart = now + BETWEEN_STARTS_MS;
    next.start();
    this.#startNext();
  }

  #stop(reason: Error): void {
    this.#stopped ??= reason;
    for (const { fail } of this.#queue.splice(0)) fail(this.#stopped);
  }
}
