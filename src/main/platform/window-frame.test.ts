import { spawn } from "node:child_process";
import { expect, test } from "vitest";
import { measureFrame, parseFrame } from "./window-frame.ts";

test("the frame is what lies around the content", () => {
  // Window with a title and menu bar, one pixel of border, 1440x1080 of content.
  expect(parseFrame("100 200 1542 1332 101 251 1440 1080")).toEqual({ size: { width: 1442, height: 1132 }, crop: { top: 51, right: 1, bottom: 1, left: 1 } });
  expect(parseFrame("0 0 2560 1440 0 0 2560 1440")).toEqual({ size: { width: 2560, height: 1440 }, crop: { top: 0, right: 0, bottom: 0, left: 0 } });
});
test("a maximised window may reach a little outside its frame", () => {
  expect(parseFrame("0 0 1920 1080 -2 40 1924 1050")).toEqual({ size: { width: 1920, height: 1080 }, crop: { top: 40, right: 0, bottom: 0, left: 0 } });
});
test.each(["", "error", "1 2 3", "0 0 0 0 0 0 0 0", "0 0 800 600 0 0 0 0"])("%j is not used", (text) => { expect(parseFrame(text)).toBeNull(); });
test("screens and other systems have no frame", async () => {
  expect(await measureFrame("screen:0:0", "win32")).toBeNull();
  expect(await measureFrame("window:123:0", "linux")).toBeNull();
});

const program = `Add-Type -AssemblyName System.Windows.Forms
$form = New-Object System.Windows.Forms.Form
$form.ClientSize = New-Object System.Drawing.Size(640, 480)
$form.Menu = New-Object System.Windows.Forms.MainMenu
[void]$form.Menu.MenuItems.Add("File")
$form.Add_Shown({ [Console]::Out.WriteLine($form.Handle); [Console]::Out.Flush() })
[void]$form.ShowDialog()`;
test.runIf(process.platform === "win32")("a real window with a title and a menu bar is measured", async () => {
  const window = spawn("powershell.exe", ["-NoProfile", "-STA", "-Command", program]);
  try {
    const handle = await new Promise<string>((resolve) => { window.stdout.setEncoding("utf8").once("data", (text: string) => { resolve(text.trim()); }); });
    const frame = await measureFrame(`window:${handle}:0`, "win32");
    console.log("Measured:", JSON.stringify(frame));
    expect(frame?.crop.top).toBeGreaterThan(40);
    expect(frame?.crop.top).toBeLessThan(80);
    expect((frame?.size.width ?? 0) - (frame?.crop.left ?? 0) - (frame?.crop.right ?? 0)).toBe(640);
    expect((frame?.size.height ?? 0) - (frame?.crop.top ?? 0) - (frame?.crop.bottom ?? 0)).toBe(480);
  } finally {
    window.kill();
  }
}, 40_000);
