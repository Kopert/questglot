import { spawn } from "node:child_process";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { FakeEndpoint } from "../../tests/support/fake-endpoint.ts";

const KEY = "sk-secret-1234";
let endpoint: FakeEndpoint;
let address: string;
let answers: string;
beforeEach(async () => { endpoint = new FakeEndpoint(); address = await endpoint.start(); answers = await mkdtemp(join(tmpdir(), "answers ")); });
afterEach(async () => { await endpoint.stop(); await rm(answers, { recursive: true }); });

const run = (...args: string[]): Promise<{ code: number | null; output: string }> => new Promise((resolve) => {
  const child = spawn(process.execPath, ["tools/model-test/run.ts", "--answers", answers, ...args], { env: { ...process.env, ENDPOINT_URL: address, ENDPOINT_KEY: KEY }, stdio: ["ignore", "pipe", "pipe"] });
  let output = "";
  child.stdout.on("data", (text: Buffer) => { output += text.toString(); });
  child.stderr.on("data", (text: Buffer) => { output += text.toString(); });
  child.on("close", (code) => { resolve({ code, output }); });
});

test("says how much it will ask, and asks nothing without a yes", async () => {
  const { output } = await run("--models", "a/one,b/two", "--runs", "3");
  expect(output).toContain("48 requests");
  expect(endpoint.requests).toEqual([]);
});
test("asks only for what is missing, and never writes the key", async () => {
  const first = await run("--models", "a/one", "--runs", "1", "--pictures", "title,empty", "--yes");
  expect(first.code).toBe(0);
  expect(endpoint.translations).toHaveLength(2);
  expect(endpoint.translations[0]?.headers.authorization).toBe(`Bearer ${KEY}`);
  const second = await run("--models", "a/one", "--runs", "2", "--pictures", "title,empty", "--yes");
  expect(second.output).toContain("2 requests");
  expect(endpoint.translations).toHaveLength(4);
  expect(second.output).toContain("not-recommended");
  const files = await readdir(answers);
  expect(files).toHaveLength(4);
  const written = await Promise.all(files.map((name) => readFile(join(answers, name), "utf8")));
  expect([first.output, second.output, ...files, ...written].join("\n")).not.toContain(KEY);
}, 20_000);
test.each(['{"asked":"x","sec', '{"asked":7}'])("asks again when an answer was only half written: %s", async (half) => {
  const args = ["--models", "a/one", "--runs", "1", "--pictures", "title", "--yes"];
  await run(...args);
  const [file = ""] = await readdir(answers);
  await writeFile(join(answers, file), half);
  const { code, output } = await run(...args);
  expect(output).toContain("1 requests");
  expect(code).toBe(0);
  expect(endpoint.translations).toHaveLength(2);
}, 20_000);
test.each([401, 402])("stops at %i", async (status) => {
  endpoint.replies.push({ status, body: { error: { message: `No, ${KEY}` } } });
  const { code, output } = await run("--models", "a/one", "--runs", "3", "--pictures", "title", "--yes");
  expect(code).toBe(1);
  expect(output).toContain("No, [key]");
  expect(endpoint.requests).toHaveLength(1);
  expect(await readdir(answers)).toEqual([]);
});
test("more than four at once cannot be asked for", async () => {
  const { code, output } = await run("--models", "a", "--at-once", "5", "--yes");
  expect(code).toBe(2);
  expect(output).toContain("at most 4");
  expect(endpoint.requests).toEqual([]);
});
