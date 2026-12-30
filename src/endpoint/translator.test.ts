import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { chat, FakeEndpoint } from "../../tests/support/fake-endpoint.ts";
import { profile, result } from "../../tests/support/samples.ts";
import { buildContext } from "../core/context.ts";
import { buildSystemPrompt } from "../core/prompt.ts";
import type { TranslationRequest } from "../core/translator.ts";
import { EndpointTranslator } from "./translator.ts";

const KEY = "sk-secret-1234";
const now = 1_800_000_000_000;
const MINUTE = 60_000;
const request: TranslationRequest = { png: new Uint8Array([1, 2, 3]), width: 640, height: 480, original: { width: 1280, height: 960 }, context: buildContext(profile(), []) };
let endpoint: FakeEndpoint;
let address: string;
let translator: EndpointTranslator;
const make = (over: { key?: string | null; timeoutMs?: number; address?: string } = {}) =>
  new EndpointTranslator({ address, key: KEY, model: "some/model", now: () => now, ...over });
const failure = async () => {
  const outcome = await translator.translate(request);
  return outcome.ok ? null : outcome.failure;
};

beforeEach(async () => {
  endpoint = new FakeEndpoint();
  address = await endpoint.start();
  translator = make();
});
afterEach(async () => { await translator.stop(); await endpoint.stop(); });

describe("the request", () => {
  test("holds the picture, the context and nothing that some servers may not know", async () => {
    expect(await translator.translate(request)).toMatchObject({ ok: true, result: { blocks: [{ translation: "t1" }] } });
    expect(endpoint.requests).toHaveLength(1);
    expect(endpoint.requests[0]).toMatchObject({ path: "/v1/chat/completions", headers: { authorization: `Bearer ${KEY}`, "content-type": "application/json" } });
    expect(endpoint.requests[0]?.body).toEqual({
      model: "some/model",
      messages: [
        { role: "system", content: buildSystemPrompt("relative") },
        { role: "user", content: [{ type: "image_url", image_url: { url: "data:image/png;base64,AQID" } }, { type: "text", text: JSON.stringify(request.context) }] },
      ],
    });
  });
  test("has no key when there is none", async () => {
    translator = make({ key: null });
    await translator.translate(request);
    expect(endpoint.requests[0]?.headers.authorization).toBeUndefined();
  });
  test("waits for the one before it", async () => {
    await Promise.all([translator.translate(request), translator.translate(request), translator.translate(request)]);
    expect(endpoint.requests).toHaveLength(3);
    expect(endpoint.mostAtOnce).toBe(1);
  });
});

describe("the answer", () => {
  const text = JSON.stringify({ ...result(), blocks: [{ source: "a", translation: "b", speaker: null, box: [500, 250, 1000, 500] }] });
  test.each([["a text", text], ["parts", [{ type: "text", text: text.slice(0, 20) }, { type: "text", text: text.slice(20) }]]])("may be %s, and its boxes fit the original picture", async (_name, content) => {
    endpoint.replies.push(chat(content));
    expect(await translator.translate(request)).toMatchObject({ ok: true, result: { blocks: [{ box: { x1: 640, y1: 240, x2: 1280, y2: 480 } }] } });
  });
  test.each([[chat("")], [chat(null)], [chat("I can't help with that.")], [{ body: {} }], [{ body: { choices: [] } }], [{ body: "<html>Hello</html>" }]])("%j is no translation", async (reply) => {
    endpoint.replies.push(reply);
    expect(await failure()).toEqual({ kind: "malformed" });
  });
  const cut = (content: unknown, over: object = {}) => ({ body: { choices: [{ message: { content, ...over }, finish_reason: "length" }] } });
  test.each([[cut("")], [cut(null)], [cut('{"kind":"menu","blocks":[{"source":"a')], [{ body: { choices: [{ message: { content: "", reasoning: "Let me see" }, finish_reason: "stop" }] } }],
    [{ body: { choices: [{ message: { content: null, reasoning_content: "Let me see" } }] } }]])("%j says that there was no room left for the answer, and is not repeated by itself", async (reply) => {
    endpoint.replies.push(reply);
    expect(await failure()).toEqual({ kind: "unavailable", message: "The model stopped before its answer was complete, often after long thinking. Redo it, or choose another model." });
  });
  test("is used when it is complete, however it ended", async () => {
    endpoint.replies.push(cut(text));
    expect(await translator.translate(request)).toMatchObject({ ok: true });
  });
});

describe("refusals", () => {
  const error = (message: string) => ({ error: { message, type: "some_error" } });
  test.each([
    [401, { kind: "auth", message: "Reason" }], [403, { kind: "auth", message: "Reason" }], [402, { kind: "limit", resetsAt: null, message: "Reason" }],
    [404, { kind: "unavailable", message: "Reason" }], [400, { kind: "process", message: "Reason" }], [500, { kind: "process", message: "Reason" }],
  ])("%i", async (status, expected) => {
    endpoint.replies.push({ status, body: error("Reason") });
    expect(await failure()).toEqual(expected);
  });
  test.each([[{ error: "Reason" }], [{ message: "Reason" }], [{ detail: "Reason" }]])("the words are found in %j", async (body) => {
    endpoint.replies.push({ status: 500, body });
    expect(await failure()).toEqual({ kind: "process", message: "Reason" });
  });
  test("without words the number is told, also for a web page", async () => {
    endpoint.replies.push({ status: 502, body: "<html><h1>Bad gateway</h1></html>" });
    expect(await failure()).toEqual({ kind: "process", message: "Error 502" });
  });
  test("an error inside a good status counts as an error", async () => {
    endpoint.replies.push({ body: { error: { code: 429, message: "Slow down" } } }, { body: { error: { code: "overloaded", message: "Busy" } } });
    expect(await failure()).toEqual({ kind: "limit", resetsAt: now + MINUTE, message: "Slow down" });
    expect(await failure()).toEqual({ kind: "process", message: "Busy" });
  });
  test("too many requests wait as long as the server says", async () => {
    endpoint.replies.push({ status: 429, headers: { "Retry-After": "90" }, body: error("Slow") }, { status: 429, headers: { "Retry-After": new Date(now + 120_000).toUTCString() }, body: error("Slow") });
    expect(await failure()).toMatchObject({ kind: "limit", resetsAt: now + 90_000 });
    expect(await failure()).toMatchObject({ kind: "limit", resetsAt: now + 120_000 });
  });
  test("otherwise longer each time, until an answer comes", async () => {
    const minutes: unknown[] = [];
    for (let i = 0; i < 6; i += 1) {
      endpoint.replies.push({ status: 429, body: error("Slow") });
      const refused = await failure();
      minutes.push(refused?.kind === "limit" && refused.resetsAt !== null ? (refused.resetsAt - now) / MINUTE : null);
    }
    expect(minutes).toEqual([1, 2, 4, 8, 10, 10]);
    await translator.translate(request);
    endpoint.replies.push({ status: 429, body: error("Slow") });
    expect(await failure()).toMatchObject({ resetsAt: now + MINUTE });
  });
  test("the key is not repeated, and long words are cut", async () => {
    endpoint.replies.push({ status: 401, body: error(`Key ${KEY} is unknown.\n\n${"x".repeat(1000)}`) });
    const refused = await failure();
    const message = refused?.kind === "auth" ? (refused.message ?? "") : "";
    expect(message).toMatch(/^Key \[key\] is unknown\. x+…$/);
    expect(message.length).toBeLessThanOrEqual(300);
  });
  test("a redirect is not followed", async () => {
    const other = new FakeEndpoint();
    const elsewhere = await other.start();
    endpoint.replies.push({ status: 307, headers: { Location: `${elsewhere}/chat/completions` } });
    expect(await failure()).toEqual({ kind: "unavailable", message: "The endpoint redirects to another address, which is not followed." });
    expect(other.requests).toEqual([]);
    await other.stop();
  });
});

describe("no answer", () => {
  const forever = new Promise<void>(() => undefined);
  test("a program that is not running is named", async () => {
    await endpoint.stop();
    expect(await failure()).toMatchObject({ kind: "process", message: expect.stringContaining(`Could not reach ${new URL(address).host}`) });
  });
  test("a request that takes too long is given up", async () => {
    translator = make({ timeoutMs: 100 });
    endpoint.replies.push({ hold: forever });
    expect(await failure()).toEqual({ kind: "timeout" });
    await vi.waitFor(() => { expect(endpoint.requests[0]?.cutOff).toBe(true); });
  });
  test("stopping ends the request under way, and nothing is sent afterwards", async () => {
    endpoint.replies.push({ hold: forever });
    const asked = [failure(), failure()];
    await vi.waitFor(() => { expect(endpoint.requests).toHaveLength(1); });
    await translator.stop();
    expect(await Promise.all(asked)).toEqual([{ kind: "process", message: "The translator was stopped" }, { kind: "process", message: "The translator was stopped" }]);
    expect(endpoint.requests).toHaveLength(1);
  });
});
test("there is no usage to show", async () => {
  expect(await translator.refreshUsage()).toBeNull();
  expect(endpoint.requests).toEqual([]);
});

test("the log of an unreadable answer never holds the key", async () => {
  const log = vi.fn();
  translator = new EndpointTranslator({ address, key: KEY, model: "some/model", now: () => now, log });
  endpoint.replies.push({ body: { message: `Bad key ${KEY}` } }, chat(`You are ${KEY}`));
  expect([await failure(), await failure()]).toEqual([{ kind: "malformed" }, { kind: "malformed" }]);
  expect(log).toHaveBeenCalledTimes(2);
  expect(JSON.stringify(log.mock.calls)).not.toContain(KEY);
});
