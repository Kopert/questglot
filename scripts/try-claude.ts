// Translates one picture with a real Claude account and prints the answer. This uses the account's limits: never run it in tests.
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ClaudeTranslator } from "../src/claude/translator.ts";
import { fitForClaude } from "../src/core/image-size.ts";
import { newProfile } from "../src/core/store.ts";
import { buildContext } from "../src/core/context.ts";

const [picture, folder] = process.argv.slice(2);
if (!picture || !folder) {
  console.error("Usage: npm run try-claude -- <picture.png> <Claude config folder, or \"default\" for this computer's own account>");
  process.exit(2);
}
const png = await readFile(picture);
if (png.toString("latin1", 1, 4) !== "PNG") throw new Error("The picture has to be a PNG file");
const size = { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
const fitted = fitForClaude(size.width, size.height);
if (fitted.width !== size.width) throw new Error(`The picture is too large: resize it to ${String(fitted.width)}x${String(fitted.height)}`);

const workDir = await mkdtemp(join(tmpdir(), "questglot-"));
const translator = new ClaudeTranslator({
  claudePath: "claude", configDir: folder === "default" ? null : folder, model: "sonnet", workDir, baseEnv: process.env, log: console.error });
translator.onUsage((usage) => { console.log("Usage:", usage); });
try {
  console.dir(await translator.translate({ png, ...size, original: size, context: buildContext(newProfile("try", "Try"), []) }), { depth: null });
} finally {
  await translator.stop();
  await rm(workDir, { recursive: true });
}
