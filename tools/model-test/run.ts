// Tests how well the models of an endpoint read the pictures in this folder. Read docs/model-testing.md first: this uses the limits of a real account.
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { setTimeout as wait } from "node:timers/promises";
import { parseArgs } from "node:util";
import { z } from "zod";
import { parseRelativeResult } from "../../src/core/result.ts";
import { score } from "../../src/core/score.ts";
import { readAddress } from "../../src/endpoint/address.ts";
import { send, type Connection } from "../../src/endpoint/request.ts";
import { answerText, requestBody } from "../../src/endpoint/translator.ts";
import { groupOf, type TestedModel } from "../../src/shared/tested-models.ts";
import type { TranslationResult } from "../../src/shared/types.ts";
import { MOST_AT_ONCE, Pace, StoppedError, type Attempt } from "./pace.ts";
import type { TestPicture } from "../../src/core/test-picture.ts";
import { readPictures } from "./pictures.ts";

const USAGE = `Usage: npm run test-models -- --models <name,name> [--env <file with ENDPOINT_URL and ENDPOINT_KEY>] [--runs 3] [--pictures <name,name>]
       [--at-once ${String(MOST_AT_ONCE)}] [--answers <folder>] [--yes]`;
const TIMEOUT_MS = 60_000;

const savedAnswer = z.object({
  /** Tells whether the picture, the prompt or the address have changed since. */
  asked: z.string(),
  seconds: z.number(),
  text: z.string().nullable(),
  /** Why there is no answer. */
  failure: z.string().nullable(),
});
type Answer = z.infer<typeof savedAnswer>;
interface Job {
  model: string;
  picture: TestPicture;
  run: number;
  body: unknown;
  asked: string;
  file: string;
}

function readOptions() {
  const { values } = parseArgs({ options: {
    models: { type: "string" }, env: { type: "string" }, runs: { type: "string", default: "3" }, pictures: { type: "string" },
    "at-once": { type: "string", default: String(MOST_AT_ONCE) }, answers: { type: "string", default: join(import.meta.dirname, "answers") }, yes: { type: "boolean", default: false },
  } });
  if (values.env !== undefined) process.loadEnvFile(values.env);
  const list = (text: string | undefined): string[] => [...new Set((text ?? "").split(",").map((name) => name.trim()).filter((name) => name !== ""))];
  const count = (text: string, name: string, most: number): number => {
    const number = Number(text);
    if (!Number.isInteger(number) || number < 1 || number > most) throw new Error(`--${name} has to be a number from 1 to at most ${String(most)}.`);
    return number;
  };
  const address = readAddress(process.env["ENDPOINT_URL"] ?? "")?.address;
  if (address === undefined) throw new Error("ENDPOINT_URL is missing or is not an address.");
  const models = list(values.models);
  if (models.length === 0) throw new Error("Name at least one model.");
  const connection: Connection = { address, key: process.env["ENDPOINT_KEY"]?.trim() || null };
  return { connection, models, pictures: list(values.pictures), runs: count(values.runs, "runs", 10), atOnce: count(values["at-once"], "at-once", MOST_AT_ONCE), answers: values.answers, yes: values.yes };
}

async function readAnswer({ file, asked }: Job): Promise<Answer | null> {
  let text: string;
  try {
    text = await readFile(file, "utf8");
  } catch {
    return null;
  }
  const answer = savedAnswer.parse(JSON.parse(text));
  return answer.asked === asked ? answer : null;
}

/** Asks once. Throws when asking again, or asking for anything else, would be of no use. */
async function ask(connection: Connection, { model, body, asked }: Job): Promise<Attempt<Answer>> {
  const started = performance.now();
  const end = (text: string | null, failure: string | null): Attempt<Answer> =>
    ({ refused: null, value: { asked, seconds: Math.round((performance.now() - started) / 100) / 10, text, failure } });
  let answer;
  try {
    answer = await send(connection, "/chat/completions", { body, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    return end(null, "No answer in time");
  }
  if (answer.kind === "ok") return end(answerText(answer.json), null);
  if (answer.kind === "unreachable") throw new StoppedError(answer.message);
  const { status, message, retryAfterMs } = answer;
  if (status === 429) {
    console.log(`Refused as too many (${model}): ${message}`);
    return { ...end(null, message), refused: { retryAfterMs } };
  }
  if ([401, 402, 403, 404].includes(status) || (status >= 300 && status < 400)) throw new StoppedError(`${model}: ${message}`);
  return end(null, `${String(status)}: ${message}`);
}

const readResult = ({ picture }: Job, { text }: Answer): TranslationResult | null => parseRelativeResult(text ?? "", picture.truth);
const round = (value: number): number => Math.round(value * 1000) / 1000;

function rate(name: string, answers: { job: Job; answer: Answer }[]): TestedModel {
  const usable = answers.flatMap(({ job, answer }) => {
    const result = readResult(job, answer);
    return result ? [{ seconds: answer.seconds, ...score(result, job.picture.truth) }] : [];
  });
  const sum = (key: "characters" | "misread" | "texts" | "placed"): number => usable.reduce((total, one) => total + one[key], 0);
  const times = usable.map(({ seconds }) => seconds).toSorted((a, b) => a - b);
  const numbers = {
    misread: sum("characters") === 0 ? 1 : Math.min(sum("misread") / sum("characters"), 1),
    placed: sum("texts") === 0 ? 0 : sum("placed") / sum("texts"),
    answered: usable.length / answers.length,
    seconds: Math.max(times[Math.floor(times.length / 2)] ?? TIMEOUT_MS / 1000, 0.1),
  };
  return { name, group: groupOf(numbers), misread: round(numbers.misread), placed: round(numbers.placed), answered: round(numbers.answered), seconds: numbers.seconds, note: null };
}

function report(answers: { job: Job; answer: Answer }[]): void {
  const models = [...Map.groupBy(answers, ({ job }) => job.model)];
  for (const [model, own] of models) {
    console.log(`\n## ${model}`);
    for (const { job, answer } of own) {
      const where = `${job.picture.name} ${String(job.run)}`;
      const result = readResult(job, answer);
      if (!result) console.log(`${where}: ${answer.failure ?? `cannot be used: ${JSON.stringify(answer.text?.slice(0, 200) ?? null)}`}`);
      else if (job.run === 1) for (const { source, translation } of result.blocks) console.log(`${where}: ${JSON.stringify(source)} → ${JSON.stringify(translation)}`);
    }
  }
  const rated = models.map(([model, own]) => rate(model, own)).toSorted((a, b) => a.misread - b.misread);
  console.log("\n## Results");
  console.table(rated.map(({ name, group, misread, placed, answered, seconds }) => ({ name, group, misread, placed, answered, seconds })));
  console.log(`\nFor "models" in src/shared/tested-models.json, after reading the samples above:\n${rated.map((model) => JSON.stringify(model)).join(",\n")}`);
}

async function main(): Promise<number> {
  let options;
  const all = await readPictures();
  try {
    options = readOptions();
    const unknown = options.pictures.filter((name) => !all.some((picture) => picture.name === name));
    if (unknown.length > 0) throw new Error(`There is no picture ${unknown.join(", ")}. There are ${all.map(({ name }) => name).join(", ")}.`);
  } catch (error) {
    console.error(`${error instanceof Error ? error.message : String(error)}\n${USAGE}`);
    return 2;
  }
  const { connection, models, runs, atOnce, answers: folder, yes } = options;
  const pictures = all.filter(({ name }) => options.pictures.length === 0 || options.pictures.includes(name));
  // Every model has its turn early, so that a wrong name shows at once.
  const jobs = Array.from({ length: runs }, (_, i) => i + 1).flatMap((run) => pictures.flatMap((picture) => models.map((model): Job => {
    const body = requestBody(model, picture);
    const asked = createHash("sha256").update(JSON.stringify([connection.address, body])).digest("hex");
    return { model, picture, run, body, asked, file: join(folder, `${encodeURIComponent(model)} ${picture.name} ${String(run)}.json`) };
  })));
  await mkdir(folder, { recursive: true });
  const done: { job: Job; answer: Answer }[] = [];
  const missing: Job[] = [];
  for (const job of jobs) {
    const answer = await readAnswer(job);
    if (answer) done.push({ job, answer });
    else missing.push(job);
  }
  console.log(`${String(missing.length)} requests to ${new URL(connection.address).host}, at most ${String(atOnce)} at once and one per model. ${String(done.length)} answers are there already.`);
  if (missing.length > 0 && !yes) {
    if (!process.stdin.isTTY) {
      console.error("Nothing was sent. Add --yes once the owner of the account has agreed to this number of requests.");
      return 2;
    }
    const terminal = createInterface({ input: process.stdin, output: process.stdout });
    const reply = await terminal.question("Send them? (yes/no) ");
    terminal.close();
    if (reply.trim().toLowerCase() !== "yes") return 2;
  }
  const pace = new Pace({ atOnce, now: () => performance.now(), wait: (ms) => wait(ms) });
  let count = 0;
  const ends = await Promise.allSettled(missing.map(async (job) => {
    const received = JSON.stringify(await pace.run(job.model, () => ask(connection, job)));
    const text = connection.key === null ? received : received.replaceAll(JSON.stringify(connection.key).slice(1, -1), "[key]");
    const answer = savedAnswer.parse(JSON.parse(text));
    await writeFile(job.file, text);
    count += 1;
    console.log(`${String(count)}/${String(missing.length)} ${job.model} ${job.picture.name} ${String(job.run)}: ${answer.failure ?? `${String(answer.seconds)} s`}`);
    done.push({ job, answer });
  }));
  const failed = ends.find((end) => end.status === "rejected");
  if (failed) {
    const reason: unknown = failed.reason;
    console.error(`Stopped: ${reason instanceof Error ? reason.message : String(reason)}\nThe answers so far are kept. Start again later to ask only for the rest.`);
    return 1;
  }
  report(done.toSorted((a, b) => jobs.indexOf(a.job) - jobs.indexOf(b.job)));
  return 0;
}

process.exitCode = await main();
