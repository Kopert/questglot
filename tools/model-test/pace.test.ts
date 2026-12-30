import { expect, test } from "vitest";
import { Pace, StoppedError } from "./pace.ts";

/** A clock that jumps to the next wake-up as soon as nothing else is going on. */
class Clock {
  time = 0;
  readonly #waiting: { at: number; wake: () => void }[] = [];
  now = (): number => this.time;
  wait = (ms: number): Promise<void> => new Promise((wake) => { this.#waiting.push({ at: this.time + ms, wake }); });
  async run<T>(work: Promise<T>): Promise<T> {
    let isDone = false;
    const end = work.finally(() => { isDone = true; });
    end.catch(() => undefined);
    for (;;) {
      for (let i = 0; i < 50; i += 1) await Promise.resolve();
      if (isDone) return end;
      const next = this.#waiting.toSorted((a, b) => a.at - b.at)[0];
      if (!next) throw new Error("Nothing goes on any more");
      this.#waiting.splice(this.#waiting.indexOf(next), 1);
      this.time = Math.max(this.time, next.at);
      next.wake();
    }
  }
}
function setUp(atOnce: number, answers: ({ retryAfterMs: number | null } | null)[] = [], lasts = 10_000) {
  const clock = new Clock();
  const pace = new Pace({ atOnce, now: clock.now, wait: clock.wait });
  const starts: { model: string; at: number }[] = [];
  let running: string[] = [];
  let most = 0;
  const ask = (model: string) => pace.run(model, async () => {
    starts.push({ model, at: clock.time });
    expect(running).not.toContain(model);
    running.push(model);
    most = Math.max(most, running.length);
    await clock.wait(lasts);
    running = running.filter((name) => name !== model);
    return { refused: answers.shift() ?? null, value: model };
  });
  return { clock, starts, ask, most: () => most };
}
const names = Array.from({ length: 12 }, (_, i) => `m${String(i)}`);

test("never more than four at once, whatever is asked for, and a second between starts", async () => {
  const { clock, starts, ask, most } = setUp(10);
  expect(await clock.run(Promise.all(names.map(ask)))).toEqual(names);
  expect(most()).toBe(4);
  for (const [i, start] of starts.entries()) if (i > 0) expect(start.at - (starts[i - 1]?.at ?? 0)).toBeGreaterThanOrEqual(1000);
});
test("fewer at once can be asked for", async () => {
  const { clock, ask, most } = setUp(1);
  await clock.run(Promise.all(names.slice(0, 4).map(ask)));
  expect(most()).toBe(1);
});
test("one request at a time for each model", async () => {
  const { clock, starts, ask, most } = setUp(4);
  await clock.run(Promise.all(["a", "a", "a", "b"].map(ask)));
  expect(most()).toBe(2);
  expect(starts.filter(({ model }) => model === "a").map(({ at }) => Math.floor(at / 10_000))).toEqual([0, 1, 2]);
});
test("a refusal holds every model back for as long as the server says, and is repeated", async () => {
  const { clock, starts, ask } = setUp(1, [{ retryAfterMs: 70_000 }]);
  expect(await clock.run(Promise.all(["a", "b"].map(ask)))).toEqual(["a", "b"]);
  expect(starts).toHaveLength(3);
  expect(starts[1]?.at).toBeGreaterThanOrEqual(80_000);
});
test("otherwise 30 seconds, doubling, until an answer comes", async () => {
  const no = { retryAfterMs: null };
  const { clock, starts, ask } = setUp(1, [no, no, no, null, no, null], 0);
  await clock.run((async () => { await ask("a"); await ask("a"); })());
  const gaps = starts.map(({ at }, i) => at - (starts[i - 1]?.at ?? 0));
  expect(gaps).toEqual([0, 30_000, 60_000, 120_000, 1000, 30_000]);
});
test("refusals of requests that ran side by side are one refusal", async () => {
  const no = { retryAfterMs: null };
  const { clock, starts, ask } = setUp(4, [no, no, no, no]);
  await clock.run(Promise.all(["a", "b", "c", "d"].map(ask)));
  expect(starts).toHaveLength(8);
  expect((starts[4]?.at ?? 0) - 13_000).toBeLessThanOrEqual(30_000);
});
test("the fifth refusal in a row stops everything", async () => {
  const no = { retryAfterMs: null };
  const { clock, starts, ask } = setUp(1, Array.from({ length: 9 }, () => no), 0);
  const results = await clock.run(Promise.allSettled(["a", "b"].map(ask)));
  expect(starts).toHaveLength(5);
  expect(results.map((r) => r.status === "rejected" && r.reason instanceof StoppedError)).toEqual([true, true]);
});
