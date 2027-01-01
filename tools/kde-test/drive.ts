// Drives the packaged app in the session of session.sh, through its debugging port. Steps are described in docs/kde-testing.md.
import { execFileSync, spawn } from "node:child_process";
import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { newProfile, Store } from "../../src/core/store.ts";
import { ACTIONS, type Action, type PerAction } from "../../src/shared/actions.ts";
import { APP_ID, APP_NAME } from "../../src/shared/identity.ts";

const environment = z.object({ KT_ROOT: z.string(), KT_OUT: z.string(), KT_PORT: z.string() }).parse(process.env);
const root = environment.KT_ROOT;
const data = join(root, "data");
const here = fileURLToPath(new URL(".", import.meta.url));
/** Where KDE's question has its buttons on this screen of 1900 x 1000. Look at a picture when a new Plasma moves them. */
const BUTTONS = { accept: "1062 759", decline: "1160 766" };
const KDE_NAMES: PerAction<string> = { capture: "Capture", previous: "Previous capture", next: "Next capture", view: "Switch view", redo: "Translate again" };

const wait = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms); });
const report = (text: string): void => { console.log(`= ${text}`); };
const input = (command: string): void => { execFileSync("python3", [join(here, "input.py"), command]); };
const actionOf = (name: string | undefined): Action => z.enum(ACTIONS).parse(name);

/** A game and a login, so that nothing is asked at the start. Claude Code is the stand-in of the tests. */
async function prepare(): Promise<void> {
  const store = new Store(data);
  await store.saveProfile(newProfile("p1", "Test game"));
  await store.saveSettings({
    ...await store.loadSettings(), configDir: { mode: "own" }, activeProfile: "p1", confirmedAccount: "name@example.com",
    claudePath: join(here, "../../tests/fake-claude/fake-claude.mjs"),
  });
  await writeFile(join(root, "mode"), "ok");
}

const pages = z.array(z.object({ type: z.string(), webSocketDebuggerUrl: z.string() }));
const answer = z.object({ id: z.number(), result: z.object({ result: z.object({ value: z.unknown().optional() }) }) });

async function findPage(): Promise<string> {
  for (let tries = 0; tries < 60; tries += 1) {
    try {
      const page = pages.parse(await (await fetch(`http://127.0.0.1:${environment.KT_PORT}/json`)).json()).find((p) => p.type === "page");
      if (page) return page.webSocketDebuggerUrl;
    } catch { /* not started yet */ }
    await wait(250);
  }
  throw new Error("The app did not start");
}

/** Gives a function that runs code in the window of the app. */
async function connect(): Promise<(code: string) => Promise<unknown>> {
  const socket = new WebSocket(await findPage());
  await new Promise<void>((resolve, reject) => {
    socket.addEventListener("open", () => { resolve(); });
    socket.addEventListener("error", () => { reject(new Error("The window cannot be reached")); });
  });
  const waiting = new Map<number, (value: unknown) => void>();
  socket.addEventListener("message", (event) => {
    const { data: message } = answer.safeParse(JSON.parse(String(event.data)));
    if (message) waiting.get(message.id)?.(message.result.result.value);
  });
  let requests = 0;
  return (code) => new Promise((resolve) => {
    requests += 1;
    waiting.set(requests, resolve);
    socket.send(JSON.stringify({ id: requests, method: "Runtime.evaluate", params: { expression: code, awaitPromise: true, returnByValue: true, userGesture: true } }));
  });
}

const shortcuts = z.record(z.string(), z.object({ accelerator: z.string().nullable(), state: z.string(), presses: z.number() }));

async function steps(label: string, list: readonly string[]): Promise<void> {
  const evaluate = await connect();
  await wait(2500); // The app contacts KDE after its window is there.
  const keys = async (): Promise<z.infer<typeof shortcuts>> => shortcuts.parse(await evaluate("questglot.state().then((state) => state.shortcuts)"));
  const expect = (what: string, found: unknown, wanted: unknown): void => {
    const isRight = found === wanted;
    report(`${isRight ? "ok    " : "FAILED"} ${label}: ${what} is ${String(found)}${isRight ? "" : `, expected ${String(wanted)}`}`);
  };
  for (const step of list) {
    const [name, one = "", two = ""] = step.split("~");
    switch (name) {
      case "accept": case "decline": input(`click ${BUTTONS[name]}`); await wait(1200); break;
      case "press": input(`key ${one}`); await wait(200); break;
      case "on-top": void evaluate(`questglot.command(${JSON.stringify({ type: "set-on-top", on: one === "on" })})`); await wait(1200); break;
      case "state": { // Checks one plain value of the state.
        const state = z.record(z.string(), z.unknown()).parse(await evaluate("questglot.state()"));
        expect(one, String(state[one]), two);
        break;
      }
      case "click-button": await evaluate(`[...document.querySelectorAll("button")].find((button) => button.textContent === ${JSON.stringify(one)})?.click()`); await wait(1200); break;
      case "stream": await evaluate("questglot.streaming(true)"); break;
      case "kwin": if (one === "back") await rm(join(root, "no-kwin"), { force: true }); break;
      case "other-window": spawn("konsole", ["-e", "sleep", "60"], { stdio: "ignore", detached: true }).unref(); await wait(1500); break;
      case "folder": void evaluate('questglot.command({ type: "choose-folder", choice: "other" })'); await wait(1500); break;
      case "wait": await wait(Number(one)); break;
      case "picture": execFileSync("spectacle", ["-b", "-n", "-f", "-o", join(environment.KT_OUT, `${label}-${one}.png`)]); break;
      // Not awaited: the first one waits for the answer to KDE's question.
      case "set": void evaluate(`questglot.command(${JSON.stringify({ type: "set-shortcut", action: actionOf(one), accelerator: two === "" ? null : two })})`); await wait(1500); break;
      case "kde-key": { // The way KDE's settings change a key. The number is the one KDE uses.
        const action = actionOf(one);
        execFileSync("gdbus", ["call", "--session", "--dest", "org.kde.kglobalaccel", "--object-path", "/kglobalaccel", "--method", "org.kde.KGlobalAccel.setForeignShortcutKeys",
          `['${APP_ID}','${action}','${APP_NAME}','${KDE_NAMES[action]}']`, `[([${two}, 0, 0, 0],)]`]);
        await wait(700);
        break;
      }
      case "key": expect(`the key for ${one}`, (await keys())[one]?.accelerator ?? "", two); break;
      case "presses": expect(`presses of ${one}`, (await keys())[one]?.presses, Number(two)); break;
      case "saved": {
        const saved = z.object({ shortcuts: z.record(z.string(), z.string().nullable()) }).parse(JSON.parse(await readFile(join(data, "settings.json"), "utf8")));
        expect(`the saved key for ${one}`, saved.shortcuts[one] ?? "", two);
        break;
      }
      default: throw new Error(`Unknown step ${step}`);
    }
  }
}

const [task, label = "", ...rest] = process.argv.slice(2);
if (task === "prepare") await prepare();
else await steps(label, rest);
process.exit();
