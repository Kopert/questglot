import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const project = fileURLToPath(new URL("../..", import.meta.url));
const script = join(project, "tests/fake-claude/fake-claude.mjs");
// Outside "build", because everything in there goes into the packages.
const packed = join(project, "node_modules/.cache/fake-claude/claude.exe");

/** The stand-in for Claude Code, as a program the system can start. */
export const fakeClaude = process.platform === "win32" ? packed : script;

/** Windows cannot start a script directly, so there Node.js packs it into a real program before the tests. */
export function pack(): void {
  mkdirSync(join(packed, ".."), { recursive: true });
  const config = join(packed, "../sea.json");
  writeFileSync(config, JSON.stringify({ main: script, mainFormat: "module", output: packed, disableExperimentalSEAWarning: true }));
  execFileSync(process.execPath, [`--build-sea=${config}`], { stdio: "inherit" });
}

export default function setup(): void {
  if (process.platform === "win32") pack();
}
