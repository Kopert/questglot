import { app, BrowserWindow, nativeImage, session } from "electron";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { findClaude, readAccount } from "../claude/account.ts";
import { ClaudeTranslator } from "../claude/translator.ts";
import { Store } from "../core/store.ts";
import { APP_ID, APP_NAME, DESKTOP_ENTRY } from "../shared/identity.ts";
import { WindowCapture } from "./capture.ts";
import { Controller } from "./controller.ts";
import { dataFolder } from "./data-folder.ts";
import { connectWindow } from "./ipc.ts";
import { openLogin } from "./login.ts";
import { UrlServer } from "./url-server.ts";

const data = dataFolder({ appImage: process.env["APPIMAGE"], program: app.getPath("exe"), usual: app.getPath("userData") });
const isTest = process.env["APP_TEST"] === "1" && !app.isPackaged;
const usesWayland = process.platform === "linux" && process.env["XDG_SESSION_TYPE"] === "wayland" && app.commandLine.getSwitchValue("ozone-platform") !== "x11";

app.setPath("userData", data);
app.setName(APP_NAME);
if (process.platform === "win32") app.setAppUserModelId(APP_ID);
if (process.platform === "linux") app.setDesktopName(DESKTOP_ENTRY);

function createWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 460, height: 900, minWidth: 340, minHeight: 480, title: APP_NAME, backgroundColor: "#15171c", autoHideMenuBar: true,
    webPreferences: {
      preload: join(import.meta.dirname, "../preload/preload.cjs"),
      contextIsolation: true, sandbox: true, nodeIntegration: false,
      backgroundThrottling: false, // The stream has to keep running while a game covers this window.
    },
  });
  window.removeMenu();
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event) => { event.preventDefault(); });
  return window;
}

async function start(): Promise<void> {
  const window = createWindow();
  app.on("second-instance", () => {
    if (window.isMinimized()) window.restore();
    window.show();
    window.focus();
  });

  session.defaultSession.setPermissionRequestHandler((_contents, permission, answer) => { answer(permission === "display-capture"); });
  const capture = new WindowCapture(window, session.defaultSession, { ownList: !usesWayland, test: isTest });
  const store = new Store(data);
  const workDir = join(data, "empty");
  mkdirSync(workDir, { recursive: true });
  const controller: Controller = new Controller({
    urls: new UrlServer((action) => controller.run(action)),
    store, dataFolder: data, now: Date.now,
    grab: (crop) => capture.grab(crop),
    resize: (png, to) => Promise.resolve(nativeImage.createFromBuffer(Buffer.from(png)).resize({ ...to, quality: "best" }).toPNG()),
    findClaude: (override) => findClaude(override, process.env, process.platform),
    readAccount: (claudePath, configDir) => readAccount(claudePath, configDir, process.env),
    openLogin: (options) => openLogin({ ...options, workDir }),
    makeTranslator: (options) => new ClaudeTranslator({ ...options, workDir, baseEnv: process.env, log: (text) => { console.error(text); } }),
  });
  await controller.load();
  connectWindow(window, controller, capture, store);
  window.on("focus", () => { void controller.checkAccountAfterFocus(); });

  let stopped = false;
  app.on("before-quit", (event) => {
    if (stopped) return;
    event.preventDefault();
    stopped = true;
    void controller.stop().finally(() => { app.quit(); });
  });

  await window.loadFile(join(import.meta.dirname, "../renderer/index.html"));
  await controller.checkAccount();
}

if (app.requestSingleInstanceLock()) {
  app.on("window-all-closed", () => { app.quit(); });
  app.whenReady().then(start).catch((error: unknown) => {
    console.error(error);
    app.exit(1);
  });
} else app.quit();
