import { ipcMain, type BrowserWindow } from "electron";
import { z } from "zod";
import type { Store } from "../core/store.ts";
import { command, type Command } from "../shared/commands.ts";
import type { WindowCapture } from "./capture.ts";
import type { Controller } from "./controller.ts";

const side = z.int().min(1).max(20_000);
const frame = z.object({ png: z.instanceof(Uint8Array), width: side, height: side }).nullable();

async function perform(controller: Controller, request: Command): Promise<void> {
  switch (request.type) {
    case "run": await controller.run(request.action); break;
    case "resume": controller.resume(); break;
    case "retry": await controller.retry(request.id); break;
  }
}

/** Connects the window to the app. Whatever arrives from the page is checked first. */
export function connectWindow(window: BrowserWindow, controller: Controller, capture: WindowCapture, store: Store): void {
  const handle = (channel: string, answer: (...args: unknown[]) => unknown): void => {
    ipcMain.handle(channel, (event, ...args: unknown[]) => {
      if (event.sender !== window.webContents) throw new Error("Unknown sender");
      return answer(...args);
    });
  };
  handle("command", (request) => perform(controller, command.parse(request)));
  handle("state", () => controller.state);
  handle("image", (id) => {
    const { profile } = controller.state;
    if (!profile) throw new Error("No game profile is open");
    return store.readImage(profile.id, z.string().parse(id));
  });
  handle("sources", () => capture.sources());
  handle("choose-source", (id) => { capture.choose(z.string().parse(id)); });
  handle("grabbed", (request, picture) => { capture.grabbed(z.int().parse(request), frame.parse(picture)); });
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
