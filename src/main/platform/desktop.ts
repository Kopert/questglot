export interface Desktop {
  wayland: boolean;
  kde: boolean;
}

/** `ozone` is the value of the --ozone-platform switch, which can make the app use X11 inside a Wayland session. */
export function detectDesktop(platform: NodeJS.Platform, env: NodeJS.ProcessEnv, ozone: string): Desktop {
  if (platform !== "linux") return { wayland: false, kde: false };
  const session = env["XDG_SESSION_TYPE"];
  return {
    wayland: ozone !== "x11" && (session === "wayland" || (session === undefined && Boolean(env["WAYLAND_DISPLAY"]))),
    kde: (env["XDG_CURRENT_DESKTOP"] ?? "").split(":").includes("KDE"),
  };
}
