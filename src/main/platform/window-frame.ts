import { execFile } from "node:child_process";
import { join } from "node:path";
import type { WindowFrame } from "../../shared/types.ts";

const TIMEOUT_MS = 10_000;

// Asks Windows for the visible frame of a window (attribute 9) and for its content, which lies below the title and menu bars.
// All in real pixels, whatever the scaling of the monitor.
const SCRIPT = `Add-Type -Namespace Questglot -Name Native -MemberDefinition @'
public struct Rect { public int Left, Top, Right, Bottom; }
public struct Point { public int X, Y; }
[DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
[DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr window, out Rect rect);
[DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr window, ref Point point);
[DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr window, int attribute, out Rect rect, int size);
'@
[void][Questglot.Native]::SetThreadDpiAwarenessContext([IntPtr](-4))
$window = [IntPtr]HANDLE
$frame = New-Object Questglot.Native+Rect
$content = New-Object Questglot.Native+Rect
$start = New-Object Questglot.Native+Point
[void][Questglot.Native]::DwmGetWindowAttribute($window, 9, [ref]$frame, 16)
[void][Questglot.Native]::GetClientRect($window, [ref]$content)
[void][Questglot.Native]::ClientToScreen($window, [ref]$start)
"$($frame.Left) $($frame.Top) $($frame.Right) $($frame.Bottom) $($start.X) $($start.Y) $($content.Right) $($content.Bottom)"`;

/** Reads "left top right bottom" of the frame, then "x y width height" of the content. */
export function parseFrame(text: string): WindowFrame | null {
  const numbers = /^(-?\d+ ){7}-?\d+$/.test(text.trim()) ? text.trim().split(" ").map(Number) : [];
  const [left = 0, top = 0, right = 0, bottom = 0, x = 0, y = 0, width = 0, height = 0] = numbers;
  if (width <= 0 || height <= 0 || right <= left || bottom <= top) return null;
  const side = (pixels: number): number => Math.max(pixels, 0);
  return {
    size: { width: right - left, height: bottom - top },
    crop: { top: side(y - top), right: side(right - x - width), bottom: side(bottom - y - height), left: side(x - left) },
  };
}

/** The title bar, menu bar and borders of a window. Only Windows can say this; null means unknown. */
export function measureFrame(sourceId: string | null, platform: NodeJS.Platform): Promise<WindowFrame | null> {
  const handle = /^window:(\d+):/.exec(sourceId ?? "")?.[1];
  if (platform !== "win32" || handle === undefined) return Promise.resolve(null);
  const powershell = join(process.env["SystemRoot"] ?? "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  return new Promise((resolve) => {
    const args = ["-NoProfile", "-NonInteractive", "-Command", SCRIPT.replace("HANDLE", handle)];
    try {
      execFile(powershell, args, { windowsHide: true, timeout: TIMEOUT_MS }, (error, stdout, stderr) => {
        const frame = parseFrame(stdout);
        if (!frame) console.error("The window frame could not be measured:", error?.message ?? stderr);
        resolve(frame);
      });
    } catch {
      resolve(null);
    }
  });
}
