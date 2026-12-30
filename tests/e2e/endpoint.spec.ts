import type { Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { FakeEndpoint } from "../support/fake-endpoint.ts";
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
  expect((await app.store.loadSettings()).endpoint.model).toBe("my/model:7b");
});
test("switching to Claude and back keeps what was entered", async ({ app, endpoint }) => {
  await app.prepare({ translator: "endpoint", endpoint: { address: endpoint.address, model: "some/model" } });
  const page = await app.launch();
  await openSettings(page);
  await settings(page).getByRole("radio", { name: "Claude Code" }).check();
  await expect(settings(page).getByRole("combobox", { name: "Model" })).toBeVisible();
  await settings(page).getByRole("radio", { name: "Endpoint" }).check();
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
