import type { ShortcutState } from "../shared/state.ts";
import type { Action } from "../shared/types.ts";

export interface ShortcutOptions {
  register: (accelerator: string, listener: () => void) => boolean;
  unregister: (accelerator: string) => void;
  run: (action: Action) => void;
  onChange: () => void;
  /** Removes entries the system kept for keys that are no longer used. */
  cleanUp: () => Promise<void>;
}
type PerAction<T> = Record<Action, T>;

const TEST_MS = 15_000;

/** Global shortcuts. The system's word that a key is registered is not trusted: only a real press shows that it works. */
export class Shortcuts {
  readonly #o: ShortcutOptions;
  readonly #keys: PerAction<string | null> = { capture: null, previous: null, next: null, view: null };
  readonly #states: PerAction<ShortcutState> = { capture: "unset", previous: "unset", next: "unset", view: "unset" };
  readonly #tests = new Map<Action, NodeJS.Timeout>();

  constructor(options: ShortcutOptions) {
    this.#o = options;
  }

  get states(): PerAction<ShortcutState> {
    return { ...this.#states };
  }

  /** Registers the saved shortcuts when the app starts. */
  load(keys: Readonly<PerAction<string | null>>): void {
    for (const action of ["capture", "previous", "next", "view"] as const) this.#register(action, keys[action]);
    this.#o.onChange();
  }

  /** Sets a new shortcut and waits for the user to try it, or clears it. */
  set(action: Action, accelerator: string | null): void {
    this.#endTest(action);
    const old = this.#keys[action];
    if (old !== null) this.#o.unregister(old);
    this.#register(action, accelerator);
    if (this.#states[action] === "waiting") {
      this.#tests.set(action, setTimeout(() => {
        this.#tests.delete(action);
        this.#states[action] = "failed";
        this.#o.onChange();
      }, TEST_MS));
    }
    if (old !== null) void this.#o.cleanUp();
    this.#o.onChange();
  }

  #register(action: Action, accelerator: string | null): void {
    this.#keys[action] = accelerator;
    if (accelerator === null) this.#states[action] = "unset";
    else this.#states[action] = this.#o.register(accelerator, () => { this.#pressed(action); }) ? "waiting" : "failed";
  }

  #pressed(action: Action): void {
    // The press that answers "press it now" is only a test, and should not send a capture to Claude.
    const isTest = this.#endTest(action);
    if (this.#states[action] !== "working") {
      this.#states[action] = "working";
      this.#o.onChange();
    }
    if (!isTest) this.#o.run(action);
  }

  #endTest(action: Action): boolean {
    clearTimeout(this.#tests.get(action));
    return this.#tests.delete(action);
  }
}
