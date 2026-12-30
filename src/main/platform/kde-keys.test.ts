import { expect, test } from "vitest";
import { fromKde, toKde, toTrigger } from "./kde-keys.ts";

test.each([
  ["Control+7", 0x04000037, "CTRL+7"],
  ["Control+Alt+Shift+Super+A", 0x1e000041, "CTRL+ALT+SHIFT+LOGO+a"],
  ["Control+`", 0x04000060, "CTRL+grave"],
  ["Alt+\\", 0x0800005c, "ALT+backslash"],
  ["F9", 0x01000038, "F9"],
  ["Super+PageUp", 0x11000016, "LOGO+Prior"],
  ["Control+num5", 0x24000035, "CTRL+KP_5"],
  ["Control+numadd", 0x2400002b, "CTRL+KP_Add"],
  ["Control+Return", 0x05000004, "CTRL+Return"],
  ["Control+*", 0x0400002a, "CTRL+asterisk"],
  ["Control+Plus", 0x0400002b, "CTRL+plus"],
  ["Control+Space", 0x04000020, "CTRL+space"],
])("%s", (accelerator, code, trigger) => {
  expect(toKde(accelerator)).toBe(code);
  expect(fromKde(code)).toBe(accelerator);
  expect(toTrigger(accelerator)).toBe(trigger);
});
test("keys that the app has no name for are left to KDE", () => {
  expect(fromKde(0x01000072)).toBeNull(); // volume up
  expect(fromKde(0)).toBeNull();
  expect(toKde("Control+Nonsense")).toBeNull();
});
