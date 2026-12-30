import { request } from "node:http";
import { createServer } from "node:net";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { ActionReply } from "../shared/state.ts";
import type { Action } from "../shared/types.ts";
import { UrlServer } from "./url-server.ts";

const secret = "a".repeat(48);
let port: number;
let ran: Action[];
let reply: ActionReply;
let server: UrlServer;

async function freePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((resolve) => { probe.listen(0, "127.0.0.1", resolve); });
  const address = probe.address();
  await new Promise((resolve) => { probe.close(resolve); });
  if (address === null || typeof address === "string") throw new Error("No port");
  return address.port;
}
function get(path: string, options: { method?: string; host?: string; address?: string } = {}): Promise<{ status: number; body: unknown }> {
  return new Promise((resolve, reject) => {
    const sent = request({ host: options.address ?? "127.0.0.1", port, path, method: options.method ?? "GET", agent: false, headers: { host: options.host ?? `127.0.0.1:${String(port)}` } }, (answer) => {
      let text = "";
      answer.setEncoding("utf8").on("data", (part: string) => { text += part; });
      answer.on("end", () => { resolve({ status: answer.statusCode ?? 0, body: text === "" ? null : JSON.parse(text) }); });
    });
    sent.on("error", reject);
    sent.end();
  });
}

beforeEach(async () => {
  ran = [];
  reply = { ok: true };
  server = new UrlServer((action) => { ran.push(action); return Promise.resolve(reply); });
  port = await freePort();
  await server.start(port, secret);
});
afterEach(async () => { await server.stop(); });

test.each<Action>(["capture", "previous", "next", "view", "redo"])("/%s runs the action", async (action) => {
  expect(await get(`/${secret}/${action}`)).toEqual({ status: 200, body: { ok: true } });
  expect(ran).toEqual([action]);
});
test("a failed action says why", async () => {
  reply = { ok: false, reason: "no-window" };
  expect(await get(`/${secret}/capture`)).toEqual({ status: 409, body: { ok: false, reason: "no-window" } });
});
describe("refused, without running anything", () => {
  test.each([[`/${"b".repeat(48)}/capture`], ["/capture"], [`/${secret}`], [`/${secret}/`], [`/${secret}/delete`], [`/${secret}/capture/x`], ["/"], [`/${secret}/constructor`]])("%s is not found", async (path) => {
    expect((await get(path)).status).toBe(404);
    expect(ran).toEqual([]);
  });
  test.each(["POST", "PUT", "DELETE", "OPTIONS"])("%s is not allowed", async (method) => {
    expect((await get(`/${secret}/capture`, { method })).status).toBe(405);
    expect(ran).toEqual([]);
  });
  test("another Host is forbidden, as when a website points its own name here", async () => {
    for (const host of ["evil.example", `evil.example:${String(port)}`, "127.0.0.1", "localhost:1"]) {
      expect((await get(`/${secret}/capture`, { host })).status).toBe(403);
    }
    expect(ran).toEqual([]);
    expect((await get(`/${secret}/capture`, { host: `localhost:${String(port)}` })).status).toBe(200);
  });
});
test("only this computer can reach it", async () => {
  await expect(get(`/${secret}/capture`, { address: "127.0.0.2" })).rejects.toThrow("ECONNREFUSED");
});
test("a port in use is explained", async () => {
  await expect(new UrlServer(() => Promise.resolve({ ok: true })).start(port, secret)).rejects.toThrow(`Port ${String(port)} is already in use`);
});
test("starting again replaces the secret, and stopping closes the port", async () => {
  await server.start(port, "c".repeat(48));
  expect((await get(`/${secret}/capture`)).status).toBe(404);
  expect((await get(`/${"c".repeat(48)}/capture`)).status).toBe(200);
  await server.stop();
  await expect(get(`/${"c".repeat(48)}/capture`)).rejects.toThrow("ECONNREFUSED");
});

test("switching off while it is still starting leaves nothing running", async () => {
  await server.stop();
  await Promise.all([server.start(port, secret), server.stop()]);
  await expect(get(`/${secret}/next`)).rejects.toThrow("ECONNREFUSED");
});
test("starting again with the same port and secret leaves requests in progress alone", async () => {
  let finish = (): void => undefined;
  const busy = new UrlServer(() => new Promise((resolve) => { finish = () => { resolve({ ok: true }); }; }));
  await server.stop();
  await busy.start(port, secret);
  const answer = get(`/${secret}/view`);
  await new Promise((resolve) => { setTimeout(resolve, 50); });
  await busy.start(port, secret);
  finish();
  expect((await answer).status).toBe(200);
  await busy.start(port, "b".repeat(48));
  expect((await get(`/${secret}/view`)).status).toBe(404);
  await busy.stop();
});
