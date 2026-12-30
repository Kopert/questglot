import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { readTestPicture, type TestPicture } from "../../src/core/test-picture.ts";

export const FOLDER = join(import.meta.dirname, "pictures");

export async function readPictures(): Promise<TestPicture[]> {
  const names = (await readdir(FOLDER)).filter((file) => file.endsWith(".json")).map((file) => file.slice(0, -5)).toSorted();
  return Promise.all(names.map((name) => readTestPicture(FOLDER, name)));
}
