import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { App } from "./app.ts";

/** The first start of Electron on a fresh machine can take longer than a test waits, so it happens before the tests. */
export default async function warmUp(): Promise<void> {
  const data = await mkdtemp(join(tmpdir(), "questglot-warm-up-"));
  const app = new App(data);
  try {
    const started = Date.now();
    await app.settings({});
    const page = await app.launch();
    // A trial click waits until the window really draws, and changes nothing.
    await page.getByRole("button", { name: /Claude Code/ }).click({ trial: true, timeout: 60_000 });
    console.log(`The first window took ${String(Date.now() - started)} ms`);
  } finally {
    await app.close();
    await rm(data, { recursive: true, force: true });
  }
}
