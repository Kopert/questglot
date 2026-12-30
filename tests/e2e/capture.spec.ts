import { expect, test } from "./app.ts";

test("pressing Capture shows the translation", async ({ app }) => {
  await app.prepare();
  const page = await app.launch();
  await app.chooseWindow(page);
  await page.getByRole("button", { name: "Capture", exact: true }).click();
  await expect(page.getByText("My daughter…")).toBeVisible();
  await expect(page.getByText("村長「娘が…」")).toBeVisible();
  const { captures } = await app.store.loadCaptures("p1");
  expect(captures).toHaveLength(1);
  expect(captures[0]?.width).toBeGreaterThan(100);
});
test("a second launch brings the first window forward and exits", async ({ app }) => {
  await app.prepare();
  await app.launch();
  await app.electron.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0]?.hide(); });
  expect(await app.secondLaunch()).toBe(0);
  await expect.poll(() => app.electron.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((w) => w.isVisible()))).toEqual([true]);
});
test("the chosen view is kept after closing and reopening", async ({ app }) => {
  await app.prepare();
  const page = await app.launch();
  await page.getByRole("button", { name: "View" }).click();
  await expect(page.getByRole("button", { name: "View" })).toHaveAttribute("aria-pressed", "true");
  await app.close();
  await expect((await app.launch()).getByRole("button", { name: "View" })).toHaveAttribute("aria-pressed", "true");
});
test("picking a whole screen warns first", async ({ app }) => {
  await app.prepare();
  const page = await app.launch();
  await page.getByRole("button", { name: "Window…" }).click();
  await expect(page.getByText("Whole screen, for fullscreen games that aren't listed")).toBeVisible();
  await page.getByRole("button", { name: "Test screen" }).click();
  await expect(page.getByText(/everything on this screen/i)).toBeVisible();
  await page.getByRole("button", { name: "Capture this screen" }).click();
  await expect(page.getByRole("button", { name: "Capture this screen" })).toBeHidden();
  await page.getByRole("button", { name: "Capture", exact: true }).click();
  await expect(page.getByText("My daughter…")).toBeVisible();
});
test("a capture without a window says what is missing", async ({ app }) => {
  await app.prepare();
  const page = await app.launch();
  await page.getByRole("button", { name: "Capture", exact: true }).click();
  await expect(page.getByText("Choose the game window first")).toBeVisible();
});
test("a window that sends no picture yet can be chosen, and its first picture is captured", async ({ app }) => {
  await app.prepare();
  const page = await app.launch();
  await page.evaluate(() => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 640, height: 480, id: "still" });
    document.body.append(canvas);
    navigator.mediaDevices.getDisplayMedia = () => Promise.resolve(canvas.captureStream());
  });
  await app.chooseWindow(page);
  await page.getByRole("button", { name: "Capture", exact: true }).click();
  await page.waitForTimeout(300);
  await page.evaluate(() => { document.querySelector<HTMLCanvasElement>("#still")?.getContext("2d")?.fillRect(0, 0, 640, 480); });
  await expect(page.getByText("My daughter…")).toBeVisible();
});
test("a window that cannot be captured is reported", async ({ app }) => {
  await app.prepare();
  const page = await app.launch();
  await page.evaluate(() => { navigator.mediaDevices.getDisplayMedia = () => Promise.reject(new Error("gone")); });
  await page.getByRole("button", { name: "Window…" }).click();
  await page.getByRole("button", { name: "Test window" }).click();
  await expect(page.getByText("This window could not be captured")).toBeVisible();
});
