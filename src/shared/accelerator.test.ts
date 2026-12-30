import { describe, expect, test } from "vitest";
import { acceleratorFromKey, checkAccelerator } from "./accelerator.ts";

const key = (code: string, mods: { ctrl?: boolean; alt?: boolean; shift?: boolean; meta?: boolean } = {}) =>
  acceleratorFromKey({ code, key: "", ctrlKey: mods.ctrl ?? false, altKey: mods.alt ?? false, shiftKey: mods.shift ?? false, metaKey: mods.meta ?? false });

describe("checkAccelerator", () => {
  test.each([
    ["Control+Alt+8", "linux", true, { ok: true, warning: null }],
    ["Control+Alt+F9", "linux", true, { ok: false, reason: "console-switch" }],
    ["Alt+Control+F1", "linux", false, { ok: false, reason: "console-switch" }],
    ["Control+Alt+Shift+F2", "linux", true, { ok: false, reason: "console-switch" }],
    ["Control+Alt+F9", "win32", false, { ok: true, warning: null }],
    ["Control+Shift+F9", "linux", true, { ok: true, warning: "function-key" }],
    ["Control+Shift+F9", "linux", false, { ok: true, warning: null }],
    ["F8", "win32", false, { ok: true, warning: null }],
    ["A", "win32", false, { ok: false, reason: "invalid" }],
    ["Shift+A", "win32", false, { ok: false, reason: "invalid" }],
    ["Control+`", "win32", false, { ok: true, warning: null }],
    ["Control+-", "linux", true, { ok: true, warning: null }],
    ["Shift+`", "win32", false, { ok: false, reason: "invalid" }],
    ["Control+PrintScreen", "win32", false, { ok: true, warning: null }],
    ["Control+", "win32", false, { ok: false, reason: "invalid" }],
    ["Control+Nonsense", "win32", false, { ok: false, reason: "invalid" }],
    ["", "win32", false, { ok: false, reason: "invalid" }],
  ] as const)("%s on %s, Wayland %s", (accelerator, platform, wayland, expected) => {
    expect(checkAccelerator(accelerator, platform, wayland, [])).toEqual(expected);
  });
  test("a key used for another action is refused, in whatever order it is written", () => {
    expect(checkAccelerator("Control+Alt+8", "win32", false, ["Alt+Control+8"])).toEqual({ ok: false, reason: "duplicate" });
  });
});
test("keys are read by their place on the keyboard, not the character they type", () => {
  expect(key("Digit8", { ctrl: true, alt: true })).toBe("Control+Alt+8");
  expect(key("KeyK", { shift: true, meta: true })).toBe("Shift+Super+K");
  expect(key("Numpad5", { ctrl: true })).toBe("Control+num5");
  expect(key("PageUp", { ctrl: true })).toBe("Control+PageUp");
  expect(key("ArrowLeft", { alt: true })).toBe("Alt+Left");
  expect(key("F9")).toBe("F9");
  expect(key("ControlLeft", { ctrl: true })).toBeNull();
  expect(key("IntlRo", { ctrl: true })).toBeNull();
});

test("punctuation keys can be used", () => {
  expect(key("Backquote", { ctrl: true })).toBe("Control+`");
  expect(key("Minus", { ctrl: true })).toBe("Control+-");
  expect(key("Backslash", { alt: true })).toBe("Alt+\\");
  expect(key("Tab", { ctrl: true })).toBe("Control+Tab");
  expect(key("Enter", { ctrl: true })).toBe("Control+Return");
  const german = new Map([["Backquote", "^"], ["Slash", "-"], ["Semicolon", "ö"]]);
  const press = (code: string) => acceleratorFromKey({ code, key: "", ctrlKey: true, altKey: false, shiftKey: false, metaKey: false }, german);
  expect(press("Slash")).toBe("Control+-");
  expect(press("Backquote")).toBeNull();
  expect(press("Semicolon")).toBeNull();
});
test("letters follow the keyboard layout", () => {
  const press = (code: string, typed: string, layout?: ReadonlyMap<string, string>) =>
    acceleratorFromKey({ code, key: typed, ctrlKey: true, altKey: true, shiftKey: false, metaKey: false }, layout);
  expect(press("KeyY", "z")).toBe("Control+Alt+Z");
  expect(press("Semicolon", "m")).toBe("Control+Alt+M");
  // Ctrl and Alt together can type a symbol, and then only the layout knows the letter.
  expect(press("KeyY", "«", new Map([["KeyY", "z"]]))).toBe("Control+Alt+Z");
  expect(press("KeyM", ",", new Map([["KeyM", ","]]))).toBeNull();
  expect(press("KeyZ", "я", new Map([["KeyZ", "я"]]))).toBe("Control+Alt+Z");
  expect(press("Digit8", "_")).toBe("Control+Alt+8");
});
