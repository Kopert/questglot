import type { Page } from "@playwright/test";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chat, FakeEndpoint } from "../support/fake-endpoint.ts";
import { said } from "../support/samples.ts";
import { expect, test as base } from "./app.ts";

const test = base.extend<{ endpoint: { server: FakeEndpoint; address: string } }>({
  // eslint-disable-next-line no-empty-pattern -- Playwright requires this form
  endpoint: async ({}, use) => {
    const server = new FakeEndpoint();
    const address = await server.start();
    await use({ server, address });
    await server.stop();
  },
});

const KEY = "sk-secret-1234";
const capture = async (page: Page): Promise<void> => { await page.getByRole("button", { name: "Capture", exact: true }).click(); };
const settings = (page: Page) => page.getByRole("region", { name: "Settings" });
const openSettings = async (page: Page): Promise<void> => {
  await page.getByRole("button", { name: "Settings" }).click();
  await settings(page).getByRole("tab", { name: "Questglot" }).click();
};
const enter = async (page: Page, name: string, text: string): Promise<void> => {
  await page.getByLabel(name, { exact: true }).fill(text);
  await page.getByLabel(name, { exact: true }).press("Enter");
};

test("an endpoint translates a capture, and Claude Code is never started", async ({ app, endpoint }) => {
  await app.prepare({ translator: "endpoint", endpoint: { address: endpoint.address, model: "some/model" } });
  const page = await app.launch();
  await app.chooseWindow(page);
  await page.getByRole("button", { name: "Capture", exact: true }).click();
  await expect(page.getByText("t1", { exact: true })).toBeVisible();
  expect(endpoint.server.translations).toHaveLength(1);
  expect(await app.claudeLog()).toBe("");
});

test("the first start offers an endpoint, and sends nothing before a model is chosen", async ({ app, endpoint }) => {
  endpoint.server.models = { body: { data: [{ id: "maker/sees" }, { id: "maker/blind", capabilities: { vision: false } }, { id: "other/one" }] } };
  await app.settings({});
  const page = await app.launch();
  const panel = page.getByRole("region", { name: "Translator" });
  await panel.getByRole("button", { name: /An endpoint/ }).click();
  await expect(panel.getByLabel("Address")).toBeVisible();
  expect(endpoint.server.requests).toEqual([]);
  await enter(page, "Address", endpoint.address);
  await expect(panel).toContainText(`Pictures are sent to ${new URL(endpoint.address).host}`);
  await enter(page, "Key", KEY);
  await expect(panel).toContainText("Saved");
  await panel.getByRole("button", { name: "Choose a model" }).click();
  await expect(panel.getByRole("heading", { name: "Not tested" })).toBeVisible();
  await expect(panel.getByRole("button", { name: /^maker|^other/ })).toHaveText(["maker/sees", "other/one"]);
  await panel.getByLabel("Search models").fill("SEES");
  await expect(panel.getByRole("button", { name: /^maker|^other/ })).toHaveText(["maker/sees"]);
  await panel.getByRole("button", { name: "maker/sees" }).click();
  await panel.getByRole("button", { name: "Continue" }).click();
  await expect(panel).toBeHidden();
  await expect(page.getByRole("button", { name: /sees/ })).toContainText(new URL(endpoint.address).host);
  await expect(page.getByText(/usage/i)).toHaveCount(0);
  await expect(page.getByText("Name your game to begin.")).toBeVisible();
  expect(endpoint.server.requests.every((request) => request.headers.authorization === `Bearer ${KEY}`)).toBe(true);
  expect(endpoint.server.translations).toEqual([]);
  expect(await app.claudeLog()).toBe("");
});
test("address, key and model survive a restart, and the key is never shown again", async ({ app, endpoint }) => {
  await app.prepare({ translator: "endpoint", endpoint: { address: endpoint.address, model: "some/model" } });
  let page = await app.launch();
  await openSettings(page);
  await enter(page, "Key", KEY);
  await expect(settings(page)).toContainText("Saved");
  expect(await page.content()).not.toContain(KEY);
  expect(await readFile(join(app.data, "settings.json"), "utf8")).not.toContain(KEY);
  await app.close();
  page = await app.launch();
  await app.chooseWindow(page);
  await capture(page);
  await expect(page.getByText("t1", { exact: true })).toBeVisible();
  expect(endpoint.server.translations[0]?.headers.authorization).toBe(`Bearer ${KEY}`);
  await openSettings(page);
  await settings(page).getByRole("button", { name: "Remove key" }).click();
  await expect(settings(page).getByLabel("Key", { exact: true })).toBeVisible();
});
test("a name that is not in the list can be used, also without any list", async ({ app, endpoint }) => {
  endpoint.server.models = { status: 500, body: { error: { message: "No list <b>today</b>" } } };
  await app.prepare({ translator: "endpoint", endpoint: { address: endpoint.address, model: null } });
  const page = await app.launch();
  await expect(page.getByText("Enter the address and the model of the endpoint.")).toBeVisible();
  await page.getByRole("button", { name: "Set up", exact: true }).click();
  await page.getByRole("button", { name: "Choose a model" }).click();
  await expect(page.getByText("No list <b>today</b>")).toBeVisible();
  await page.getByLabel("Search models").fill("my/model:7b");
  await page.getByRole("button", { name: "Use “my/model:7b”" }).click();
  await expect(page.getByRole("button", { name: "my/model:7b" })).toBeVisible();
  // The window shows a change before it is saved.
  await expect.poll(async () => (await app.store.loadSettings()).endpoint.model).toBe("my/model:7b");
});
test("switching to Claude and back keeps what was entered", async ({ app, endpoint }) => {
  await app.prepare({ translator: "endpoint", endpoint: { address: endpoint.address, model: "some/model" } });
  const page = await app.launch();
  await openSettings(page);
  await settings(page).getByRole("radio", { name: "Claude Code" }).click();
  await expect(settings(page).getByRole("combobox", { name: "Model" })).toBeVisible();
  await settings(page).getByRole("radio", { name: "Endpoint" }).click();
  await expect(settings(page).getByLabel("Address")).toHaveValue(endpoint.address);
  await enter(page, "Address", "ftp://nonsense");
  await expect(settings(page)).toContainText("This is not an address");
  await expect(settings(page).getByLabel("Address")).toHaveValue(endpoint.address);
});
test("a key over an open connection is warned about", async ({ app }) => {
  await app.prepare({ translator: "endpoint", endpoint: { address: "http://models.example/v1", model: "some/model" } });
  const page = await app.launch();
  await page.getByRole("button", { name: /models\.example/ }).click();
  const panel = page.getByRole("region", { name: "Translator" });
  await expect(panel).not.toContainText("can be read");
  await enter(page, "Key", "two words");
  await expect(panel).toContainText("This is not a key");
  await enter(page, "Key", KEY);
  await expect(panel).toContainText("can be read by others");
});
test("a refused picture shows the words of the endpoint, and deleting it lets the next one through", async ({ app, endpoint }) => {
  const refusal = { status: 403, body: { error: { message: "Blocked <img src=x> by the filter" } } };
  endpoint.server.replies.push(refusal, refusal);
  await app.prepare({ translator: "endpoint", endpoint: { address: endpoint.address, model: "some/model" } });
  const page = await app.launch();
  await app.chooseWindow(page);
  await capture(page);
  const pause = page.getByText("the endpoint refused the request. Blocked <img src=x> by the filter");
  await expect(pause).toBeVisible();
  await page.getByRole("button", { name: "Resume" }).click();
  await expect.poll(() => endpoint.server.translations.length).toBe(2);
  await expect(pause).toBeVisible();
  await page.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Delete it" }).click();
  await expect(pause).toBeHidden();
  await capture(page);
  await page.getByRole("button", { name: "Resume" }).click();
  await expect(page.getByText("t3", { exact: true })).toBeVisible();
});

test("a model can be tried, one request after the other", async ({ app, endpoint }) => {
  let release = (): void => undefined;
  endpoint.server.replies.push({ ...chat(JSON.stringify(said("銀の短剣", "Silver dagger"))), hold: new Promise((resolve) => { release = resolve; }) });
  await app.prepare({ translator: "endpoint", endpoint: { address: endpoint.address, model: "some/model" } });
  const page = await app.launch();
  await app.chooseWindow(page);
  await openSettings(page);
  const button = settings(page).getByRole("button", { name: "Test this model" });
  await button.click();
  await expect(settings(page).getByRole("button", { name: "Testing…" })).toBeDisabled();
  await expect.poll(() => endpoint.server.translations.length).toBe(1);
  await settings(page).getByRole("button", { name: "Close" }).click();
  await capture(page);
  await expect(page.getByText("Translating…")).toBeVisible();
  release();
  await expect(page.getByText("t2", { exact: true })).toBeVisible();
  expect(endpoint.server.translations).toHaveLength(2);
  expect(endpoint.server.mostAtOnce).toBe(1);
  expect((await app.store.loadSettings()).endpoint.model).toBe("some/model");
});
test("the result of a try is shown until something else is chosen", async ({ app, endpoint }) => {
  endpoint.server.replies.push(chat(JSON.stringify(said("銀の短剣", "Silver dagger"))), { status: 401, body: { error: { message: "Unknown <b>key</b>" } } });
  await app.prepare({ translator: "endpoint", endpoint: { address: endpoint.address, model: "some/model" } });
  const page = await app.launch();
  await openSettings(page);
  const button = settings(page).getByRole("button", { name: "Test this model" });
  await button.click();
  await expect(settings(page)).toContainText(/Read 1 of 12 texts, placed 0 of 12, \d+\.\d s/);
  await button.click();
  await expect(settings(page).getByText("Unknown <b>key</b>")).toBeVisible();
  await enter(page, "Address", "http://127.0.0.1:9/v1");
  await expect(settings(page).getByText("Unknown <b>key</b>")).toBeHidden();
  expect(endpoint.server.translations).toHaveLength(2);
});

test("the list stays open when the address gets its missing /v1", async ({ app, endpoint }) => {
  const list = { body: { data: [{ id: "maker/sees" }] } };
  const none = { status: 404, body: {} };
  endpoint.server.modelsAt = { "/models?detailed=true": none, "/models": none, "/v1/models?detailed=true": list };
  await app.prepare({ translator: "endpoint", endpoint: { address: null, model: null } });
  const page = await app.launch();
  await page.getByRole("button", { name: "Set up", exact: true }).click();
  await page.getByLabel("Address", { exact: true }).fill(endpoint.address.replace("/v1", ""));
  await page.getByRole("button", { name: "Choose a model" }).click();
  await expect(page.getByRole("button", { name: "maker/sees" })).toBeVisible();
  await expect(page.getByLabel("Address", { exact: true })).toHaveValue(endpoint.address);
});
test("going from the address straight to the key keeps the cursor there", async ({ app, endpoint }) => {
  await app.prepare({ translator: "endpoint", endpoint: { address: null, model: null } });
  const page = await app.launch();
  await page.getByRole("button", { name: "Set up", exact: true }).click();
  await page.getByLabel("Address", { exact: true }).fill(endpoint.address);
  await page.getByLabel("Key", { exact: true }).click();
  await expect(page.getByText("Pictures are sent to")).toBeVisible();
  await page.keyboard.type(KEY);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Remove key" })).toBeVisible();
});
test("a saved key that cannot be read can be removed", async ({ app, endpoint }) => {
  await app.prepare({ translator: "endpoint", endpoint: { address: endpoint.address, model: "some/model" } });
  await writeFile(join(app.data, "endpoint-key.json"), "{");
  const page = await app.launch();
  await page.getByRole("button", { name: "Set up", exact: true }).click();
  await expect(page.getByText("The saved key cannot be read any more.")).toBeVisible();
  await page.getByRole("button", { name: "Remove key" }).click();
  await page.getByRole("button", { name: "Close" }).click();
  await app.chooseWindow(page);
  await capture(page);
  await expect(page.getByText("t1", { exact: true })).toBeVisible();
});
