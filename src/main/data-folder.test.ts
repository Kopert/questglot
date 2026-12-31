import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { portableFolder } from "./data-folder.ts";

let root: string;
beforeEach(async () => { root = await mkdtemp(join(tmpdir(), "José Silva ")); });
afterEach(async () => { await rm(root, { recursive: true }); });

test("is only there when a data folder lies next to the program", async () => {
  const program = join(root, "questglot.exe");
  expect(portableFolder({ appImage: undefined, program })).toBeNull();
  await mkdir(join(root, "Questglot data"));
  expect(portableFolder({ appImage: undefined, program })).toBe(join(root, "Questglot data"));
});
test("is looked for next to the AppImage, not inside it", async () => {
  await mkdir(join(root, "Questglot data"));
  expect(portableFolder({ appImage: join(root, "Questglot.AppImage"), program: "/tmp/.mount_x/questglot" })).toBe(join(root, "Questglot data"));
});
