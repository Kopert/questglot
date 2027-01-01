import { dialog, ipcMain, shell, type BrowserWindow } from "electron";
import { z } from "zod";
import type { Store } from "../core/store.ts";
import { command, type Command } from "../shared/commands.ts";
import type { WindowCapture } from "./capture.ts";
import type { Controller } from "./controller.ts";

const side = z.int().min(1).max(20_000);
const frame = z.object({ png: z.instanceof(Uint8Array), width: side, height: side }).nullable();

interface Connection {
  window: BrowserWindow;
  controller: Controller;
  capture: WindowCapture;
  store: Store;
}

const INSTALL_PAGE = "https://claude.com/claude-code";

async function chooseFolder(window: BrowserWindow, controller: Controller, choice: "own" | "default" | "other"): Promise<void> {
  if (choice !== "other") { await controller.chooseFolder({ mode: choice }); return; }
  const { canceled, filePaths } = await controller.behindDialog(() => dialog.showOpenDialog(window, {
    title: "Folder for the Claude login", properties: ["openDirectory", "createDirectory", "showHiddenFiles"] }));
  const [path] = filePaths;
  if (!canceled && path) await controller.chooseFolder({ mode: "folder", path });
}

async function perform({ window, controller }: Pick<Connection, "window" | "controller">, request: Command): Promise<void> {
  switch (request.type) {
    case "run": await controller.run(request.action); break;
    case "resume": controller.resume(); break;
    case "save-again": await controller.saveAgain(); break;
    case "settings-reset-seen": controller.settingsResetSeen(); break;
    case "not-deleted-seen": controller.notDeletedSeen(); break;
    case "choose-folder": await chooseFolder(window, controller, request.choice); break;
    case "check-account": await controller.checkAccount(); break;
    case "confirm-account": await controller.confirmAccount(); break;
    case "refresh-usage": await controller.refreshUsage(); break;
    case "set-on-top": await controller.setOnTop(request.on); break;
    case "leave-on-top": await controller.leaveOnTop(); break;
    case "set-shortcut": await controller.setShortcut(request.action, request.accelerator); break;
    case "try-shortcuts": controller.setTryingShortcuts(request.on); break;
    case "change-urls": await controller.changeUrls({
      ...(request.enabled === undefined ? {} : { enabled: request.enabled }), ...(request.port === undefined ? {} : { port: request.port }),
      ...(request.newSecret ? { secret: "new" as const } : {}) }); break;
    case "create-profile": await controller.createProfile(request.name); break;
    case "open-profile": await controller.openProfile(request.id); break;
    case "delete-profile": await controller.deleteProfile(request.id); break;
    case "change-profile": await controller.changeProfile((profile) => ({
      ...profile, name: request.name ?? profile.name, targetLanguage: request.targetLanguage ?? profile.targetLanguage, crop: request.crop ?? profile.crop, autoCrop: request.autoCrop ?? profile.autoCrop,
      sourceLanguage: request.sourceLanguage === undefined ? profile.sourceLanguage : request.sourceLanguage })); break;
    case "save-fact": await controller.saveFact(request.id, request.text); break;
    case "delete-fact": await controller.deleteFact(request.id); break;
    case "delete-capture": await controller.deleteCapture(request.id); break;
    case "set-model": await controller.changeSettings({ model: request.model }); break;
    case "set-claude-path": await controller.changeSettings({ claudePath: request.path }); break;
    case "set-translator": await controller.setTranslator(request.translator); break;
    case "set-endpoint": await controller.setEndpoint({
      ...(request.address === undefined ? {} : { address: request.address }), ...(request.model === undefined ? {} : { model: request.model }) }); break;
    case "set-endpoint-key": await controller.setEndpointKey(request.key); break;
    case "open-install-page": await shell.openExternal(INSTALL_PAGE); break;
  }
}

/** Connects the window to the app. Whatever arrives from the page is checked first. */
export function connectWindow({ window, controller, capture, store }: Connection): void {
  const handle = (channel: string, answer: (...args: unknown[]) => unknown): void => {
    ipcMain.handle(channel, (event, ...args: unknown[]) => {
      if (event.sender !== window.webContents) throw new Error("Unknown sender");
      return answer(...args);
    });
  };
  handle("command", (request) => perform({ window, controller }, command.parse(request)));
  handle("models", () => controller.models());
  handle("test-model", () => controller.testModel());
  handle("login", () => controller.login());
  handle("state", () => controller.state);
  handle("image", (id) => {
    const { profile } = controller.state;
    if (!profile) throw new Error("No game profile is open");
    return store.readImage(profile.id, z.string().parse(id));
  });
  handle("sources", () => capture.sources());
  handle("choose-source", (id) => { capture.choose(z.string().parse(id)); });
  handle("grabbed", (request, picture) => { capture.grabbed(z.int().parse(request), frame.parse(picture)); });
  handle("resized", () => { controller.pictureResized(); });
  handle("streaming", (on) => { controller.setStreaming(z.boolean().parse(on)); });

  // Many changes can happen at once; the window needs only the last one.
  let scheduled = false;
  controller.onChange(() => {
    if (scheduled) return;
    scheduled = true;
    setImmediate(() => {
      scheduled = false;
      if (!window.isDestroyed()) window.webContents.send("state", controller.state);
    });
  });
}
