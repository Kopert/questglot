import { expect, test } from "vitest";
import { detectDesktop } from "./desktop.ts";

test.each([
  ["win32", {}, "", { wayland: false, kde: false }],
  ["linux", { XDG_SESSION_TYPE: "wayland", XDG_CURRENT_DESKTOP: "KDE" }, "", { wayland: true, kde: true }],
  ["linux", { XDG_SESSION_TYPE: "wayland", XDG_CURRENT_DESKTOP: "KDE" }, "x11", { wayland: false, kde: true }],
  ["linux", { XDG_SESSION_TYPE: "wayland", XDG_CURRENT_DESKTOP: "ubuntu:GNOME" }, "", { wayland: true, kde: false }],
  ["linux", { WAYLAND_DISPLAY: "wayland-0" }, "", { wayland: true, kde: false }],
  ["linux", { XDG_SESSION_TYPE: "x11", XDG_CURRENT_DESKTOP: "KDE" }, "", { wayland: false, kde: true }],
] as const)("%s %j %s", (platform, env, ozone, expected) => {
  expect(detectDesktop(platform, env, ozone)).toEqual(expected);
});
