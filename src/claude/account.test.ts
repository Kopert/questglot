import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { fakeClaude as fake } from "../../tests/support/fake-claude.ts";
import { findClaude, readAccount } from "./account.ts";

let root: string;
beforeEach(async () => { root = await mkdtemp(join(tmpdir(), "José Silva ")); });
afterEach(async () => { await rm(root, { recursive: true }); });

describe("readAccount", () => {
  const read = (mode: string, path = fake) => readAccount(path, join(root, "claude dir"), { ...process.env, FAKE_CLAUDE: mode, FAKE_CLAUDE_LOG: join(root, "log"), ANTHROPIC_API_KEY: "x" });
  test("reports email and plan of the chosen folder", async () => {
    expect(await read("ok")).toEqual({ state: "ready", email: "name@example.com", plan: "pro" });
    const log = await readFile(join(root, "log"), "utf8");
    expect(log).toContain(JSON.stringify(join(root, "claude dir")));
    expect(log).not.toContain("ANTHROPIC_API_KEY");
  });
  test.each([["auth", { state: "loggedOut" }], ["status-bare", { state: "ready", email: null, plan: null }], ["status-text", { state: "unknown" }]])(
    "%s", async (mode, status) => { expect(await read(mode)).toEqual(status); });
  test("a missing program is not a logged out account", async () => {
    expect(await read("ok", join(root, "nothing"))).toEqual({ state: "noClaude" });
    // The system refuses this one in a different way: Node.js throws at once instead of reporting it.
    await writeFile(join(root, "file"), "");
    expect(await read("ok", join(root, "file", "claude"))).toEqual({ state: "noClaude" });
  });
});

describe("findClaude", () => {
  const put = async (...parts: string[]): Promise<string> => {
    const file = join(root, ...parts);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, "");
    await chmod(file, 0o755);
    return file;
  };
  const npmExe = ["npm", "node_modules", "@anthropic-ai", "claude-code", "bin", "claude.exe"];

  // A Windows path holds a colon, which separates folders on Linux.
  test.skipIf(process.platform === "win32")("searches PATH first, then the usual install folder", async () => {
    const usual = await put(".local", "bin", "claude");
    expect(await findClaude(null, { HOME: root, PATH: "/nowhere" }, "linux")).toBe(usual);
    const first = await put("bin", "claude");
    expect(await findClaude(null, { HOME: root, PATH: `/nowhere:${join(root, "bin")}` }, "linux")).toBe(first);
  });
  test("ignores files that cannot be run", async () => {
    await chmod(await put("bin", "claude"), 0o644);
    expect(await findClaude(null, { PATH: join(root, "bin") }, "linux")).toBeNull();
  });
  test("on Windows finds claude.exe through Path, whatever its case", async () => {
    const exe = await put("winget", "claude.exe");
    expect(await findClaude(null, { Path: `/nowhere;${join(root, "winget")}` }, "win32")).toBe(exe);
  });
  test("on Windows uses the program inside an npm install, not its .cmd file", async () => {
    await put("npm", "claude.cmd");
    expect(await findClaude(null, { Path: join(root, "npm") }, "win32")).toBeNull();
    const exe = await put(...npmExe);
    expect(await findClaude(null, { Path: join(root, "npm") }, "win32")).toBe(exe);
    expect(await findClaude(null, { APPDATA: root }, "win32")).toBe(exe);
    expect(await findClaude(join(root, "npm", "claude.cmd"), {}, "win32")).toBe(exe);
  });
  test("a path set by the user is the only one used", async () => {
    const other = await put("other", "claude");
    await put("bin", "claude");
    expect(await findClaude(other, { PATH: join(root, "bin") }, "linux")).toBe(other);
    expect(await findClaude(join(root, "gone"), { PATH: join(root, "bin") }, "linux")).toBeNull();
  });
});
