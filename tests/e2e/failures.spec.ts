import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "./app.ts";

test("a setting that cannot be saved is reported, and can be saved later", async ({ app }) => {
  await app.prepare();
  const page = await app.launch();
  const file = join(app.data, "settings.json");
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
