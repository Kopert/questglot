import { chmod, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { capture } from "../support/samples.ts";
import { expect, test } from "./app.ts";

test("a setting that cannot be saved is reported, and can be saved later", async ({ app }) => {
  await app.prepare();
  const page = await app.launch();
  const file = join(app.data, "settings.json");
  // The start saves the account that it found. Only then is the file left alone.
  await expect.poll(async () => (await app.store.loadSettings()).confirmedAccount).toBe("name@example.com");
  await rm(file);
  await mkdir(join(file, "in the way"), { recursive: true });
  await page.getByRole("button", { name: "View" }).click();
  await expect(page.getByRole("button", { name: "View" })).toHaveAttribute("aria-pressed", "true");
  const notice = page.getByText(/could not be saved/);
  await expect(notice).toBeVisible();
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(notice).toBeVisible();
  await rm(file, { recursive: true });
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(notice).toBeHidden();
  expect((await app.store.loadSettings()).overlay).toBe(true);
});
test("damaged settings are explained, and the others are kept", async ({ app }) => {
  await app.prepare({ overlay: true });
  const file = join(app.data, "settings.json");
  await writeFile(file, (await readFile(file, "utf8")).replace(/"onTop": \w+/, '"onTop": 7'));
  const page = await app.launch();
  await expect(page.getByText(/Some settings were damaged/)).toBeVisible();
  await expect(page.getByRole("button", { name: "View" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "OK" }).click();
  await expect(page.getByText(/settings were damaged/)).toBeHidden();
});
test("a capture that cannot be deleted comes back, and Settings says so", async ({ app }) => {
  test.skip(process.platform === "win32", "Folders cannot be made read-only this way");
  await app.prepare();
  await app.store.addCapture("p1", capture("a"), new Uint8Array([137, 80, 78, 71]));
  const folder = join(app.data, "profiles", "p1", "captures");
  await chmod(folder, 0o555);
  const page = await app.launch();
  await page.getByRole("button", { name: "Settings" }).click();
  const settings = page.getByRole("region", { name: "Settings" });
  await settings.getByRole("button", { name: "Delete", exact: true }).click();
  await settings.getByRole("button", { name: "Delete it" }).click();
  await expect(settings.getByText("The capture could not be deleted.")).toBeInViewport();
  await app.electron.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0]?.setContentSize(340, 760); });
  await expect.poll(() => page.evaluate(() => innerWidth)).toBe(340);
  await expect(settings.getByRole("button", { name: "OK" })).toBeInViewport({ ratio: 1 });
  await expect(settings.getByText("1 / 1")).toBeVisible();
  await chmod(folder, 0o755);
  await settings.getByRole("button", { name: "Delete", exact: true }).click();
  await settings.getByRole("button", { name: "Delete it" }).click();
  await expect(settings.getByText("The capture could not be deleted.")).toBeHidden();
  await expect(settings.getByText("No captures yet.")).toBeVisible();
});
