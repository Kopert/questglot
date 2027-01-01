import { app, BrowserWindow, dialog, globalShortcut, nativeImage, safeStorage, session } from "electron";
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { findClaude, readAccount } from "../claude/account.ts";
import { ClaudeTranslator } from "../claude/translator.ts";
import { Store } from "../core/store.ts";
import { readTestPicture } from "../core/test-picture.ts";
import { listModels } from "../endpoint/models.ts";
import { EndpointTranslator } from "../endpoint/translator.ts";
import { APP_ID, APP_NAME, DESKTOP_ENTRY } from "../shared/identity.ts";
import type { Action } from "../shared/types.ts";
import { WindowCapture } from "./capture.ts";
import { Controller } from "./controller.ts";
import { portableFolder } from "./data-folder.ts";
import { connectWindow } from "./ipc.ts";
import { KeyFile, type Crypt } from "./key-file.ts";
import { openLogin } from "./login.ts";
import { detectDesktop } from "./platform/desktop.ts";
import { Bus } from "./platform/dbus.ts";
import { writeDesktopEntry } from "./platform/kde.ts";
import { KdeShortcuts } from "./platform/kde-shortcuts.ts";
import { canStayOnTop, setOnTop } from "./platform/on-top.ts";
import { measureFrame } from "./platform/window-frame.ts";
import { Shortcuts } from "./shortcuts.ts";
import { UrlServer } from "./url-server.ts";

const portable = portableFolder({ appImage: process.env["APPIMAGE"], program: app.getPath("exe") });
const isPortable = portable !== null;
// Electron creates the usual folder when it is asked for it, so in portable mode it is not asked.
const data = portable ?? app.getPath("userData");
const isTest = process.env["APP_TEST"] === "1" && !app.isPackaged;
const LIST_MS = 15_000;
const desktop = detectDesktop(process.platform, process.env, app.commandLine.getSwitchValue("ozone-platform"));

app.setPath("userData", data);
app.setName(APP_NAME);
if (process.platform === "win32") app.setAppUserModelId(APP_ID);
if (process.platform === "linux") app.setDesktopName(DESKTOP_ENTRY);
const pictureFolder = join(app.getAppPath(), "tools", "model-test", "pictures");
const iconFile = join(app.getAppPath(), "assets", "icon.png");
if (desktop.kde && app.isPackaged) {
  try {
    writeDesktopEntry(process.env["APPIMAGE"] ?? app.getPath("exe"), readFileSync(iconFile), process.env);
  } catch (error) {
    console.error("The desktop entry could not be written, so shortcuts may not work:", error);
  }
}

function createWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 460, height: 900, minWidth: 340, minHeight: 480, title: APP_NAME, icon: iconFile, backgroundColor: "#15171c", autoHideMenuBar: true,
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

/** The system's store for keys belongs to one user on one computer, so a portable folder cannot use it. */
function openKeyStore(): Crypt | null {
  if (isPortable || !safeStorage.isEncryptionAvailable()) return null;
  if (process.platform === "linux" && safeStorage.getSelectedStorageBackend() === "basic_text") return null;
  return { encrypt: (text) => safeStorage.encryptString(text), decrypt: (bytes) => safeStorage.decryptString(Buffer.from(bytes)) };
}

/** Everything is saved by now. `app.relaunch` does nothing in an AppImage, whose files are gone once it has ended. */
function startAgain(): void {
  app.releaseSingleInstanceLock();
  const next = spawn(process.env["APPIMAGE"] ?? process.execPath, process.argv.slice(1), { detached: true, stdio: "ignore" });
  next.on("error", (error) => { console.error("The app could not start again:", error); });
  next.unref();
}

async function start(): Promise<void> {
  const window = createWindow();
  let quitting: "no" | "stopping" | "ready" = "no";
  let startsAgain = false;
  app.on("second-instance", () => {
    if (quitting !== "no" || window.isDestroyed()) {
      startsAgain = true; // The program that was just started has given way to this one, so this one has to come back.
      return;
    }
    if (window.isMinimized()) window.restore();
    window.show();
    window.focus();
  });

  session.defaultSession.setPermissionRequestHandler((_contents, permission, answer) => { answer(permission === "display-capture" || permission === "clipboard-sanitized-write"); });
  const capture = new WindowCapture(window, session.defaultSession, { ownList: !desktop.wayland, test: isTest, behindDialog: (show) => controller.behindDialog(show) });
  const store = new Store(data);
  const workDir = join(data, "empty");
  mkdirSync(workDir, { recursive: true });
  const pressed = (action: Action): void => { void controller.shortcutPressed(action, window.isFocused()); };
  const onChange = (): void => { controller.shortcutsChanged(); };
  const kdeShortcuts = desktop.kde && desktop.wayland ? new KdeShortcuts({
    connect: () => Bus.connect(process.env), pressed, onChange,
    onKeys: (keys) => { void controller.shortcutKeysFound(keys); },
    behindDialog: (show) => controller.behindDialog(show),
    wasAsked: () => controller.settings.shortcutsAsked,
    onAsked: () => { if (!controller.settings.shortcutsAsked) void controller.changeSettings({ shortcutsAsked: true }); },
  }) : null;
  const shortcuts = kdeShortcuts ?? new Shortcuts({
    register: (accelerator, listener) => globalShortcut.register(accelerator, listener),
    unregister: (accelerator) => { globalShortcut.unregister(accelerator); },
    pressed, onChange,
  });
  const controller: Controller = new Controller({
    shortcuts, system: { platform: process.platform, ...desktop },
    onTopPossible: canStayOnTop(desktop), setOnTop: (on) => setOnTop(window, on, desktop),
    urls: new UrlServer((action) => controller.run(action)),
    store, dataFolder: data, now: Date.now,
    grab: (crop, frame) => capture.grab(crop, frame),
    measureFrame: () => measureFrame(capture.chosenId, process.platform),
    resize: (png, to) => Promise.resolve(nativeImage.createFromBuffer(Buffer.from(png)).resize({ ...to, quality: "best" }).toPNG()),
    findClaude: (override) => findClaude(override, process.env, process.platform),
    readAccount: (claudePath, configDir) => readAccount(claudePath, configDir, process.env),
    openLogin: (options) => openLogin({ ...options, workDir }),
    keyFile: new KeyFile(join(data, "endpoint-key.json"), openKeyStore),
    listModels: (connection) => listModels(connection, AbortSignal.timeout(LIST_MS)),
    testPicture: () => readTestPicture(pictureFolder, "small"),
    makeEndpoint: (options) => new EndpointTranslator({ ...options, now: Date.now, log: (text) => { console.error(text); } }),
    makeClaude: (options) => new ClaudeTranslator({ ...options, workDir, baseEnv: process.env, log: (text) => { console.error(text); } }),
  });
  await controller.load();
  connectWindow({ window, controller, capture, store });
  window.on("focus", () => { void controller.checkAccountAfterFocus(); });

  app.on("before-quit", (event) => {
    if (quitting === "ready") return;
    event.preventDefault();
    if (quitting === "stopping") return;
    quitting = "stopping";
    if (kdeShortcuts) kdeShortcuts.close();
    else globalShortcut.unregisterAll();
    void controller.stop().finally(() => {
      quitting = "ready";
      if (startsAgain) startAgain();
      app.quit();
    });
  });

  try {
    await window.loadFile(join(import.meta.dirname, "../renderer/index.html"));
  } catch (error) {
    if (!window.isDestroyed()) throw error;
  }
  if (window.isDestroyed()) return; // Closed before it was ready.
  await controller.windowReady();
  await controller.checkAccount();
}

if (app.requestSingleInstanceLock()) {
  app.on("window-all-closed", () => { app.quit(); });
  app.whenReady().then(start).catch((error: unknown) => {
    console.error(error);
    dialog.showErrorBox(`${APP_NAME} could not start`, `${error instanceof Error ? error.message : String(error)}\n\nIts data is in ${data}`);
    app.exit(1);
  });
} else app.quit();
