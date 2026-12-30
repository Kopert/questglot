import type { ShortcutState } from "../shared/state.ts";
import type { Action } from "../shared/types.ts";

export interface ShortcutOptions {
  register: (accelerator: string, listener: () => void) => boolean;
  unregister: (accelerator: string) => void;
  pressed: (action: Action) => void;
  onChange: () => void;
  /** Removes entries the system kept for keys that are no longer used. */
  cleanUp: () => Promise<void>;
}
type PerAction<T> = Record<Action, T>;
interface Shortcut {
  accelerator: string | null;
  state: ShortcutState;
  presses: number;
}
const unset = (): Shortcut => ({ accelerator: null, state: "unset", presses: 0 });

/** Global shortcuts. Some systems claim to have registered a key that never arrives, so presses are counted for the window to show. */
export class Shortcuts {
  readonly #o: ShortcutOptions;
  readonly #shortcuts: PerAction<Shortcut> = { capture: unset(), previous: unset(), next: unset(), view: unset() };

  constructor(options: ShortcutOptions) {
    this.#o = options;
  }

  get states(): PerAction<{ state: ShortcutState; presses: number }> {
    const of = (action: Action): { state: ShortcutState; presses: number } => {
      const { state, presses } = this.#shortcuts[action];
      return { state, presses };
    };
    return { capture: of("capture"), previous: of("previous"), next: of("next"), view: of("view") };
  }

  /** Registers the saved shortcuts when the app starts. */
  load(keys: Readonly<PerAction<string | null>>): void {
    for (const action of ["capture", "previous", "next", "view"] as const) this.#register(action, keys[action]);
    this.#o.onChange();
  }

  /** Sets a new shortcut, or clears it. */
  set(action: Action, accelerator: string | null): void {
    const old = this.#shortcuts[action];
    if (old.accelerator === accelerator && old.state !== "refused") return;
    if (old.accelerator !== null) this.#o.unregister(old.accelerator);
    this.#register(action, accelerator);
    if (old.accelerator !== null) void this.#o.cleanUp();
    this.#o.onChange();
  }

  #register(action: Action, accelerator: string | null): void {
    const shortcut: Shortcut = { ...unset(), accelerator };
    this.#shortcuts[action] = shortcut;
    if (accelerator === null) return;
    const accepted = this.#o.register(accelerator, () => {
      shortcut.presses += 1;
      this.#o.onChange();
      this.#o.pressed(action);
    });
    shortcut.state = accepted ? "set" : "refused";
  }
}
