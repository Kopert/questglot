import { afterEach, beforeEach, expect, test } from "vitest";
import { FakeEndpoint } from "../../tests/support/fake-endpoint.ts";
import type { TestedModel } from "../shared/tested-models.ts";
import { arrange, listModels } from "./models.ts";

const KEY = "sk-secret-1234";
const tested = (name: string, group: TestedModel["group"], misread = 0, seconds = 5): TestedModel => ({ name, group, misread, placed: 1, answered: 1, seconds, note: null });
let endpoint: FakeEndpoint;
let address: string;
const list = (from = address, ms = 2000) => listModels({ address: from, key: KEY }, AbortSignal.timeout(ms));
const names = async (from?: string) => {
  const answer = await list(from);
  return answer.ok ? answer.models.map((model) => model.name) : answer.message;
};

beforeEach(async () => {
  endpoint = new FakeEndpoint();
  address = await endpoint.start();
});
afterEach(async () => { await endpoint.stop(); });

test("groups come in order, the better first, and the rest by name", () => {
  const results = [tested("x/bad", "not-recommended"), tested("x/fair", "usable"), tested("x/slow", "recommended", 0.01, 9), tested("x/best", "recommended", 0, 9), tested("x/quick", "recommended", 0.01, 3)];
  const offered = ["zeta", "x/bad", "x/slow", "Alpha", "x/fair", "beta", "x/quick", "best"];
  expect(arrange(offered, results).map((model) => [model.name, model.tested?.group ?? null])).toEqual([
    ["best", "recommended"], ["x/quick", "recommended"], ["x/slow", "recommended"], ["x/fair", "usable"], ["Alpha", null], ["beta", null], ["zeta", null], ["x/bad", "not-recommended"],
  ]);
});
test("models that cannot read pictures are left out, if the endpoint says so", async () => {
  endpoint.models = { body: { data: [
    { id: "d-unknown" }, { id: "a-sees", capabilities: { vision: true } }, { id: "blind", capabilities: { vision: false } },
    { id: "b-sees", architecture: { input_modalities: ["text", "image"] } }, { id: "text-only", architecture: { input_modalities: ["text"] } },
    { id: "c-sees", capabilities: ["vision"] }, { id: "b-sees" }, { name: "without id" },
  ] } };
  expect(await names()).toEqual(["a-sees", "b-sees", "c-sees", "d-unknown"]);
  expect(endpoint.requests.map((request) => [request.path, request.headers.authorization])).toEqual([["/v1/models?detailed=true", `Bearer ${KEY}`]]);
});
test("a server that does not know the details is asked without", async () => {
  endpoint.modelsAt = { "/v1/models?detailed=true": { status: 400 }, "/v1/models": { body: { data: [{ id: "a" }] } } };
  expect(await list()).toMatchObject({ ok: true, address, models: [{ name: "a" }] });
});
test("a forgotten /v1 is found", async () => {
  const root = address.slice(0, -"/v1".length);
  endpoint.modelsAt = { "/models?detailed=true": { body: "<html>Welcome</html>" }, "/models": { status: 404 }, "/v1/models?detailed=true": { body: { data: [{ id: "a" }] } } };
  expect(await list(root)).toMatchObject({ ok: true, address, models: [{ name: "a" }] });
});
test("a refused key is told at once and not tried elsewhere", async () => {
  endpoint.models = { status: 401, body: { error: { message: `Unknown key ${KEY}` } } };
  expect(await list(address.slice(0, -"/v1".length))).toEqual({ ok: false, message: "Unknown key [key]" });
  expect(endpoint.requests).toHaveLength(1);
});
test("an endpoint without a list, without an answer or not running is told", async () => {
  endpoint.models = { body: { hello: 1 } };
  expect(await names()).toBe("The endpoint gave no list of models.");
  endpoint.models = { hold: new Promise(() => undefined) };
  expect(await list(address, 100)).toEqual({ ok: false, message: `${new URL(address).host} did not answer in time.` });
  await endpoint.stop();
  expect(await names()).toContain("Could not reach");
});
