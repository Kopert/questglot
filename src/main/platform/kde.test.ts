import { mkdtemp, readdir, readFile, rm, stat, utimes } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { APP_ID, DESKTOP_ENTRY } from "../../shared/identity.ts";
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
    expect(lines).toContain(`Icon=${APP_ID}`);
    expect(lines).toContain("Type=Application");
  });
  test("cannot gain lines from a path with a line break", () => {
    expect(desktopEntry("/a\nHidden=true/app").split("\n")).not.toContain("Hidden=true/app\"");
  });
  test("is written to the user's applications folder", async () => {
    const icon = new Uint8Array([1, 2]);
    writeDesktopEntry("/a/app.AppImage", icon, { XDG_DATA_HOME: join(root, "data") });
    expect(new Uint8Array(await readFile(join(root, "data", "icons", "hicolor", "512x512", "apps", `${APP_ID}.png`)))).toEqual(icon);
    expect(await readFile(join(root, "data", "applications", DESKTOP_ENTRY), "utf8")).toBe(desktopEntry("/a/app.AppImage"));
    writeDesktopEntry("/b/app.AppImage", icon, { HOME: root });
    expect(await readFile(join(root, ".local", "share", "applications", DESKTOP_ENTRY), "utf8")).toBe(desktopEntry("/b/app.AppImage"));
  });
  test("a new place of the app changes the folder too, or KDE would not notice it", async () => {
    const folder = join(root, "applications");
    const write = (path: string): void => { writeDesktopEntry(path, new Uint8Array([1]), { XDG_DATA_HOME: root }); };
    write("/a/app.AppImage");
    const before = new Date("2020-01-01T00:00:00Z");
    await utimes(folder, before, before);
    write("/a/app.AppImage");
    expect((await stat(folder)).mtime).toEqual(before);
    write("/b/app.AppImage");
    expect((await stat(folder)).mtime.getTime()).toBeGreaterThan(before.getTime());
    expect(await readdir(folder)).toEqual([DESKTOP_ENTRY]);
    expect(await readFile(join(folder, DESKTOP_ENTRY), "utf8")).toBe(desktopEntry("/b/app.AppImage"));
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
