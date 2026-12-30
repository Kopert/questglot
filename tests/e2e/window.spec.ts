import type { Page } from "@playwright/test";
import { expect, test, type App } from "./app.ts";

async function open(app: App, mode: string, captures = 1): Promise<Page> {
  await app.claude(mode);
  await app.prepare();
  const page = await app.launch();
  await app.electron.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0]?.setContentSize(420, 900); });
  await app.chooseWindow(page);
  for (let i = 1; i <= captures; i += 1) {
    // A picture equal to the last one is not captured again, so this waits until the stream shows something new.
    await expect(async () => {
      await page.getByRole("button", { name: "Capture", exact: true }).click();
      await expect(page.getByText(new RegExp(`^${String(i)} / ${String(i)}`))).toBeVisible({ timeout: 1500 });
    }).toPass({ timeout: 10_000 });
  }
  return page;
}
const view = (page: Page) => page.getByRole("button", { name: "View" });
const text = (page: Page) => page.getByRole("region", { name: "Text" });
const picture = (page: Page) => page.getByRole("img", { name: "Capture" });

test("everything fits a narrow window, in order", async ({ app }) => {
  const page = await open(app, "ok");
  await expect(picture(page)).toBeVisible();
  const places = [picture(page), page.getByRole("button", { name: "Previous" }), page.getByText("1 / 1"), text(page), page.getByText("5h 21% · week 43%")];
  const tops: number[] = [];
  for (const place of places) tops.push((await place.boundingBox())?.y ?? -1);
  expect(tops).toEqual(tops.toSorted((a, b) => a - b));
  expect((await picture(page).boundingBox())?.width).toBeGreaterThan(395);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  await expect(page.getByText("name@example.com")).toBeVisible();
});
test("View changes the picture and leaves the text", async ({ app }) => {
  const page = await open(app, "ok");
  const overlay = page.locator(".overlay");
  await expect(overlay).toHaveCount(0);
  await view(page).click();
  await expect(overlay).toContainText("My daughter…");
  await expect(text(page)).toContainText("My daughter…");
  await expect(text(page)).toContainText("村長「娘が…」");
  // The test windows share one pointer, so another one opening can end the hover.
  await expect(async () => {
    await overlay.hover();
    await expect(overlay).toHaveCSS("opacity", "0", { timeout: 500 });
  }).toPass();
});
test("waiting captures are counted and the newest is shown", async ({ app }) => {
  const page = await open(app, "hang");
  await expect(text(page)).toContainText("Translating…");
  await expect(page.getByText("1 / 1 · 1 waiting")).toBeVisible();
});
test("a capture without text says so", async ({ app }) => {
  await expect(text(await open(app, "no-text"))).toContainText("No text found");
});
test("a corrected capture is marked", async ({ app }) => {
  const page = await open(app, "corrects", 2);
  await expect(text(page)).toContainText("My daughter…");
  await page.getByRole("button", { name: "Previous" }).click();
  await expect(text(page)).toContainText("The corrected line");
  await expect(text(page)).toContainText("updated");
});
test("a failed capture shows why and can be tried again", async ({ app }) => {
  const page = await open(app, "malformed");
  await expect(text(page)).toContainText("The answer could not be read");
  await app.claude("ok");
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(text(page)).toContainText("My daughter…");
});
test("a good translation can be redone, and stays when that fails", async ({ app }) => {
  const page = await open(app, "ok");
  const redo = page.getByRole("button", { name: "Redo" });
  await expect(text(page)).toContainText("My daughter…");
  const before = (await app.claudeLog()).length;
  await redo.click();
  await expect.poll(async () => (await app.claudeLog()).length).toBeGreaterThan(before);
  await expect(redo).toBeEnabled();
  await app.claude("malformed");
  await redo.click();
  await expect(text(page)).toContainText("The new try failed. The answer could not be read.");
  await expect(text(page)).toContainText("My daughter…");
  await app.claude("ok");
  await redo.click();
  await expect(text(page)).not.toContainText("The new try failed");
});
test("a usage limit is explained, with a way to continue", async ({ app }) => {
  const page = await open(app, "limit");
  await expect(page.getByText(/Usage limit reached/)).toBeVisible();
  await app.claude("ok");
  await page.getByRole("button", { name: "Resume" }).click();
  await expect(text(page)).toContainText("My daughter…");
});
test("text from Claude is never treated as HTML", async ({ app }) => {
  const page = await open(app, "html");
  await expect(text(page)).toContainText("<b>x</b>");
  await view(page).click();
  await expect(page.locator(".overlay")).toContainText("<b>x</b>");
});

test("the bottom row stays on one line at the first size", async ({ app }) => {
  const page = await open(app, "ok");
  await app.electron.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0]?.setContentSize(460, 900); });
  const usage = page.getByText("5h 21% · week 43%");
  await expect(usage).toBeVisible();
  expect((await usage.boundingBox())?.height).toBeLessThan(24);
  const middle = async (name: RegExp): Promise<number> => {
    const box = await page.locator("footer").getByRole("button", { name }).boundingBox();
    return (box?.y ?? 0) + (box?.height ?? 0) / 2;
  };
  expect(Math.abs(await middle(/5h/) - await middle(/Settings/))).toBeLessThan(2);
});
