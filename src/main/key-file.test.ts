import { mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { KeyFile } from "./key-file.ts";

const KEY = "sk-secret-1234";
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
  await keys.save(KEY);
  expect(keys.state).toBe("encrypted");
  const text = await readFile(file, "latin1");
  expect(text).not.toContain(KEY);
  expect(text).not.toContain(Buffer.from(KEY).toString("base64"));
  const again = new KeyFile(file, () => crypt);
  expect(await again.load()).toBe(KEY);
  expect(again.state).toBe("encrypted");
});
test("without a key store it is a plain file that only the user can read", async () => {
  await new KeyFile(file, () => null).save(KEY);
  if (process.platform !== "win32") expect((await stat(file)).mode & 0o777).toBe(0o600);
  const again = new KeyFile(file, () => { throw new Error("not needed for a plain key"); });
  expect(await again.load()).toBe(KEY);
  expect(again.state).toBe("plain");
  expect(await readdir(root)).toEqual(["endpoint-key.json"]);
});
test("no key at all does not wake the key store", async () => {
  const open = vi.fn(() => crypt);
  const keys = new KeyFile(file, open);
  expect(await keys.load()).toBeNull();
  await keys.save(null);
  expect(keys.state).toBe("none");
  expect(open).not.toHaveBeenCalled();
});
test("a removed key is gone from the disk", async () => {
  const keys = new KeyFile(file, () => crypt);
  await keys.save(KEY);
  await keys.save(null);
  expect(await readdir(root)).toEqual([]);
  expect(keys.state).toBe("none");
});
test("a key that cannot be read any more is lost, not an error", async () => {
  await new KeyFile(file, () => crypt).save(KEY);
  const elsewhere = new KeyFile(file, () => null);
  expect(await elsewhere.load()).toBeNull();
  expect(elsewhere.state).toBe("lost");
  const broken = new KeyFile(file, () => ({ ...crypt, decrypt: () => { throw new Error("no"); } }));
  expect(await broken.load()).toBeNull();
  await writeFile(file, "{");
  const damaged = new KeyFile(file, () => crypt);
  expect(await damaged.load()).toBeNull();
  expect(damaged.state).toBe("lost");
});
