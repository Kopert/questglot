import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { DESKTOP_ENTRY } from "../../shared/identity.ts";
import { desktopEntry, keepAboveScript, writeDesktopEntry } from "./kde.ts";

let root: string;
beforeEach(async () => { root = await mkdtemp(join(tmpdir(), "kde ")); });
afterEach(async () => { await rm(root, { recursive: true }); });

describe("the desktop entry", () => {
  test("quotes the program by the rules for desktop entries", () => {
    const lines = desktopEntry('/home/José Silva/My "Apps"/100%/$x`y\\z/app.AppImage').split("\n");
    expect(lines[0]).toBe("[Desktop Entry]");
    // Quoted for the command line, and then once more for the file format, where a backslash is itself special.
    expect(lines).toContain('Exec="/home/José Silva/My \\\\"Apps\\\\"/100%%/\\\\$x\\\\`y\\\\\\\\z/app.AppImage"');
    expect(lines).toContain("Name=Questglot");
    expect(lines).toContain("Type=Application");
  });
  test("cannot gain lines from a path with a line break", () => {
    expect(desktopEntry("/a\nHidden=true/app").split("\n")).not.toContain("Hidden=true/app\"");
  });
  test("is written to the user's applications folder", async () => {
    writeDesktopEntry("/a/app.AppImage", { XDG_DATA_HOME: join(root, "data") });
    expect(await readFile(join(root, "data", "applications", DESKTOP_ENTRY), "utf8")).toBe(desktopEntry("/a/app.AppImage"));
    writeDesktopEntry("/b/app.AppImage", { HOME: root });
    expect(await readFile(join(root, ".local", "share", "applications", DESKTOP_ENTRY), "utf8")).toBe(desktopEntry("/b/app.AppImage"));
  });
});

describe("the script that keeps the window above", () => {
  const run = (pid: number, title: string, on: boolean, windows: { pid: number; caption: string; keepAbove: boolean }[]) => {
    runInNewContext(keepAboveScript(pid, title, on), { workspace: { windowList: () => windows } });
    return windows.map((w) => w.keepAbove);
  };
  test("changes only this app's window", () => {
    const windows = [{ pid: 7, caption: "Questglot", keepAbove: false }, { pid: 7, caption: "Dialog", keepAbove: false }, { pid: 8, caption: "Questglot", keepAbove: false }];
    expect(run(7, "Questglot", true, windows)).toEqual([true, false, false]);
    expect(run(7, "Questglot", false, windows)).toEqual([false, false, false]);
  });
  test("a title cannot break out of it", () => {
    const title = "\"); throw new Error('out'); (\"\n\u2028'`${x}\\";
    expect(run(7, title, true, [{ pid: 7, caption: title, keepAbove: false }])).toEqual([true]);
  });
});
