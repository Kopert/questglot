import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { dataFolder } from "./data-folder.ts";

let root: string;
beforeEach(async () => { root = await mkdtemp(join(tmpdir(), "José Silva ")); });
afterEach(async () => { await rm(root, { recursive: true }); });
const usual = "/home/x/.config/Questglot";

test("is the usual one unless a data folder lies next to the program", async () => {
  const program = join(root, "questglot.exe");
  expect(dataFolder({ appImage: undefined, program, usual })).toBe(usual);
  await mkdir(join(root, "Questglot data"));
  expect(dataFolder({ appImage: undefined, program, usual })).toBe(join(root, "Questglot data"));
});
test("is looked for next to the AppImage, not inside it", async () => {
  await mkdir(join(root, "Questglot data"));
  expect(dataFolder({ appImage: join(root, "Questglot.AppImage"), program: "/tmp/.mount_x/questglot", usual })).toBe(join(root, "Questglot data"));
});
