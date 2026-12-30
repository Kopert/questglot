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

test("an endpoint translates a capture, and Claude Code is never started", async ({ app, endpoint }) => {
  await app.prepare({ translator: "endpoint", endpoint: { address: endpoint.address, model: "some/model" } });
  const page = await app.launch();
  await app.chooseWindow(page);
  await page.getByRole("button", { name: "Capture", exact: true }).click();
  await expect(page.getByText("t1", { exact: true })).toBeVisible();
  expect(endpoint.server.translations).toHaveLength(1);
  expect(await app.claudeLog()).toBe("");
});
