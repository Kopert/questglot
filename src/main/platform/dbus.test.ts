import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { Bus, readValues, socketPath, writeValues } from "./dbus.ts";

describe("the D-Bus format", () => {
  test("follows the specification byte by byte", () => {
    // Text: length, characters, zero. The number after it starts at a multiple of 4.
    expect([...writeValues("su", ["abc", 7])]).toEqual([3, 0, 0, 0, 97, 98, 99, 0, 7, 0, 0, 0]);
    // List of structures: length without the padding in front of the first one, which starts at a multiple of 8.
    expect([...writeValues("a(y)", [[[5]]])]).toEqual([1, 0, 0, 0, 0, 0, 0, 0, 5]);
    expect([...writeValues("v", [{ type: "b", value: true }])]).toEqual([1, 98, 0, 0, 1, 0, 0, 0]);
  });
  test.each([
    ["(oa(sa{sv})sa{sv})", [["/a/b", [["next", [["description", { type: "s", value: "José 娘" }]]], ["view", []]], "", [["token", { type: "u", value: 3 }]]]]],
    ["asa(ai)", [["a", ""], [[[67108919, 0, 0, 0]], [[]]]]],
    ["bynqiuxtdg", [false, 255, -2, 65535, -5, 4294967295, -9, 12, 1.5, "a{sv}"]],
    ["av", [[{ type: "(ss)", value: ["a", "b"] }, { type: "ai", value: [] }]]],
  ])("%s survives a round trip", (signature, values) => {
    expect(readValues(signature, writeValues(signature, values))).toEqual(values);
  });
  test("messages of any length can be written", () => {
    for (let length = 230; length < 270; length += 1) {
      for (const [type, value] of [["u", 7], ["y", 7], ["s", "x"], ["d", 1.5], ["v", { type: "t", value: 9 }], ["as", ["y".repeat(600)]]] as const) {
        const values = ["x".repeat(length), value];
        expect(readValues(`s${type}`, writeValues(`s${type}`, values))).toEqual(values);
      }
    }
  });
  test("damaged data is refused, not guessed", () => {
    expect(() => readValues("s", new Uint8Array([200, 0, 0, 0, 97]))).toThrow();
    expect(() => readValues("ai", new Uint8Array([255, 255, 255, 255]))).toThrow();
  });
});
test("the socket is found in the address", () => {
  expect(socketPath({ DBUS_SESSION_BUS_ADDRESS: "unix:path=/run/user/1/b%20us,guid=1" })).toBe("/run/user/1/b us");
  expect(socketPath({ DBUS_SESSION_BUS_ADDRESS: "tcp:host=x;unix:abstract=/tmp/x" })).toBe("\0/tmp/x");
  expect(socketPath({ XDG_RUNTIME_DIR: "/run/user/1" })).toBe("/run/user/1/bus");
  expect(socketPath({})).toBeNull();
});

describe.runIf(process.platform === "linux" && existsSync("/usr/bin/dbus-daemon"))("a real bus", () => {
  let daemon: ChildProcess;
  let env: NodeJS.ProcessEnv;
  beforeAll(async () => {
    daemon = spawn("/usr/bin/dbus-daemon", ["--session", "--nofork", "--print-address"], { stdio: ["ignore", "pipe", "ignore"] });
    env = { DBUS_SESSION_BUS_ADDRESS: await new Promise<string>((resolve) => { daemon.stdout?.setEncoding("utf8").once("data", (text: string) => { resolve(text.trim()); }); }) };
  });
  afterAll(() => { daemon.kill(); });
  const dbus = { destination: "org.freedesktop.DBus", path: "/org/freedesktop/DBus", interface: "org.freedesktop.DBus" };

  test("calls are answered, errors are thrown with their name, and signals arrive", async () => {
    const [one, two] = [await Bus.connect(env), await Bus.connect(env)];
    expect(one.name).toMatch(/^:1\.\d+$/);
    expect(await one.call({ ...dbus, member: "NameHasOwner" }, "s", [two.name])).toEqual([true]);
    await expect(one.call({ ...dbus, member: "Nonsense" })).rejects.toThrow("UnknownMethod");
    const signals: unknown[] = [];
    one.onSignal(({ member, values }) => { if (member === "NameOwnerChanged") signals.push(values); });
    await one.call({ ...dbus, member: "AddMatch" }, "s", ["type='signal',member='NameOwnerChanged'"]);
    two.close();
    await expect.poll(() => signals).toContainEqual([two.name, two.name, ""]);
    one.close();
  });
  test("a closed connection ends what is waiting", async () => {
    const bus = await Bus.connect(env);
    let closed = false;
    bus.onClose(() => { closed = true; });
    const waiting = bus.call({ ...dbus, member: "ListNames" });
    bus.close();
    await expect(waiting).rejects.toThrow();
    await expect.poll(() => closed).toBe(true);
    await expect(bus.call({ ...dbus, member: "ListNames" })).rejects.toThrow();
  });
  test("a missing bus is an error", async () => {
    await expect(Bus.connect({ DBUS_SESSION_BUS_ADDRESS: "unix:path=/nowhere/bus" })).rejects.toThrow();
  });
});
