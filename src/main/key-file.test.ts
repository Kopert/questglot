import { mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { KeyFile } from "./key-file.ts";

const KEY = "sk-secret-1234";
const HOME = "https://a.example";
const turned = (data: Uint8Array): Uint8Array => data.map((byte) => byte ^ 255);
const crypt = {
  encrypt: (text: string): Uint8Array => turned(new TextEncoder().encode(text)),
  decrypt: (data: Uint8Array): string => new TextDecoder("utf8", { fatal: true }).decode(turned(data)),
};
let root: string;
let file: string;
beforeEach(async () => { root = await mkdtemp(join(tmpdir(), "key ")); file = join(root, "endpoint-key.json"); });
afterEach(async () => { await rm(root, { recursive: true }); });

test("an encrypted key comes back, and cannot be read in the file", async () => {
  const keys = new KeyFile(file, () => crypt);
  await keys.save(KEY, HOME);
  expect(keys.state).toBe("encrypted");
  const text = await readFile(file, "latin1");
  expect(text).not.toContain(KEY);
  expect(text).not.toContain(Buffer.from(KEY).toString("base64"));
  const again = new KeyFile(file, () => crypt);
  expect(await again.load(HOME)).toBe(KEY);
  expect(again.state).toBe("encrypted");
});
test("without a key store it is a plain file that only the user can read", async () => {
  await new KeyFile(file, () => null).save(KEY, HOME);
  if (process.platform !== "win32") expect((await stat(file)).mode & 0o777).toBe(0o600);
  const again = new KeyFile(file, () => { throw new Error("not needed for a plain key"); });
  expect(await again.load(HOME)).toBe(KEY);
  expect(again.state).toBe("plain");
  expect(await readdir(root)).toEqual(["endpoint-key.json"]);
});
test("no key at all does not wake the key store", async () => {
  const open = vi.fn(() => crypt);
  const keys = new KeyFile(file, open);
  expect(await keys.load(HOME)).toBeNull();
  await keys.save(null, HOME);
  expect(keys.state).toBe("none");
  expect(open).not.toHaveBeenCalled();
});
test("a removed key is gone from the disk", async () => {
  const keys = new KeyFile(file, () => crypt);
  await keys.save(KEY, HOME);
  await keys.save(null, HOME);
  expect(await readdir(root)).toEqual([]);
  expect(keys.state).toBe("none");
});
test("a key that cannot be read any more is lost, not an error", async () => {
  await new KeyFile(file, () => crypt).save(KEY, HOME);
  const elsewhere = new KeyFile(file, () => null);
  expect(await elsewhere.load(HOME)).toBeNull();
  expect(elsewhere.state).toBe("lost");
  const broken = new KeyFile(file, () => ({ ...crypt, decrypt: () => { throw new Error("no"); } }));
  expect(await broken.load(HOME)).toBeNull();
  await writeFile(file, "{");
  const damaged = new KeyFile(file, () => crypt);
  expect(await damaged.load(HOME)).toBeNull();
  expect(damaged.state).toBe("lost");
});
test("a key is given only for the server it was entered for", async () => {
  await new KeyFile(file, () => crypt).save(KEY, HOME);
  const open = vi.fn(() => crypt);
  const keys = new KeyFile(file, open);
  for (const other of ["https://b.example", "http://a.example", "https://a.example:8443", null]) expect(await keys.load(other)).toBeNull();
  expect(keys.state).toBe("none");
  expect(open).not.toHaveBeenCalled();
  expect(await keys.load(HOME)).toBe(KEY);
  await keys.save(KEY, null);
  expect(await keys.load(HOME)).toBeNull();
});
test("changes made at the same moment happen in their order", async () => {
  const keys = new KeyFile(file, () => crypt);
  await Promise.all([keys.save(KEY, HOME), keys.save(null, HOME)]);
  expect(await readdir(root)).toEqual([]);
  await Promise.all([keys.save(null, HOME), keys.save("one", HOME), keys.save("two", HOME)]);
  expect(await keys.load(HOME)).toBe("two");
});
test("a failed change does not stop the next one", async () => {
  const keys = new KeyFile(join(root, "missing", "key.json"), () => crypt);
  await expect(keys.save(KEY, HOME)).rejects.toThrow();
  await keys.save(null, HOME);
  expect(keys.state).toBe("none");
});
