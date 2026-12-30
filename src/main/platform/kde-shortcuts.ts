import { z } from "zod";
import { APP_ID, APP_NAME } from "../../shared/identity.ts";
import type { ShortcutState } from "../../shared/state.ts";
import type { Action } from "../../shared/types.ts";
import type { BusConnection, Signal, Variant } from "./dbus.ts";
import { fromKde, toKde, toTrigger } from "./kde-keys.ts";

type PerAction<T> = Record<Action, T>;
type Keys = PerAction<string | null>;
interface Shortcut {
  accelerator: string | null;
  state: ShortcutState;
  presses: number;
}
export interface KdeShortcutOptions {
  connect: () => Promise<BusConnection>;
  pressed: (action: Action) => void;
  onChange: () => void;
  /** The keys that KDE really uses. They can be changed in KDE's settings as well. */
  onKeys: (keys: Keys) => void;
  /** Whether KDE's window was shown before, so that it does not come back at every start for someone who does not want shortcuts. */
  wasAsked: () => boolean;
  onAsked: () => void;
  retryMs?: number;
}

const ACTIONS = ["capture", "previous", "next", "view"] as const;
/** What KDE's settings show. */
const NAMES: PerAction<string> = { capture: "Capture", previous: "Previous capture", next: "Next capture", view: "Switch view" };
const PORTAL = { destination: "org.freedesktop.portal.Desktop", path: "/org/freedesktop/portal/desktop" };
const GLOBAL_SHORTCUTS = "org.freedesktop.portal.GlobalShortcuts";
const KEYS = { destination: "org.kde.kglobalaccel", path: "/kglobalaccel", interface: "org.kde.KGlobalAccel" };
const BUS = { destination: "org.freedesktop.DBus", path: "/org/freedesktop/DBus", interface: "org.freedesktop.DBus" };
const SERVICES = [PORTAL.destination, "org.freedesktop.impl.portal.desktop.kde"];

const isAction = (id: unknown): id is Action => ACTIONS.some((action) => action === id);
const variant = z.object({ type: z.string(), value: z.unknown() });
const options = z.array(z.tuple([z.string(), variant]));
const listed = z.array(z.tuple([z.string(), options]));
const entries = z.tuple([z.array(z.array(z.string()))]);
const keyList = z.tuple([z.array(z.tuple([z.array(z.number())]))]);
/** Shortcut, its description, program, its description, and more. */
const holderList = z.tuple([z.array(z.tuple([z.string(), z.string(), z.string()]).rest(z.unknown()))]);
const response = z.tuple([z.number(), options]);
const option = (list: z.infer<typeof options>, name: string): unknown => list.find(([key]) => key === name)?.[1].value;

/**
 * Four named shortcuts in KDE. Electron's own are not used there: it does not bind shortcuts again that KDE still lists, and KDE
 * ignores those after a restart of the app.
 */
export class KdeShortcuts {
  readonly #o: KdeShortcutOptions;
  readonly #shortcuts: PerAction<Shortcut>;
  readonly #requests = new Map<string, (answer: z.infer<typeof response>) => void>();
  #bus: BusConnection | null = null;
  /** Null while nothing is bound. */
  #session: string | null = null;
  #tokens = 0;
  #last: Promise<void> = Promise.resolve();
  #retry: ReturnType<typeof setTimeout> | undefined;

  constructor(settings: KdeShortcutOptions) {
    this.#o = settings;
    const unset = (): Shortcut => ({ accelerator: null, state: "unset", presses: 0 });
    this.#shortcuts = { capture: unset(), previous: unset(), next: unset(), view: unset() };
  }

  get states(): PerAction<Shortcut> {
    const { capture, previous, next, view } = this.#shortcuts;
    return { capture: { ...capture }, previous: { ...previous }, next: { ...next }, view: { ...view } };
  }

  /** `keys` are only a wish for the first time. After that, KDE's own list counts. */
  load(keys: Readonly<Keys>): void {
    for (const action of ACTIONS) this.#want(action, keys[action]);
    this.#o.onChange();
    this.#inTurn(async () => {
      const bus = await this.#connect();
      const known = entries.parse(await bus.call({ ...KEYS, member: "allActionsForComponent" }, "as", [[APP_ID, "", APP_NAME, ""]]))[0].flatMap(([, id]) => id ?? []);
      // Versions that used Electron's shortcuts left one entry for every key they ever had.
      for (const id of known) if (!isAction(id)) await bus.call({ ...KEYS, member: "unregister" }, "ss", [APP_ID, id]);
      if (known.some(isAction) || ACTIONS.some((action) => keys[action] !== null) || !this.#o.wasAsked()) await this.#bind(bus);
    });
  }

  set(action: Action, accelerator: string | null): void {
    this.#want(action, accelerator);
    this.#o.onChange();
    this.#inTurn(async () => {
      const bus = await this.#connect();
      if (this.#session === null) {
        if (accelerator !== null) await this.#bind(bus);
        return;
      }
      const wanted = accelerator === null ? 0 : (toKde(accelerator) ?? 0);
      const isFree = wanted !== 0 && await this.#isFree(bus, wanted);
      const code = isFree ? wanted : 0;
      await bus.call({ ...KEYS, member: "setForeignShortcutKeys" }, "asa(ai)", [[APP_ID, action, APP_NAME, NAMES[action]], [[[code, 0, 0, 0]]]]);
      if (accelerator !== null && !isFree) this.#shortcuts[action].state = "refused";
      await this.#read(bus);
    });
  }

  close(): void {
    clearTimeout(this.#retry);
    this.#bus?.close();
  }

  /** Waits for everything asked so far. */
  async settled(): Promise<void> {
    let last: unknown;
    do {
      last = this.#last;
      await last;
    } while (last !== this.#last);
  }

  #want(action: Action, accelerator: string | null): void {
    const shortcut = this.#shortcuts[action];
    shortcut.accelerator = accelerator;
    shortcut.state = accelerator === null ? "unset" : "set";
  }

  #inTurn(work: () => Promise<void>): void {
    this.#last = this.#last.then(work).catch((error: unknown) => {
      console.error("KDE's shortcuts are not available:", error);
      this.#deny();
    });
  }

  #deny(): void {
    this.#session = null;
    for (const action of ACTIONS) if (this.#shortcuts[action].accelerator !== null) this.#shortcuts[action].state = "denied";
    this.#o.onChange();
  }

  async #connect(): Promise<BusConnection> {
    if (this.#bus) return this.#bus;
    const bus = await this.#o.connect();
    bus.onSignal((signal) => { this.#receive(signal); });
    bus.onClose(() => {
      this.#bus = null;
      this.#answerAll();
      this.#deny();
    });
    this.#bus = bus;
    const match = (rule: string): Promise<unknown> => bus.call({ ...BUS, member: "AddMatch" }, "s", [`type='signal',${rule}`]);
    await match(`interface='${GLOBAL_SHORTCUTS}'`);
    await match("interface='org.freedesktop.portal.Request'");
    for (const service of SERVICES) await match(`sender='${BUS.destination}',member='NameOwnerChanged',arg0='${service}'`);
    // The portal has to know the app before anything else. Older ones find out for themselves.
    await bus.call({ ...PORTAL, interface: "org.freedesktop.host.portal.Registry", member: "Register" }, "sa{sv}", [APP_ID, []]).catch(() => undefined);
    return bus;
  }

  /** KDE shows its window only when one of the four is new to it. */
  async #bind(bus: BusConnection): Promise<void> {
    this.#session = null;
    const [, created] = await this.#request(bus, "CreateSession", "a{sv}", (token) => [[token, ["session_handle_token", { type: "s", value: `questglot${String(this.#tokens)}` }]]]);
    const session = z.string().parse(option(created, "session_handle"));
    const wanted = ACTIONS.map((action): [string, [string, Variant][]] => {
      const { accelerator } = this.#shortcuts[action];
      const trigger = accelerator === null ? null : toTrigger(accelerator);
      return [action, [["description", { type: "s", value: NAMES[action] }], ...(trigger === null ? [] : [["preferred_trigger", { type: "s", value: trigger }] satisfies [string, Variant]])]];
    });
    this.#o.onAsked();
    const [code, bound] = await this.#request(bus, "BindShortcuts", "oa(sa{sv})sa{sv}", (token) => [session, wanted, "", [token]]);
    if (code !== 0) {
      this.#deny();
      return;
    }
    this.#session = session;
    await this.#read(bus, option(bound, "shortcuts"));
  }

  /** The portal answers twice: at once with a handle, and with a signal when it is done, which can take as long as the user does. */
  async #request(bus: BusConnection, member: string, signature: string, values: (token: [string, Variant]) => unknown[]): Promise<z.infer<typeof response>> {
    this.#tokens += 1;
    const token = `questglot${String(this.#tokens)}`;
    const path = `${PORTAL.path}/request/${bus.name.slice(1).replaceAll(".", "_")}/${token}`;
    const answer = new Promise<z.infer<typeof response>>((resolve) => { this.#requests.set(path, resolve); });
    try {
      await bus.call({ ...PORTAL, interface: GLOBAL_SHORTCUTS, member }, signature, values(["handle_token", { type: "s", value: token }]));
      return await answer;
    } finally {
      this.#requests.delete(path);
    }
  }

  #answerAll(): void {
    for (const answer of this.#requests.values()) answer([2, []]);
  }

  /** KDE would give the same key to two programs without a word. */
  async #isFree(bus: BusConnection, code: number): Promise<boolean> {
    const [holders] = holderList.parse(await bus.call({ ...KEYS, member: "globalShortcutsByKey" }, "(ai)(i)", [[[code, 0, 0, 0]], [0]]));
    return holders.every(([, , component]) => component === APP_ID);
  }

  async #key(bus: BusConnection, action: Action): Promise<number> {
    const [keys] = keyList.parse(await bus.call({ ...KEYS, member: "shortcutKeys" }, "as", [[APP_ID, action, APP_NAME, NAMES[action]]]));
    return keys.flatMap(([codes]) => codes.slice(0, 1)).find((code) => code !== 0) ?? 0;
  }

  /** Takes over what KDE uses. `described` has KDE's own words for the keys. */
  async #read(bus: BusConnection, described?: unknown): Promise<void> {
    const texts = new Map(listed.safeParse(described).data?.map(([id, details]) => [id, option(details, "trigger_description")]));
    const keys: Keys = { capture: null, previous: null, next: null, view: null };
    for (const action of ACTIONS) {
      const code = await this.#key(bus, action);
      const shortcut = this.#shortcuts[action];
      if (code === 0 && shortcut.state === "refused") continue;
      keys[action] = fromKde(code);
      const text = texts.get(action);
      const other = typeof text === "string" && text !== "" ? text : "Set in KDE";
      this.#want(action, code === 0 ? null : (keys[action] ?? other));
    }
    this.#o.onKeys(keys);
    this.#o.onChange();
  }

  #receive({ path, interface: from, member, values }: Signal): void {
    if (member === "Response") {
      const answer = response.safeParse(values);
      if (answer.success) this.#requests.get(path)?.(answer.data);
      return;
    }
    if (from === BUS.interface && member === "NameOwnerChanged") {
      const [service, , owner] = values;
      if (SERVICES.some((name) => name === service) && owner === "") this.#rebind();
      return;
    }
    const [session, id] = values;
    if (from !== GLOBAL_SHORTCUTS || session !== this.#session || session === null) return;
    if (member === "Activated" && isAction(id)) {
      this.#shortcuts[id].presses += 1;
      this.#o.onChange();
      this.#o.pressed(id);
    } else if (member === "ShortcutsChanged") {
      this.#inTurn(async () => { if (this.#bus) await this.#read(this.#bus, id); });
    }
  }

  /** A restarted service has forgotten the app. */
  #rebind(): void {
    const wasBound = this.#session !== null;
    this.#answerAll();
    if (!wasBound) return;
    clearTimeout(this.#retry);
    this.#retry = setTimeout(() => {
      this.#inTurn(async () => {
        const bus = await this.#connect();
        await bus.call({ ...PORTAL, interface: "org.freedesktop.host.portal.Registry", member: "Register" }, "sa{sv}", [APP_ID, []]).catch(() => undefined);
        await this.#bind(bus);
      });
    }, this.#o.retryMs ?? 1000);
  }
}
