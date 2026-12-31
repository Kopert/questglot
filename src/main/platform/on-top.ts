import type { BrowserWindow } from "electron";
import type { Desktop } from "./desktop.ts";
import { keepAbove } from "./kde.ts";

/** Electron's own setting does nothing on Wayland, although it says otherwise. There, only KDE offers a way. */
export const canStayOnTop = ({ wayland, kde }: Desktop): boolean => !wayland || kde;

export async function setOnTop(window: BrowserWindow, on: boolean, desktop: Desktop): Promise<"applied" | "unsupported" | "failed"> {
  if (!canStayOnTop(desktop)) return "unsupported";
  if (!desktop.wayland) {
    window.setAlwaysOnTop(on);
    return "applied";
  }
  try {
    await keepAbove(process.pid, window.getTitle(), on);
    return "applied";
  } catch (error) {
    console.error("Always on top failed:", error);
    return "failed";
  }
}
