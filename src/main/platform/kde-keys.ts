// KDE stores a shortcut as one number: the key in Qt's numbering, plus one bit for each modifier.
const MODIFIERS = [["Control", 0x04000000, "CTRL"], ["Alt", 0x08000000, "ALT"], ["Shift", 0x02000000, "SHIFT"], ["Super", 0x10000000, "LOGO"]] as const;
const KEYPAD = 0x20000000;

/** Per key: Qt's number, and the name used by desktop portals. */
const KEYS = new Map<string, readonly [number, string]>([
  ["Tab", [0x01000001, "Tab"]], ["Backspace", [0x01000003, "BackSpace"]], ["Return", [0x01000004, "Return"]], ["Insert", [0x01000006, "Insert"]],
  ["Delete", [0x01000007, "Delete"]], ["PrintScreen", [0x01000009, "Print"]], ["Home", [0x01000010, "Home"]], ["End", [0x01000011, "End"]],
  ["Left", [0x01000012, "Left"]], ["Up", [0x01000013, "Up"]], ["Right", [0x01000014, "Right"]], ["Down", [0x01000015, "Down"]],
  ["PageUp", [0x01000016, "Prior"]], ["PageDown", [0x01000017, "Next"]], ["Space", [0x20, "space"]],
  ["`", [0x60, "grave"]], ["-", [0x2d, "minus"]], ["=", [0x3d, "equal"]], ["[", [0x5b, "bracketleft"]], ["]", [0x5d, "bracketright"]], ["\\", [0x5c, "backslash"]],
  [";", [0x3b, "semicolon"]], ["'", [0x27, "apostrophe"]], [",", [0x2c, "comma"]], [".", [0x2e, "period"]], ["/", [0x2f, "slash"]],
  ["numadd", [KEYPAD + 0x2b, "KP_Add"]], ["numsub", [KEYPAD + 0x2d, "KP_Subtract"]], ["nummult", [KEYPAD + 0x2a, "KP_Multiply"]],
  ["numdiv", [KEYPAD + 0x2f, "KP_Divide"]], ["numdec", [KEYPAD + 0x2e, "KP_Decimal"]],
]);
const SYMBOLS = { "!": "exclam", '"': "quotedbl", "#": "numbersign", $: "dollar", "%": "percent", "&": "ampersand", "(": "parenleft", ")": "parenright", "*": "asterisk",
  ":": "colon", "<": "less", ">": "greater", "?": "question", "@": "at", "^": "asciicircum", _: "underscore", "{": "braceleft", "|": "bar", "}": "braceright", "~": "asciitilde" };
for (const [symbol, name] of Object.entries(SYMBOLS)) KEYS.set(symbol, [symbol.charCodeAt(0), name]);
KEYS.set("Plus", [0x2b, "plus"]);
for (let i = 1; i <= 24; i += 1) KEYS.set(`F${String(i)}`, [0x01000030 + i - 1, `F${String(i)}`]);
for (let i = 0; i <= 9; i += 1) {
  KEYS.set(String(i), [0x30 + i, String(i)]);
  KEYS.set(`num${String(i)}`, [KEYPAD + 0x30 + i, `KP_${String(i)}`]);
}
for (const letter of "ABCDEFGHIJKLMNOPQRSTUVWXYZ") KEYS.set(letter, [letter.charCodeAt(0), letter.toLowerCase()]);
const NAMES = new Map([...KEYS].map(([name, [code]]) => [code, name]));

function split(accelerator: string): { modifiers: (typeof MODIFIERS)[number][]; key: readonly [number, string] } | null {
  const parts = accelerator.split("+");
  const key = KEYS.get(parts.pop() ?? "");
  return key ? { modifiers: MODIFIERS.filter(([name]) => parts.includes(name)), key } : null;
}

export function toKde(accelerator: string): number | null {
  const parts = split(accelerator);
  return parts && parts.modifiers.reduce((sum, [, bit]) => sum + bit, parts.key[0]);
}

/** The way a desktop portal is asked for a key, such as "CTRL+grave". */
export function toTrigger(accelerator: string): string | null {
  const parts = split(accelerator);
  return parts && [...parts.modifiers.map(([, , name]) => name), parts.key[1]].join("+");
}

/** Null for keys that the app has no name for, such as volume keys. */
export function fromKde(code: number): string | null {
  const held = MODIFIERS.filter(([, bit]) => Math.floor(code / bit) % 2 === 1);
  const key = NAMES.get(held.reduce((rest, [, bit]) => rest - bit, code));
  return key === undefined ? null : [...held.map(([name]) => name), key].join("+");
}
