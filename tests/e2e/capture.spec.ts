import { readlink } from "node:fs/promises";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { capture as sample } from "../support/samples.ts";
import { expect, test, type App } from "./app.ts";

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
test("a start while the app is quitting starts it again afterwards", async ({ app }) => {
  test.skip(process.platform !== "linux", "Reads the lock of the running app, which is a file only here");
  await app.prepare();
  await app.launch();
  const running = async (): Promise<number> => Number((await readlink(join(app.data, "SingletonLock")).catch(() => "")).split("-").at(-1));
  const first = await running();
  const old = app.electron.process(); // Its window is still loading, which must not get in the way either.
  await app.electron.evaluate(({ app: main, BrowserWindow }) => {
    setImmediate(() => { // The answer to this test has to get out first.
      BrowserWindow.getAllWindows()[0]?.destroy();
      main.emit("second-instance");
    });
  });
  await expect.poll(() => old.exitCode).toBe(0);
  await expect.poll(running).toBeGreaterThan(0);
  const second = await running();
  expect(second).not.toBe(first);
  process.kill(second, "SIGKILL");
  await expect.poll(() => { try { return process.kill(second, 0); } catch { return false; } }).toBe(false);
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
test("Capture waits for a game and a window, and says so even with an old capture in view", async ({ app }) => {
  await app.settings({ configDir: { mode: "own" } });
  let page = await app.launch();
  const button = () => page.getByRole("button", { name: "Capture", exact: true });
  await expect(page.getByText("Name your game to begin")).toBeVisible();
  await expect(button()).toBeDisabled();
  await expect(page.getByRole("button", { name: "Create" })).toBeDisabled();
  await app.close();
  await app.prepare();
  await app.store.addCapture("p1", sample("1"), new Uint8Array([1]));
  page = await app.launch();
  await expect(page.getByText("1 / 1")).toBeVisible();
  await expect(button()).toBeDisabled();
  await page.getByRole("button", { name: "Choose window" }).click();
  await page.getByRole("button", { name: "Test window" }).click();
  await expect(button()).toBeEnabled();
  await expect(page.getByRole("button", { name: "Choose window" })).toBeHidden();
});
test("the capture in view can be deleted, after a question", async ({ app }) => {
  await app.prepare();
  for (const id of ["1", "2"]) await app.store.addCapture("p1", sample(id), new Uint8Array([1]));
  const page = await app.launch();
  await page.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Keep" }).click();
  await expect(page.getByText("2 / 2")).toBeVisible();
  await page.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Delete it" }).click();
  await expect(page.getByText("1 / 1")).toBeVisible();
  await expect.poll(async () => (await app.store.loadCaptures("p1")).captures.map((c) => c.id)).toEqual(["1"]);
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
test("switching the view moves no button", async ({ app }) => {
  await app.prepare();
  const page = await app.launch();
  const places = () => Promise.all(["Previous", "Capture", "Next", "View"].map((name) => page.getByRole("button", { name, exact: true }).boundingBox()));
  const before = await places();
  await page.getByRole("button", { name: "View" }).click();
  await expect(page.getByRole("button", { name: "View" })).toHaveAttribute("aria-pressed", "true");
  expect(await places()).toEqual(before);
});
/** Replaces the game window with a picture that changes only when told to. */
async function stillGame(app: App, page: Page): Promise<(colour: string) => Promise<void>> {
  await page.evaluate(() => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 640, height: 1060, id: "still" });
    document.body.append(canvas);
    navigator.mediaDevices.getDisplayMedia = () => Promise.resolve(canvas.captureStream());
  });
  await app.chooseWindow(page);
  return async (colour) => {
    await page.evaluate((fill) => {
      const context = document.querySelector<HTMLCanvasElement>("#still")?.getContext("2d");
      if (context) { context.fillStyle = fill; context.fillRect(0, 0, 640, 1060); }
    }, colour);
    await page.waitForTimeout(300);
  };
}
test("the picture shows as soon as it is taken, without the text of the one before", async ({ app }) => {
  await app.prepare();
  const page = await app.launch();
  const paint = await stillGame(app, page);
  await paint("red");
  await page.getByRole("button", { name: "Capture", exact: true }).click();
  await expect(page.getByText("My daughter…")).toBeVisible();
  await paint("blue");
  await page.evaluate(() => {
    // Every picture is hashed before it is handed over, so this holds it back.
    const { subtle } = crypto;
    const digest = subtle.digest.bind(subtle);
    const released = new Promise<void>((resolve) => { window.addEventListener("go on", () => { resolve(); }, { once: true }); });
    subtle.digest = async (...options) => {
      await released;
      return digest(...options);
    };
  });
  await page.getByRole("button", { name: "Capture", exact: true }).click();
  const colour = () => page.evaluate(() => {
    const shown = document.querySelector<HTMLCanvasElement>(".picture canvas");
    return shown ? [...shown.getContext("2d")?.getImageData(5, 5, 1, 1).data ?? []] : null;
  });
  await expect.poll(colour).toEqual([0, 0, 255, 255]);
  await expect(page.getByText("My daughter…")).toBeHidden();
  expect((await app.store.loadCaptures("p1")).captures).toHaveLength(1);
  await page.evaluate(() => { window.dispatchEvent(new Event("go on")); });
  await expect(page.getByText("2 / 2")).toBeVisible();
  await expect(page.getByText("My daughter…")).toBeVisible();
});
test("a repeated picture is not translated again, and says so", async ({ app }) => {
  await app.prepare();
  const page = await app.launch();
  const paint = await stillGame(app, page);
  await paint("red");
  const button = page.getByRole("button", { name: "Capture", exact: true });
  await button.click();
  await expect(page.getByText("My daughter…")).toBeVisible();
  await button.click();
  await expect(page.getByText("Same picture as before")).toBeVisible();
  await expect(page.getByText("My daughter…")).toBeVisible();
  await expect(page.getByText("1 / 1")).toBeVisible();
  await paint("blue");
  await button.click();
  await expect(page.getByText("2 / 2")).toBeVisible();
  await expect(page.getByText("Same picture as before")).toBeHidden();
});
test("pictures are not encoded on the page, where Chromium delays that by a second after a click", async ({ app }) => {
  await app.prepare();
  const page = await app.launch();
  await page.evaluate(() => { OffscreenCanvas.prototype.convertToBlob = () => Promise.reject(new Error("on the page")); });
  await app.chooseWindow(page);
  await page.getByRole("button", { name: "Capture", exact: true }).click();
  await expect(page.getByText("My daughter…")).toBeVisible();
});
