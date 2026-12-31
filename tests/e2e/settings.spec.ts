import type { Page } from "@playwright/test";
import { capture as sample } from "../support/samples.ts";
import { newProfile } from "../../src/core/store.ts";
import { expect, test, type App } from "./app.ts";

const settings = (page: Page) => page.getByRole("region", { name: "Settings" });
const games = (page: Page) => page.getByRole("combobox", { name: "Game" });
const png = new Uint8Array([1]);
async function open(app: App): Promise<Page> {
  const page = await app.launch();
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(settings(page)).toBeVisible();
  return page;
}
async function openShared(app: App): Promise<Page> {
  const page = await open(app);
  await settings(page).getByRole("tab", { name: "Questglot" }).click();
  return page;
}
const profile = async (app: App) => (await app.store.listProfiles()).find((p) => p.id === "p1");

test("the first game profile is created from the main window", async ({ app }) => {
  await app.settings({ configDir: { mode: "own" } });
  const page = await app.launch();
  await page.getByRole("textbox", { name: "Name of the game" }).fill("First game");
  await page.getByRole("button", { name: "Create" }).click();
  await expect(games(page)).toHaveValue(/.+/);
  await expect(games(page).locator("option:checked")).toHaveText("First game");
});
test("profiles keep separate histories and can be renamed and deleted", async ({ app }) => {
  await app.prepare();
  await app.store.addCapture("p1", sample("1"), png);
  const page = await app.launch();
  await expect(page.getByText("1 / 1", { exact: true })).toBeVisible();
  await games(page).selectOption({ label: "New game…" });
  await page.getByRole("textbox", { name: "Name of the game" }).fill("Second");
  await page.getByRole("button", { name: "Create" }).click();
  await expect(page.getByText("0 / 0")).toBeVisible();
  await page.getByRole("button", { name: "Settings" }).click();
  await settings(page).getByRole("textbox", { name: "Name", exact: true }).fill("Renamed");
  await settings(page).getByRole("textbox", { name: "Name", exact: true }).press("Enter");
  await expect(games(page).locator("option:checked")).toHaveText("Renamed");
  await settings(page).getByRole("button", { name: "Delete this game" }).click();
  await expect(settings(page)).toContainText("cannot be undone");
  expect(await app.store.listProfiles()).toHaveLength(2);
  await settings(page).getByRole("button", { name: "Delete with all captures" }).click();
  await expect(games(page).locator("option:checked")).toHaveText("Test game");
  await expect(page.getByText("1 / 1", { exact: true }).first()).toBeVisible();
  expect(await app.store.listProfiles()).toHaveLength(1);
});
test("settings of the game and of the whole app are apart", async ({ app }) => {
  await app.prepare();
  const page = await open(app);
  const [game, shared] = [settings(page).getByRole("tab", { name: "Game: Test game" }), settings(page).getByRole("tab", { name: "Questglot" })];
  const heading = (name: string) => settings(page).getByRole("heading", { name });
  await expect(game).toHaveAttribute("aria-selected", "true");
  await expect(heading("Crop")).toBeVisible();
  await expect(heading("Shortcuts")).toBeHidden();
  await heading("History").scrollIntoViewIfNeeded();
  await shared.click();
  await expect(shared).toHaveAttribute("aria-selected", "true");
  await expect(settings(page)).toContainText("These apply to all games");
  for (const name of ["Shortcuts", "URLs", "Translator"]) await expect(heading(name)).toBeVisible();
  await expect(heading("Crop")).toBeHidden();
  expect(await settings(page).evaluate((panel) => panel.scrollTop)).toBe(0);
  await page.keyboard.press("ArrowLeft");
  await expect(game).toBeFocused();
  await expect(heading("Crop")).toBeVisible();
});
test("without a game only the settings of the app are there", async ({ app }) => {
  await app.settings({ configDir: { mode: "own" } });
  const page = await open(app);
  await expect(settings(page).getByRole("tab", { name: "Game" })).toBeDisabled();
  await expect(settings(page).getByRole("heading", { name: "Shortcuts" })).toBeVisible();
});
test("a long game name keeps both tabs in view", async ({ app }) => {
  await app.prepare();
  await app.store.saveProfile(newProfile("p1", "A very long name ".repeat(5).trim()));
  const page = await open(app);
  await app.electron.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0]?.setContentSize(340, 600); });
  await expect.poll(() => page.evaluate(() => innerWidth)).toBe(340);
  const box = await settings(page).getByRole("tab", { name: "Questglot" }).boundingBox();
  expect((box?.x ?? 0) + (box?.width ?? 999)).toBeLessThanOrEqual(340);
  expect(box?.height).toBeLessThan(45);
});
test("nothing in the settings is wider than the smallest window", async ({ app }) => {
  await app.prepare();
  const page = await app.launch();
  await app.electron.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0]?.setContentSize(340, 760); });
  await page.getByRole("button", { name: "Settings" }).click();
  const tooWide = () => settings(page).evaluate((panel) => panel.scrollWidth - panel.clientWidth);
  for (const name of [/^Game/, "Questglot"]) {
    await settings(page).getByRole("tab", { name }).click();
    await expect.poll(tooWide).toBe(0);
  }
});
test("languages are saved, and an empty source language means automatic", async ({ app }) => {
  await app.prepare();
  const page = await open(app);
  await settings(page).getByRole("textbox", { name: "Translate into" }).fill("Portuguese");
  await settings(page).getByRole("textbox", { name: "Language of the game" }).fill("Japanese");
  await settings(page).getByRole("textbox", { name: "Language of the game" }).blur();
  await expect.poll(() => profile(app)).toMatchObject({ targetLanguage: "Portuguese", sourceLanguage: "Japanese" });
  await settings(page).getByRole("textbox", { name: "Language of the game" }).fill("");
  await settings(page).getByRole("textbox", { name: "Translate into" }).fill(" ");
  await settings(page).getByRole("textbox", { name: "Translate into" }).blur();
  await expect.poll(() => profile(app)).toMatchObject({ targetLanguage: "Portuguese", sourceLanguage: null });
});
test("the crop is shown on the live picture and saved", async ({ app }) => {
  await app.prepare();
  const page = await app.launch();
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(settings(page)).toContainText("Choose the game window to see the crop");
  await settings(page).getByRole("button", { name: "Close" }).click();
  await app.chooseWindow(page);
  await page.getByRole("button", { name: "Settings" }).click();
  const kept = settings(page).locator(".kept");
  await expect(kept).toBeVisible();
  const before = await kept.boundingBox();
  await settings(page).getByRole("spinbutton", { name: "Bottom" }).fill("0");
  await settings(page).getByRole("spinbutton", { name: "Top" }).fill("31");
  await expect.poll(() => profile(app)).toMatchObject({ crop: { top: 31, right: 0, bottom: 0, left: 0 } });
  await expect.poll(async () => (await kept.boundingBox())?.height).toBeGreaterThan((before?.height ?? 0) * 1.5);
});
test("facts can be added, edited and deleted, and an edited one is locked", async ({ app }) => {
  await app.prepare();
  await app.store.saveProfile({ ...newProfile("p1", "Test game"), facts: [{ id: "f1", text: "From Claude", locked: false }] });
  const page = await open(app);
  const facts = settings(page).getByRole("list", { name: "Known facts" });
  await settings(page).getByRole("textbox", { name: "New fact" }).fill("Mine");
  await settings(page).getByRole("button", { name: "Add" }).click();
  await expect(facts.getByRole("listitem")).toHaveCount(2);
  await facts.getByRole("textbox").first().fill("Edited");
  await facts.getByRole("textbox").first().press("Enter");
  await expect.poll(async () => (await profile(app))?.facts).toEqual([{ id: "f1", text: "Edited", locked: true }, { id: "f2", text: "Mine", locked: true }]);
  await facts.getByRole("button", { name: "Delete" }).first().click();
  await expect(facts.getByRole("listitem")).toHaveCount(1);
  await settings(page).getByRole("textbox", { name: "New fact" }).fill("x".repeat(1999));
  await settings(page).getByRole("button", { name: "Add" }).click();
  await expect(settings(page)).toContainText("There is no room for this fact");
  await expect(facts.getByRole("listitem")).toHaveCount(1);
});
test("captures can be looked through and deleted", async ({ app }) => {
  await app.prepare();
  for (const id of ["1", "2", "3"]) await app.store.addCapture("p1", sample(id), png);
  const page = await open(app);
  await expect(settings(page)).toContainText("3 / 3");
  await settings(page).getByRole("button", { name: "Previous" }).click();
  await expect(settings(page)).toContainText("2 / 3");
  await settings(page).getByRole("button", { name: "Delete", exact: true }).click();
  const [question, yes] = [settings(page).getByText("Delete this capture?"), settings(page).getByRole("button", { name: "Delete it" })];
  expect((await yes.boundingBox())?.height).toBeLessThan(40);
  expect((await question.boundingBox())?.height).toBeLessThan(40);
  await yes.click();
  await expect.poll(async () => (await app.store.loadCaptures("p1")).captures.map((c) => c.id)).toEqual(["1", "3"]);
});
test("model and Claude path are saved and used", async ({ app }) => {
  await app.prepare();
  const page = await openShared(app);
  await settings(page).getByRole("combobox", { name: "Model" }).selectOption("opus");
  await expect.poll(async () => (await app.store.loadSettings()).model).toBe("opus");
  await settings(page).getByRole("textbox", { name: "Path of Claude Code" }).fill("/nowhere/claude");
  await settings(page).getByRole("textbox", { name: "Path of Claude Code" }).press("Enter");
  await expect(settings(page)).toContainText("Claude Code was not found");
});
test("a shortcut is set by pressing it, lights up with each press, and is cleared", async ({ app }) => {
  await app.prepare();
  const page = await openShared(app);
  await app.electron.evaluate(({ globalShortcut }) => {
    const pressed: Record<string, () => void> = {};
    globalShortcut.register = (name: unknown, press: () => void) => { pressed[String(name)] = press; Object.assign(globalThis, { pressed }); return true; };
  });
  const press = (name: string): Promise<void> => app.electron.evaluate((_electron, wanted) => {
    const all: unknown = Reflect.get(globalThis, "pressed");
    const one: unknown = typeof all === "object" && all ? Reflect.get(all, wanted) : null;
    if (typeof one === "function") Reflect.apply(one, undefined, []);
  }, name);
  const row = settings(page).getByRole("group", { name: "Capture" });
  const set = row.getByRole("button", { name: "Set" });
  const recording = row.getByRole("button", { name: "Press the keys…" });
  await set.click();
  await page.keyboard.press("Control+Alt+F9");
  await expect(row).toContainText("switches to a text console");
  await set.click();
  await page.keyboard.press("Control+CapsLock");
  await expect(row).toContainText("This key cannot be used");
  await set.click();
  await recording.click();
  await expect(recording).toBeHidden();
  await set.click();
  await page.keyboard.press("Control+Backquote");
  await expect(row).toContainText("Ctrl+`");
  const height = (await row.boundingBox())?.height;
  await expect(row.getByTestId("flash")).toHaveCount(0);
  await press("Control+`");
  await expect(row.getByTestId("flash")).toHaveAttribute("data-presses", "1");
  await press("Control+`");
  await expect(row.getByTestId("flash")).toHaveAttribute("data-presses", "2");
  expect((await row.boundingBox())?.height).toBe(height);
  // The same keys again: some systems hand them only to the shortcut and not to the window.
  await set.click();
  await page.keyboard.press("Control+Backquote");
  await expect(recording).toBeHidden();
  await set.click();
  await press("Control+`");
  await expect(recording).toBeHidden();
  const next = settings(page).getByRole("group", { name: "Next" });
  await next.getByRole("button", { name: "Set" }).click();
  await press("Control+`");
  await expect(next).toContainText("already used for another action");
  await expect.poll(async () => (await app.store.loadSettings()).shortcuts).toMatchObject({ capture: "Control+`", next: null });
  await row.getByRole("button", { name: "Clear" }).click();
  await expect(row).not.toContainText("Ctrl+`");
  // With the shortcuts in view a press is only a test. On the other tab it does its work.
  await app.electron.evaluate(({ BrowserWindow }) => { for (const window of BrowserWindow.getAllWindows()) window.isFocused = () => true; });
  const view = settings(page).getByRole("group", { name: "View" });
  await view.getByRole("button", { name: "Set" }).click();
  await page.keyboard.press("Control+7");
  await expect(view).toContainText("Ctrl+7");
  await press("Control+7");
  await expect(view.getByTestId("flash")).toHaveAttribute("data-presses", "1");
  expect((await app.store.loadSettings()).overlay).toBe(false);
  await settings(page).getByRole("tab", { name: "Game: Test game" }).click();
  await press("Control+7");
  await expect.poll(async () => (await app.store.loadSettings()).overlay).toBe(true);
});
test("URLs can be switched on, copied and replaced", async ({ app }) => {
  await app.prepare();
  const page = await openShared(app);
  await settings(page).getByRole("spinbutton", { name: "Port" }).fill("48173");
  await settings(page).getByRole("spinbutton", { name: "Port" }).press("Enter");
  await settings(page).getByRole("checkbox", { name: "Allow URLs" }).click();
  await expect(settings(page).getByRole("checkbox", { name: "Allow URLs" })).toBeChecked();
  await settings(page).getByRole("button", { name: "Copy the URL for View" }).click();
  await expect(settings(page).getByRole("button", { name: "Copied" })).toBeVisible();
  const url = await app.electron.evaluate(({ clipboard }) => clipboard.readText());
  expect(url).toMatch(/^http:\/\/127\.0\.0\.1:48173\/[0-9a-f]{48}\/view$/);
  await expect.poll(() => fetch(url).then((reply) => reply.status, () => "closed")).toBe(200);
  await expect.poll(async () => (await app.store.loadSettings()).overlay).toBe(true);
  await settings(page).getByRole("button", { name: "Replace the secret" }).click();
  await expect.poll(() => fetch(url).then((reply) => reply.status, () => "closed")).toBe(404);
  await settings(page).getByRole("checkbox", { name: "Allow URLs" }).click();
  await expect.poll(() => fetch(url).then(() => "open", () => "closed")).toBe("closed");
});
