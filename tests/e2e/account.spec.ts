import type { Page } from "@playwright/test";
import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { expect, test, type App } from "./app.ts";

const panel = (page: Page) => page.getByRole("region", { name: "Claude account" });
const translator = (page: Page) => page.getByRole("region", { name: "Translator" });
const chooseClaude = async (page: Page): Promise<void> => { await translator(page).getByRole("button", { name: /Claude Code/ }).click(); };
const capture = async (app: App, page: Page): Promise<void> => {
  await app.chooseWindow(page);
  await page.getByRole("button", { name: "Capture", exact: true }).click();
};

test("the first start asks for an account and sends nothing before the choice", async ({ app }) => {
  await app.settings({});
  const page = await app.launch();
  await expect(translator(page)).toContainText("What should translate?");
  await chooseClaude(page);
  for (const name of [/Separate folder/, /Another folder/, /This computer's own account/]) await expect(panel(page).getByRole("button", { name })).toBeVisible();
  await app.focus();
  expect(await app.claudeLog()).toBe("");
  await panel(page).getByRole("button", { name: /Separate folder/ }).click();
  await expect(panel(page)).toContainText("You're logged in");
  await expect(panel(page)).toContainText("name@example.com");
  expect(await app.claudeLog()).toContain(JSON.stringify(join(app.data, "claude")));
});
test("going back from the endpoint on the first start does not ask the same again", async ({ app }) => {
  await app.settings({});
  const page = await app.launch();
  await translator(page).getByRole("button", { name: /An endpoint/ }).click();
  await translator(page).getByRole("radio", { name: "Claude Code" }).click();
  await expect(panel(page)).toContainText("Which Claude account should translate?");
  expect(await app.claudeLog()).toBe("");
});
test("the first login ends with one clear step, without the choices from before", async ({ app }) => {
  const bin = join(app.data, "bin");
  await mkdir(bin);
  await writeFile(join(bin, "konsole"), "#!/bin/sh\n");
  await chmod(join(bin, "konsole"), 0o755);
  app.env = { PATH: `${bin}:${dirname(process.execPath)}:/usr/bin:/bin` };
  await app.claude("auth");
  await app.settings({});
  const page = await app.launch();
  await chooseClaude(page);
  await panel(page).getByRole("button", { name: /Separate folder/ }).click();
  await panel(page).getByRole("button", { name: "Log in" }).click();
  await expect(panel(page)).toContainText("Waiting for the login");
  await expect(panel(page).getByRole("button", { name: /Another folder/ })).toBeHidden();
  await app.claude("ok");
  await app.focus();
  await expect(panel(page)).toContainText("You're logged in");
  await expect(panel(page)).not.toContainText("Waiting for the login");
  await expect(panel(page).getByRole("button")).toHaveText(["Continue"]);
  await panel(page).getByRole("button", { name: "Continue" }).click();
  await expect(panel(page)).toBeHidden();
  await page.getByRole("button", { name: /Usage/ }).click();
  await expect(panel(page).getByRole("button", { name: "Close" })).toBeVisible();
});
test("the computer's own account is used only when chosen", async ({ app }) => {
  await app.settings({});
  const page = await app.launch();
  await chooseClaude(page);
  await panel(page).getByRole("button", { name: /own account/ }).click();
  await expect(panel(page)).toContainText("name@example.com");
  expect(await app.claudeLog()).toContain('"configDir":null');
});
test("the usage row opens the panel with account and usage", async ({ app }) => {
  await app.prepare();
  const page = await app.launch();
  await expect(panel(page)).toBeHidden();
  await page.getByRole("button", { name: /Usage unknown/ }).click();
  await expect(panel(page)).toContainText("name@example.com");
  await expect(panel(page)).toContainText("pro");
  await expect(panel(page)).toContainText("unknown");
  await panel(page).getByRole("button", { name: "Refresh usage" }).click();
  await expect(panel(page)).toContainText(/5 hours\s*21%/);
  await expect(panel(page)).toContainText(/Week\s*43%/);
  await expect(panel(page)).toContainText(/resets/);
  await expect(panel(page)).toContainText(/As of \d/);
  await panel(page).getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("button", { name: /5h 21% · week 43%/ })).toBeVisible();
});
test("a new, empty folder can be chosen and is not logged in", async ({ app }) => {
  await app.prepare();
  const page = await app.launch();
  await page.getByRole("button", { name: /Usage/ }).click();
  await expect(panel(page)).toContainText("name@example.com");
  const folder = join(app.data, "José's new folder");
  await mkdir(folder);
  await app.pickFolder(folder);
  await app.claude("auth");
  await panel(page).getByRole("button", { name: "Change account…" }).click();
  await panel(page).getByRole("button", { name: /Another folder/ }).click();
  await expect(panel(page)).toContainText("Not logged in");
  await expect(panel(page)).toContainText(folder);
  await expect(panel(page).getByRole("button", { name: /Another folder/ })).toBeHidden();
  await expect.poll(async () => (await app.store.loadSettings()).configDir).toEqual({ mode: "folder", path: folder });
});
test("logging in opens a terminal for the chosen folder, and translation continues after it", async ({ app }) => {
  const bin = join(app.data, "bin");
  await mkdir(bin);
  await writeFile(join(bin, "konsole"), `#!/bin/sh\nfor a in "$@"; do echo "$a"; done > "${join(app.data, "terminal")}"\necho "key=$ANTHROPIC_API_KEY" >> "${join(app.data, "terminal")}"\n`);
  await chmod(join(bin, "konsole"), 0o755);
  app.env = { PATH: `${bin}:${dirname(process.execPath)}:/usr/bin:/bin`, ANTHROPIC_API_KEY: "x" };
  await app.claude("auth");
  await app.prepare();
  const page = await app.launch();
  await capture(app, page);
  await expect(page.getByText(/no Claude login/)).toBeVisible();
  await page.getByRole("button", { name: "Account" }).click();
  await panel(page).getByRole("button", { name: "Log in" }).click();
  await expect.poll(() => readFile(join(app.data, "terminal"), "utf8").catch(() => "")).toMatch(/auth\nlogin\nkey=\n$/);
  expect(await readFile(join(app.data, "terminal"), "utf8")).toContain(`\nCLAUDE_CONFIG_DIR=${join(app.data, "claude")}\n`);
  await app.claude("ok");
  await app.focus();
  await expect(panel(page)).toContainText("name@example.com");
  await panel(page).getByRole("button", { name: "Close" }).click();
  await expect(page.getByText("My daughter…")).toBeVisible();
});
test("without a terminal program the command is shown", async ({ app }) => {
  app.env = { PATH: dirname(process.execPath) };
  await app.claude("auth");
  await app.prepare();
  // The stand-in starts through "env", which this PATH lacks, so the login state is unknown here. The button works all the same.
  const page = await app.launch();
  await page.getByRole("button", { name: /Usage/ }).click();
  await panel(page).getByRole("button", { name: "Log in" }).click();
  await expect(panel(page)).toContainText("No terminal program was found");
  await expect(panel(page)).toContainText(/env CLAUDE_CONFIG_DIR='.*claude' '.*fake-claude\.mjs' auth login/);
});
test("a different account pauses translation until it is confirmed", async ({ app }) => {
  await app.prepare({ confirmedAccount: "old@example.com" });
  const page = await app.launch();
  await capture(app, page);
  await expect(page.getByText(/a different Claude account/)).toBeVisible();
  await page.getByRole("button", { name: "Account" }).click();
  await expect(panel(page)).toContainText("name@example.com");
  await panel(page).getByRole("button", { name: "Use this account" }).click();
  await panel(page).getByRole("button", { name: "Close" }).click();
  await expect(page.getByText("My daughter…")).toBeVisible();
});
test("a missing Claude Code is explained", async ({ app }) => {
  await app.prepare({ claudePath: "/nowhere/claude" });
  const page = await app.launch();
  await page.getByRole("button", { name: /Usage/ }).click();
  await expect(panel(page)).toContainText("Claude Code was not found");
  await expect(panel(page).getByRole("button", { name: "How to install it" })).toBeVisible();
});
