import { _electron, expect, test as base, type ElectronApplication, type Page } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { newProfile, Store, type Settings } from "../../src/core/store.ts";

const project = fileURLToPath(new URL("../..", import.meta.url));
const fake = join(project, "tests/fake-claude/fake-claude.mjs");
const electronPath: unknown = createRequire(import.meta.url)("electron");

/** The real app with the stand-in for Claude, in its own data folder. The app's own window plays the game. */
export class App {
  readonly data: string;
  readonly #open: ElectronApplication[] = [];
  /** Extra environment for the next launch. */
  env: Record<string, string> = {};

  constructor(data: string) {
    this.data = data;
  }

  get store(): Store {
    return new Store(this.data);
  }

  #start(): { args: string[]; env: Record<string, string> } {
    const env = Object.fromEntries(Object.entries(process.env).flatMap(([k, v]) => (v === undefined ? [] : [[k, v]])));
    return {
      args: [project, `--user-data-dir=${this.data}`, "--ozone-platform=x11"],
      env: { ...env, APP_TEST: "1", FAKE_CLAUDE: join(this.data, "fake-mode"), FAKE_CLAUDE_LOG: join(this.data, "fake-log"), ...this.env },
    };
  }

  async claude(mode: string): Promise<void> {
    await writeFile(join(this.data, "fake-mode"), mode);
  }

  async claudeLog(): Promise<string> {
    return readFile(join(this.data, "fake-log"), "utf8").catch(() => "");
  }

  /** Skips the first-start choices: the stand-in is "installed", a folder is chosen and there is one profile. */
  async prepare(change: Partial<Settings> = {}): Promise<void> {
    // The app captures its own tall window, so this cuts out a part shaped like a game.
    await this.store.saveProfile({ ...newProfile("p1", "Test game"), crop: { top: 0, right: 0, bottom: 580, left: 0 } });
    await this.settings({ configDir: { mode: "own" }, activeProfile: "p1", ...change });
  }

  async settings(change: Partial<Settings>): Promise<void> {
    await this.store.saveSettings({ ...await this.store.loadSettings(), claudePath: fake, ...change });
  }

  async launch(): Promise<Page> {
    const app = await _electron.launch(this.#start());
    this.#open.push(app);
    const page = await app.firstWindow();
    page.setDefaultTimeout(Number(process.env["E2E_WAIT"] ?? 5000));
    return page;
  }

  get electron(): ElectronApplication {
    const app = this.#open.at(-1);
    if (!app) throw new Error("The app is not running");
    return app;
  }

  async close(): Promise<void> {
    await this.#open.pop()?.close();
  }

  /** Starts the program a second time and waits for it to exit. */
  secondLaunch(): Promise<number | null> {
    const { args, env } = this.#start();
    return new Promise((resolve, reject) => {
      const child = spawn(String(electronPath), args, { env, stdio: "ignore" });
      child.on("error", reject);
      child.on("exit", resolve);
    });
  }

  /** Answers the next folder dialog, since tests cannot click in it. */
  async pickFolder(path: string): Promise<void> {
    await this.electron.evaluate(({ dialog }, folder) => {
      dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [folder] });
    }, path);
  }

  async focus(): Promise<void> {
    await this.electron.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0]?.emit("focus"); });
  }

  async chooseWindow(page: Page): Promise<void> {
    await page.getByRole("button", { name: "Window…" }).click();
    await page.getByRole("button", { name: "Test window" }).click();
    await expect(page.getByRole("button", { name: "Test window" })).toBeHidden();
  }
}

export const test = base.extend<{ app: App }>({
  // eslint-disable-next-line no-empty-pattern -- Playwright requires this form
  app: async ({}, use) => {
    const data = await mkdtemp(join(tmpdir(), "questglot José "));
    const app = new App(data);
    await app.claude("ok");
    await use(app);
    await app.close();
    await rm(data, { recursive: true, force: true });
  },
});
export { expect };
