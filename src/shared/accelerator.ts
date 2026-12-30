import type { System } from "./state.ts";

export type AcceleratorCheck =
  | { ok: true; warning: "function-key" | null }
  | { ok: false; reason: "console-switch" | "duplicate" | "invalid" };

const MODIFIERS = ["Control", "Alt", "Shift", "Super"] as const;
const NAMED: Readonly<Record<string, string>> = {
  ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right", Home: "Home", End: "End", PageUp: "PageUp", PageDown: "PageDown",
  Tab: "Tab", Enter: "Return", Backspace: "Backspace", PrintScreen: "PrintScreen",
  Insert: "Insert", Delete: "Delete", Space: "Space", NumpadAdd: "numadd", NumpadSubtract: "numsub", NumpadMultiply: "nummult",
  NumpadDivide: "numdiv", NumpadDecimal: "numdec",
};
const PUNCTUATION: Readonly<Record<string, string>> = {
  Backquote: "`", Minus: "-", Equal: "=", BracketLeft: "[", BracketRight: "]", Backslash: "\\", Semicolon: ";", Quote: "'", Comma: ",", Period: ".", Slash: "/",
};
const KEYS = new Set([...Object.values(NAMED), ...Object.values(PUNCTUATION)]);
const isFunctionKey = (key: string): boolean => /^F([1-9]|1\d|2[0-4])$/.test(key);

/** KDE knows a key by the character it types, so there Ctrl+Shift+8 is "Ctrl+*". */
export const goesByCharacter = ({ wayland, kde }: System): boolean => kde && wayland;
const isSymbol = (key: string): boolean => /^[!-~]$/.test(key) && !/^[a-z]$/i.test(key);

function parse(accelerator: string, byCharacter: boolean): { modifiers: string[]; key: string } | null {
  const parts = accelerator.split("+");
  const key = parts.pop() ?? "";
  const modifiers = MODIFIERS.filter((name) => parts.includes(name));
  if (modifiers.length !== parts.length) return null;
  if (!/^([A-Z0-9]|num\d)$/.test(key) && !isFunctionKey(key) && !KEYS.has(key) && !(byCharacter && (key === "Plus" || isSymbol(key)))) return null;
  // Shift alone still types a character, so such a shortcut would take a key away from every other program.
  if (!isFunctionKey(key) && !modifiers.some((name) => name !== "Shift")) return null;
  return { modifiers, key };
}

/** Says whether a shortcut can be offered. Whether it works is only known once it was pressed. */
export function checkAccelerator(accelerator: string, system: System, others: readonly string[]): AcceleratorCheck {
  const { platform, wayland, kde } = system;
  const byCharacter = goesByCharacter(system);
  const parsed = parse(accelerator, byCharacter);
  if (!parsed) return { ok: false, reason: "invalid" };
  const { modifiers, key } = parsed;
  const functionKey = isFunctionKey(key);
  // Linux switches to a text console on these, which hides the whole desktop.
  if (platform === "linux" && functionKey && Number(key.slice(1)) <= 12 && modifiers.includes("Control") && modifiers.includes("Alt")) {
    return { ok: false, reason: "console-switch" };
  }
  const name = [...modifiers, key].join("+");
  if (others.some((other) => { const o = parse(other, byCharacter); return o && [...o.modifiers, o.key].join("+") === name; })) return { ok: false, reason: "duplicate" };
  return { ok: true, warning: functionKey && wayland && !kde ? "function-key" : null };
}

/** Letters lie elsewhere on other keyboards, so the typed letter counts, then the layout, and the place of the key last. */
function letter(code: string, typed: string, layout: ReadonlyMap<string, string> | undefined): string | null {
  if (code.startsWith("Numpad")) return null;
  const isLetter = (text: string | undefined): text is string => text !== undefined && /^[a-z]$/i.test(text);
  if (isLetter(typed)) return typed.toUpperCase();
  const printed = layout?.get(code);
  if (isLetter(printed)) return printed.toUpperCase();
  // Punctuation in the place of a letter. Other alphabets still use the letters of the place in shortcuts.
  if (printed !== undefined && /^[!-~]$/.test(printed)) return null;
  return /^Key([A-Z])$/.exec(code)?.[1] ?? null;
}

/** The character without Shift. Null for keys that hold something else on this keyboard, such as "ö". */
function punctuation(code: string, layout: ReadonlyMap<string, string> | undefined): string | null {
  const usual = PUNCTUATION[code];
  if (usual === undefined) return null;
  const printed = layout?.get(code) ?? usual;
  return Object.values(PUNCTUATION).includes(printed) ? printed : null;
}

function keyName(code: string): string | null {
  const digit = /^Digit(\d)$/.exec(code);
  if (digit) return digit[1] ?? null;
  const pad = /^Numpad(\d)$/.exec(code);
  if (pad) return `num${pad[1] ?? ""}`;
  return isFunctionKey(code) ? code : (NAMED[code] ?? null);
}

/** The shortcut for a key press, or null while only modifiers or an unsupported key are down. */
export function acceleratorFromKey(
  event: { code: string; key: string; ctrlKey: boolean; altKey: boolean; shiftKey: boolean; metaKey: boolean }, layout?: ReadonlyMap<string, string>, byCharacter = false,
): string | null {
  const typed = byCharacter && !event.code.startsWith("Numpad") && isSymbol(event.key) ? event.key : null;
  const key = (typed === "+" ? "Plus" : typed) ?? letter(event.code, event.key, layout) ?? punctuation(event.code, layout) ?? keyName(event.code);
  if (key === null) return null;
  const down = { Control: event.ctrlKey, Alt: event.altKey, Shift: event.shiftKey && typed === null, Super: event.metaKey };
  return [...MODIFIERS.filter((name) => down[name]), key].join("+");
}
