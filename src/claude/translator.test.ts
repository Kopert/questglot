import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { z } from "zod";
import { fakeClaude as fake } from "../../tests/support/fake-claude.ts";
import { profile } from "../../tests/support/samples.ts";
import { buildContext } from "../core/context.ts";
import type { Usage } from "../shared/types.ts";
import type { TranslationRequest } from "../core/translator.ts";
import { ClaudeTranslator } from "./translator.ts";

const png = new Uint8Array([1, 2, 3]);
const request: TranslationRequest = { png, width: 720, height: 540, original: { width: 1440, height: 1080 }, context: buildContext(profile(), []) };
const logged = z.object({ pid: z.number(), content: z.unknown().optional(), env: z.array(z.string()).optional(), configDir: z.string().nullish(), cwd: z.string().optional() });

let folder: string;
let running: ClaudeTranslator[];
beforeEach(async () => { folder = await mkdtemp(join(tmpdir(), "José Silva ")); running = []; });
afterEach(async () => { vi.useRealTimers(); await Promise.all(running.map((t) => t.stop())); await rm(folder, { recursive: true }); });

function start(mode: string, options: { timeoutMs?: number; claudePath?: string; log?: (text: string) => void } = {}) {
  const env = { ...process.env, FAKE_CLAUDE: mode, FAKE_CLAUDE_LOG: join(folder, "log"), ANTHROPIC_API_KEY: "x" };
  const translator = new ClaudeTranslator({ claudePath: fake, configDir: join(folder, "claude"), model: "sonnet", workDir: folder, baseEnv: env, ...options });
  running.push(translator);
  const seen: Usage[] = [];
  translator.onUsage((usage) => { seen.push(usage); });
  return { translator, seen };
}
const log = async () => (await readFile(join(folder, "log"), "utf8")).trim().split("\n").map((line) => logged.parse(JSON.parse(line)));
/** Waits until the stand-in has noted so many things: its start, and each message. Starting can take a while on a busy computer. */
const noted = (count: number) => expect.poll(async () => (await log().catch(() => [])).length, { timeout: 10_000 }).toBe(count);
const isRunning = (pid: number): boolean => { try { process.kill(pid, 0); return true; } catch { return false; } };

test("two translations use one process and clear it before each", async () => {
  const { translator } = start("ok");
  const first = await translator.translate(request);
  expect(first).toMatchObject({ ok: true, result: { kind: "dialogue", blocks: [{ speaker: "Chief", box: { x1: 20, y1: 20, x2: 400, y2: 120 } }] } });
  expect((await translator.translate(request)).ok).toBe(true);
  const [begin, ...messages] = await log();
  const picture = { type: "image", source: { type: "base64", media_type: "image/png", data: "AQID" } };
  expect(messages.map((m) => m.content)).toEqual(["/clear", [picture, request.context], "/clear", [picture, request.context]]);
  expect(new Set(messages.map((m) => m.pid)).size).toBe(1);
  expect(begin).toMatchObject({ configDir: join(folder, "claude"), cwd: folder });
  expect(begin?.env).not.toContain("ANTHROPIC_API_KEY");
});
test("requests made together are answered one at a time", async () => {
  const { translator } = start("ok");
  const both = await Promise.all([translator.translate(request), translator.translate(request)]);
  expect(both.map((b) => b.ok && b.result.blocks[0]?.translation.slice(-1))).toEqual(["1", "2"]);
});
test.each([
  ["malformed", { kind: "malformed" }], ["limit", { kind: "limit", resetsAt: 1_772_629_800_000 }], ["auth", { kind: "auth" }],
  ["error", { kind: "process", message: "Something broke" }], ["clear-fails", { kind: "process", message: "Clearing the conversation failed" }],
])("%s is reported as such", async (mode, failure) => {
  expect(await start(mode).translator.translate(request)).toEqual({ ok: false, failure });
});
test("a refused request is logged as it came", async () => {
  const lines: string[] = [];
  await start("limit", { log: (text) => lines.push(text) }).translator.translate(request);
  expect(lines.join("\n")).toContain('"status":"rejected"');
});
test("a request that hangs times out, and the next one gets a new process", async () => {
  const hanging = start("hang", { timeoutMs: 60_000 }).translator;
  for (const count of [3, 6]) {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const answer = hanging.translate(request);
    await noted(count); // The time passes only once the request has arrived, however long the start took.
    vi.advanceTimersByTime(60_000);
    vi.useRealTimers();
    expect(await answer).toEqual({ ok: false, failure: { kind: "timeout" } });
  }
  const pids = [...new Set((await log()).map((l) => l.pid))];
  expect(pids).toHaveLength(2);
  expect(pids.map(isRunning)).toEqual([false, false]);
}, 25_000);
test("a crash is reported with its message, and the next request starts again", async () => {
  const { translator } = start("crash");
  for (let i = 0; i < 2; i += 1) {
    expect(await translator.translate(request)).toMatchObject({ ok: false, failure: { kind: "process", message: expect.stringContaining("boom") } });
  }
  expect(new Set((await log()).map((l) => l.pid)).size).toBe(2);
});
test("a missing program is reported", async () => {
  expect(await start("ok", { claudePath: "/nowhere/claude" }).translator.translate(request)).toMatchObject({ ok: false, failure: { kind: "process" } });
});
test("usage is passed on when it arrives, and only then", async () => {
  const withUsage = start("ok");
  await withUsage.translator.translate(request);
  expect(withUsage.seen).toMatchObject([{ fiveHour: { usedFraction: 0.21 }, week: { usedFraction: 0.43 } }]);
  for (const mode of ["no-usage", "odd-usage"]) {
    const without = start(mode);
    expect((await without.translator.translate(request)).ok).toBe(true);
    expect(without.seen).toEqual([]);
  }
});
test("usage can be asked for", async () => {
  const { translator, seen } = start("ok");
  expect(await translator.refreshUsage()).toMatchObject({ fiveHour: { usedFraction: 0.21 }, week: { usedFraction: 0.43 } });
  expect(seen).toHaveLength(1);
  expect(await start("odd-usage").translator.refreshUsage()).toBeNull();
});
test("stopping leaves no process and answers what was pending", async () => {
  const { translator } = start("hang");
  const pending = translator.translate(request);
  await noted(3);
  await translator.stop();
  expect(await pending).toMatchObject({ ok: false, failure: { kind: "process" } });
  expect(await translator.translate(request)).toMatchObject({ ok: false, failure: { kind: "process" } });
  const pids = new Set((await log()).map((l) => l.pid));
  expect([...pids].map(isRunning)).toEqual([false]);
}, 15_000);

test("a program that the system refuses to start is a failure like any other", async () => {
  await writeFile(join(folder, "file"), "");
  const { translator } = start("ok", { claudePath: join(folder, "file", "claude") });
  expect(await translator.translate(request)).toMatchObject({ ok: false, failure: { kind: "process", message: expect.stringContaining("could not start") as unknown } });
});

test.skipIf(process.platform === "win32")("stopping does not wait for programs that Claude Code left behind", async () => {
  const script = join(folder, "claude");
  await writeFile(script, "#!/bin/sh\nsleep 6 &\nexec sleep 6\n", { mode: 0o755 });
  const { translator } = start("ok", { claudePath: script });
  const pending = translator.translate(request);
  await new Promise((resolve) => { setTimeout(resolve, 100); });
  const begun = Date.now();
  await translator.stop();
  expect(Date.now() - begun).toBeLessThan(4500);
  expect((await pending).ok).toBe(false);
}, 10_000);
