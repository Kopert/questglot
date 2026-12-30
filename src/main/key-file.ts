import { randomUUID } from "node:crypto";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { z } from "zod";
import type { KeyState } from "../shared/state.ts";

export interface Crypt {
  encrypt: (text: string) => Uint8Array;
  decrypt: (data: Uint8Array) => string;
}
const saved = z.object({ encrypted: z.boolean(), key: z.string().min(1), origin: z.string().nullable() });
const isMissing = (error: unknown): boolean => error instanceof Error && "code" in error && error.code === "ENOENT";

/** Keeps the key of the endpoint, encrypted wherever the system can, together with the only server that may get it. */
export class KeyFile {
  readonly #file: string;
  /** Asked only when there is a key, because the system may ask the user for a password then. */
  readonly #openStore: () => Crypt | null;
  #state: KeyState = "none";
  #last: Promise<unknown> = Promise.resolve();

  constructor(file: string, openStore: () => Crypt | null) {
    this.#file = file;
    this.#openStore = openStore;
  }

  get state(): KeyState {
    return this.#state;
  }

  /** `origin` is the server that is in use, or null while there is none. */
  load(origin: string | null): Promise<string | null> {
    return this.#inOrder(() => this.#load(origin));
  }

  save(key: string | null, origin: string | null): Promise<void> {
    return this.#inOrder(() => this.#save(key, origin));
  }

  /** Two changes at the same moment could otherwise leave the older one on the disk. */
  #inOrder<T>(work: () => Promise<T>): Promise<T> {
    const next = this.#last.then(work);
    this.#last = next.catch(() => undefined);
    return next;
  }

  async #load(origin: string | null): Promise<string | null> {
    try {
      const { encrypted, key, origin: own } = saved.parse(JSON.parse(await readFile(this.#file, "utf8")));
      if (own !== origin) {
        this.#state = "none";
        return null;
      }
      if (!encrypted) {
        this.#state = "plain";
        return key;
      }
      const text = this.#openStore()?.decrypt(Buffer.from(key, "base64"));
      this.#state = text ? "encrypted" : "lost";
      return text ? text : null;
    } catch (error) {
      this.#state = isMissing(error) ? "none" : "lost";
      return null;
    }
  }

  async #save(key: string | null, origin: string | null): Promise<void> {
    if (key === null) {
      await rm(this.#file, { force: true });
      this.#state = "none";
      return;
    }
    const store = this.#openStore();
    const content = store ? { encrypted: true, key: Buffer.from(store.encrypt(key)).toString("base64"), origin } : { encrypted: false, key, origin };
    const temporary = `${this.#file}.${randomUUID()}.tmp`;
    try {
      await writeFile(temporary, JSON.stringify(content), { mode: 0o600, flush: true });
      await rename(temporary, this.#file);
    } catch (error) {
      await rm(temporary, { force: true });
      throw error;
    }
    this.#state = store ? "encrypted" : "plain";
  }
}
