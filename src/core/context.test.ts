import { expect, test } from "vitest";
import { capture, fact, profile, result, said } from "../../tests/support/samples.ts";
import { buildContext } from "./context.ts";

const line = (n: number) => capture(String(n), { result: said(`s${String(n)}`, `t${String(n)}`) });
const sources = (history: Parameters<typeof buildContext>[1]): string[] => buildContext(profile(), history).recent.map((r) => r.source);

test("keeps the last 8 captures, oldest first", () => {
  expect(sources([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(line))).toEqual(["s2", "s3", "s4", "s5", "s6", "s7", "s8", "s9"]);
});
test("leaves out menus, titles and captures without text, without giving them a place", () => {
  const extras = [result({ kind: "menu" }), result({ kind: "title" }), result({ blocks: [] })].map((r, i) => capture(`x${String(i)}`, { result: r }));
  expect(sources([line(1), ...extras, line(2)])).toEqual(["s1", "s2"]);
});
test("ignores waiting and failed captures", () => {
  expect(sources([line(1), capture("w", { state: "waiting", result: null }), capture("f", { state: "failed", result: null, failure: { kind: "timeout" } })])).toEqual(["s1"]);
});
test("drops the oldest lines once the text passes 1,500 characters", () => {
  const long = (id: string) => capture(id, { result: said(id.repeat(300), "t".repeat(300)) });
  expect(sources([long("a"), long("b"), long("c")])).toEqual(["b".repeat(300), "c".repeat(300)]);
});
test("joins the blocks of a capture and names the speaker", () => {
  const blocks = [{ source: "一", translation: "One", speaker: "Yuki", box: null }, { source: "二", translation: "Two", speaker: null, box: null }];
  expect(buildContext(profile(), [capture("a", { result: result({ blocks }) })]).recent).toEqual([{ source: "一\n二", translation: "Yuki: One\nTwo" }]);
});
test("a speaker that the translation already names is not named twice", () => {
  const blocks = [{ source: "村長「娘が…」", translation: "Chief: My daughter…", speaker: "Chief", box: null }];
  expect(buildContext(profile(), [capture("a", { result: result({ blocks }) })]).recent[0]?.translation).toBe("Chief: My daughter…");
});
test("copies languages, facts and the request to condense from the profile", () => {
  const p = profile({ targetLanguage: "Portuguese", sourceLanguage: "Japanese", facts: [fact("a")], condenseFacts: true });
  expect(buildContext(p, [])).toEqual({ targetLanguage: "Portuguese", sourceLanguage: "Japanese", facts: [fact("a")], recent: [], condenseFacts: true });
});
