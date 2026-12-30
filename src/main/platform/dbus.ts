import { connect as openSocket, type Socket } from "node:net";

/** A value together with its D-Bus type, where the receiver has to be told. */
export interface Variant {
  type: string;
  value: unknown;
}
export interface Target {
  destination: string;
  path: string;
  interface: string;
  member: string;
}
export interface Signal {
  path: string;
  interface: string;
  member: string;
  values: unknown[];
}
export interface BusConnection {
  readonly name: string;
  call(target: Target, signature?: string, values?: readonly unknown[]): Promise<unknown[]>;
  onSignal(listener: (signal: Signal) => void): void;
  onClose(listener: () => void): void;
  close(): void;
}

const TIMEOUT_MS = 10_000;
const MOST_BYTES = 134_217_728; // The largest message that D-Bus allows.
const ALIGNMENT: Readonly<Record<string, number>> = { y: 1, g: 1, v: 1, n: 2, q: 2, b: 4, i: 4, u: 4, s: 4, o: 4, a: 4, x: 8, t: 8, d: 8, "(": 8, "{": 8 };
const alignmentOf = (type: string): number => {
  const size = ALIGNMENT[type.charAt(0)];
  if (size === undefined) throw new Error(`Unknown D-Bus type ${JSON.stringify(type)}`);
  return size;
};

/** Splits "sa{sv}u" into "s", "a{sv}" and "u". */
function splitTypes(signature: string): string[] {
  const types: string[] = [];
  let start = 0;
  while (start < signature.length) {
    let end = start;
    while (signature.charAt(end) === "a") end += 1;
    let depth = 0;
    do {
      const character = signature.charAt(end);
      if (character === "") throw new Error(`Incomplete D-Bus signature ${JSON.stringify(signature)}`);
      if (character === "(" || character === "{") depth += 1;
      if (character === ")" || character === "}") depth -= 1;
      end += 1;
    } while (depth > 0);
    types.push(signature.slice(start, end));
    start = end;
  }
  return types;
}
const inner = (type: string): string => type.slice(1, -1);

function listOf(value: unknown): readonly unknown[] {
  if (!Array.isArray(value)) throw new Error("A D-Bus list or structure needs a list");
  return value;
}
function isVariant(value: unknown): value is Variant {
  return typeof value === "object" && value !== null && "type" in value && typeof value.type === "string" && "value" in value;
}

class Writer {
  #data = Buffer.alloc(256);
  length = 0;

  bytes(): Buffer {
    return this.#data.subarray(0, this.length);
  }

  align(size: number): void {
    this.#take((size - (this.length % size)) % size);
  }

  /** Adds bytes. The callback gets the memory after it has grown, which can be another one than before. */
  #add(size: number, fill: (data: Buffer, start: number) => void): void {
    const start = this.#take(size);
    fill(this.#data, start);
  }

  /** Reserves the next bytes and says where they begin. */
  #take(size: number): number {
    const start = this.length;
    this.length += size;
    if (this.length > this.#data.length) this.#data = Buffer.concat([this.#data], this.length * 2);
    return start;
  }

  #text(text: string, lengthBytes: 1 | 4): void {
    const size = Buffer.byteLength(text);
    this.#add(lengthBytes, (data, start) => { data.writeUIntLE(size, start, lengthBytes); });
    this.#add(size + 1, (data, start) => { data.write(text, start); });
  }

  write(type: string, value: unknown): void {
    this.align(alignmentOf(type));
    switch (type.charAt(0)) {
      case "y": this.#add(1, (data, start) => { data.writeUInt8(Number(value), start); }); break;
      case "b": this.#add(4, (data, start) => { data.writeUInt32LE(value === true ? 1 : 0, start); }); break;
      case "n": this.#add(2, (data, start) => { data.writeInt16LE(Number(value), start); }); break;
      case "q": this.#add(2, (data, start) => { data.writeUInt16LE(Number(value), start); }); break;
      case "i": this.#add(4, (data, start) => { data.writeInt32LE(Number(value), start); }); break;
      case "u": this.#add(4, (data, start) => { data.writeUInt32LE(Number(value), start); }); break;
      case "x": this.#add(8, (data, start) => { data.writeBigInt64LE(BigInt(Number(value)), start); }); break;
      case "t": this.#add(8, (data, start) => { data.writeBigUInt64LE(BigInt(Number(value)), start); }); break;
      case "d": this.#add(8, (data, start) => { data.writeDoubleLE(Number(value), start); }); break;
      case "s": case "o": this.#text(String(value), 4); break;
      case "g": this.#text(String(value), 1); break;
      case "v":
        if (!isVariant(value)) throw new Error("A D-Bus variant needs a type and a value");
        this.#text(value.type, 1);
        this.write(value.type, value.value);
        break;
      case "a": this.#list(type.slice(1), listOf(value)); break;
      default: { // A structure or a dictionary entry.
        const values = listOf(value);
        for (const [i, part] of splitTypes(inner(type)).entries()) this.write(part, values[i]);
      }
    }
  }

  #list(type: string, items: readonly unknown[]): void {
    const size = this.#take(4);
    this.align(alignmentOf(type));
    const start = this.length;
    for (const item of items) this.write(type, item);
    this.#data.writeUInt32LE(this.length - start, size);
  }
}

class Reader {
  readonly #data: Buffer;
  readonly #little: boolean;
  position = 0;

  constructor(data: Uint8Array, little: boolean) {
    this.#data = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
    this.#little = little;
  }

  align(size: number): void {
    this.position += (size - (this.position % size)) % size;
  }

  #take(size: number): number {
    const start = this.position;
    if (start + size > this.#data.length) throw new Error("A D-Bus message ends too early");
    this.position += size;
    return start;
  }

  #number(size: 1 | 2 | 4, signed: boolean): number {
    const at = this.#take(size);
    if (signed) return this.#little ? this.#data.readIntLE(at, size) : this.#data.readIntBE(at, size);
    return this.#little ? this.#data.readUIntLE(at, size) : this.#data.readUIntBE(at, size);
  }

  #text(size: number): string {
    const start = this.#take(size + 1);
    return this.#data.toString("utf8", start, start + size);
  }

  read(type: string): unknown {
    this.align(alignmentOf(type));
    switch (type.charAt(0)) {
      case "y": return this.#number(1, false);
      case "b": return this.#number(4, false) !== 0;
      case "n": return this.#number(2, true);
      case "q": return this.#number(2, false);
      case "i": return this.#number(4, true);
      case "u": return this.#number(4, false);
      case "x": { const at = this.#take(8); return Number(this.#little ? this.#data.readBigInt64LE(at) : this.#data.readBigInt64BE(at)); }
      case "t": { const at = this.#take(8); return Number(this.#little ? this.#data.readBigUInt64LE(at) : this.#data.readBigUInt64BE(at)); }
      case "d": { const at = this.#take(8); return this.#little ? this.#data.readDoubleLE(at) : this.#data.readDoubleBE(at); }
      case "s": case "o": return this.#text(this.#number(4, false));
      case "g": return this.#text(this.#number(1, false));
      case "v": {
        const held = this.#text(this.#number(1, false));
        return { type: held, value: this.read(held) };
      }
      case "a": {
        const size = this.#number(4, false);
        this.align(alignmentOf(type.slice(1)));
        const end = this.position + size;
        if (end > this.#data.length) throw new Error("A D-Bus list ends too early");
        const items: unknown[] = [];
        while (this.position < end) items.push(this.read(type.slice(1)));
        return items;
      }
      default: return splitTypes(inner(type)).map((part) => this.read(part));
    }
  }
}

export function writeValues(signature: string, values: readonly unknown[]): Uint8Array {
  const writer = new Writer();
  for (const [i, type] of splitTypes(signature).entries()) writer.write(type, values[i]);
  return new Uint8Array(writer.bytes());
}
/** Dictionaries come back as lists of pairs, and variants with their type. */
export function readValues(signature: string, data: Uint8Array, little = true): unknown[] {
  const reader = new Reader(data, little);
  return splitTypes(signature).map((type) => reader.read(type));
}

export function socketPath(env: NodeJS.ProcessEnv): string | null {
  for (const address of (env["DBUS_SESSION_BUS_ADDRESS"] ?? "").split(";")) {
    const found = /^unix:(?:.*,)?(path|abstract)=([^,]+)/.exec(address);
    if (found) return `${found[1] === "abstract" ? "\0" : ""}${decodeURIComponent(found[2] ?? "")}`;
  }
  const folder = env["XDG_RUNTIME_DIR"];
  return folder ? `${folder}/bus` : null;
}

const [CALL, ANSWER, ERROR, SIGNAL] = [1, 2, 3, 4];
const FIELD = { path: 1, interface: 2, member: 3, error: 4, replyTo: 5, destination: 6, signature: 8 } as const;
const HEADER = "yyyyuua(yv)";
const text = (value: unknown): string => (typeof value === "string" ? value : "");

/** A connection to the session's D-Bus, with only what the app needs: calls, answers and signals. */
export class Bus implements BusConnection {
  name = "";
  readonly #socket: Socket;
  readonly #waiting = new Map<number, { resolve: (values: unknown[]) => void; reject: (error: Error) => void }>();
  readonly #signalListeners: ((signal: Signal) => void)[] = [];
  readonly #closeListeners: (() => void)[] = [];
  #serial = 0;
  #received = Buffer.alloc(0);
  #closed = false;

  private constructor(socket: Socket) {
    this.#socket = socket;
  }

  static async connect(env: NodeJS.ProcessEnv): Promise<Bus> {
    const path = socketPath(env);
    if (path === null) throw new Error("This session has no D-Bus");
    const socket = openSocket({ path });
    await new Promise<void>((resolve, reject) => {
      const user = Buffer.from(String(process.getuid?.() ?? 0)).toString("hex");
      const fail = (error: Error): void => { socket.destroy(); reject(error); };
      socket.setTimeout(TIMEOUT_MS, () => { fail(new Error("D-Bus did not answer")); });
      socket.once("error", fail);
      socket.once("connect", () => { socket.write(`\0AUTH EXTERNAL ${user}\r\n`); });
      socket.once("data", (answer) => {
        if (!answer.toString("latin1").startsWith("OK ")) { fail(new Error("D-Bus refused the login")); return; }
        socket.off("error", fail);
        socket.setTimeout(0);
        socket.write("BEGIN\r\n");
        resolve();
      });
    });
    const bus = new Bus(socket);
    socket.on("data", (data: Uint8Array) => { bus.#receive(data); });
    socket.on("error", () => { bus.close(); });
    socket.on("close", () => { bus.close(); });
    const [name] = await bus.call({ destination: "org.freedesktop.DBus", path: "/org/freedesktop/DBus", interface: "org.freedesktop.DBus", member: "Hello" });
    bus.name = text(name);
    return bus;
  }

  onSignal(listener: (signal: Signal) => void): void {
    this.#signalListeners.push(listener);
  }

  onClose(listener: () => void): void {
    this.#closeListeners.push(listener);
  }

  call(target: Target, signature = "", values: readonly unknown[] = []): Promise<unknown[]> {
    if (this.#closed) return Promise.reject(new Error("The D-Bus connection is closed"));
    this.#serial += 1;
    const serial = this.#serial;
    const body = writeValues(signature, values);
    const fields: [number, Variant][] = [
      [FIELD.path, { type: "o", value: target.path }], [FIELD.interface, { type: "s", value: target.interface }],
      [FIELD.member, { type: "s", value: target.member }], [FIELD.destination, { type: "s", value: target.destination }],
    ];
    if (signature !== "") fields.push([FIELD.signature, { type: "g", value: signature }]);
    const header = writeValues(HEADER, ["l".charCodeAt(0), CALL, 0, 1, body.length, serial, fields]);
    this.#socket.write(Buffer.concat([header, Buffer.alloc((8 - (header.length % 8)) % 8), body]));
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#waiting.delete(serial);
        reject(new Error(`${target.member} was not answered`));
      }, TIMEOUT_MS);
      this.#waiting.set(serial, {
        resolve: (answer) => { clearTimeout(timer); resolve(answer); },
        reject: (error) => { clearTimeout(timer); reject(error); },
      });
    });
  }

  close(): void {
    if (this.#closed) return;
    this.#closed = true;
    this.#socket.destroy();
    for (const { reject } of this.#waiting.values()) reject(new Error("The D-Bus connection was closed"));
    this.#waiting.clear();
    for (const listener of this.#closeListeners) listener();
  }

  #receive(data: Uint8Array): void {
    this.#received = Buffer.concat([this.#received, data]);
    try {
      while (this.#received.length >= 16) {
        const little = this.#received[0] === "l".charCodeAt(0);
        const number = (at: number): number => (little ? this.#received.readUInt32LE(at) : this.#received.readUInt32BE(at));
        const fieldsEnd = 16 + number(12);
        const start = fieldsEnd + ((8 - (fieldsEnd % 8)) % 8);
        const end = start + number(4);
        if (end > MOST_BYTES) throw new Error("A D-Bus message is too large");
        if (this.#received.length < end) return;
        const message = this.#received.subarray(0, end);
        this.#received = this.#received.subarray(end);
        this.#handle(message.subarray(0, fieldsEnd), message.subarray(start), little);
      }
    } catch (error) {
      // Where the next message begins is unknown now.
      console.error("The D-Bus connection is given up:", error);
      this.close();
    }
  }

  #handle(header: Uint8Array, body: Uint8Array, little: boolean): void {
    const [, kind, , , , , list] = readValues(HEADER, header, little);
    const fields = new Map(listOf(list).map((entry) => {
      const [id, value] = listOf(entry);
      return [id, isVariant(value) ? value.value : null];
    }));
    const values = readValues(text(fields.get(FIELD.signature)), body, little);
    if (kind === SIGNAL) {
      const signal = { path: text(fields.get(FIELD.path)), interface: text(fields.get(FIELD.interface)), member: text(fields.get(FIELD.member)), values };
      for (const listener of this.#signalListeners) listener(signal);
      return;
    }
    if (kind !== ANSWER && kind !== ERROR) return;
    const serial = Number(fields.get(FIELD.replyTo));
    const waiting = this.#waiting.get(serial);
    this.#waiting.delete(serial);
    if (kind === ANSWER) waiting?.resolve(values);
    else waiting?.reject(new Error(`${text(fields.get(FIELD.error))}: ${text(values[0])}`));
  }
}
