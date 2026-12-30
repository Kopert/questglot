import { describe, expect, test } from "vitest";
import { fact } from "../../tests/support/samples.ts";
import { applyFactChanges, canLock, withUserFact } from "./facts.ts";

const newId = (): string => "new";
const many = (count: number, locked = false) => Array.from({ length: count }, (_, i) => fact(String(i), `Fact ${String(i)}`, locked));

describe("applyFactChanges", () => {
  test("adds, replaces and removes", () => {
    const changed = applyFactChanges([fact("a"), fact("b")], [
      { op: "add", text: "  Yuki is\nthe chief's daughter " }, { op: "replace", id: "a", text: "Better" }, { op: "remove", id: "b" }], newId);
    expect(changed).toEqual({ facts: [fact("a", "Better"), fact("new", "Yuki is the chief's daughter")], dropped: 0 });
  });
  test("drops a 31st fact", () => {
    const facts = many(30);
    expect(applyFactChanges(facts, [{ op: "add", text: "One more" }], newId)).toEqual({ facts, dropped: 1 });
  });
  test("drops an addition past 2,000 characters", () => {
    const facts = [fact("a", "x".repeat(1990))];
    expect(applyFactChanges(facts, [{ op: "add", text: "y".repeat(11) }], newId)).toEqual({ facts, dropped: 1 });
    expect(applyFactChanges(facts, [{ op: "add", text: "y".repeat(10) }], newId).dropped).toBe(0);
  });
  test("drops a replacement past 2,000 characters", () => {
    const facts = [fact("a", "x".repeat(1990)), fact("b", "short")];
    expect(applyFactChanges(facts, [{ op: "replace", id: "b", text: "y".repeat(11) }], newId)).toEqual({ facts, dropped: 1 });
  });
  test("makes room before adding, whatever order Claude used", () => {
    const changed = applyFactChanges(many(30), [{ op: "add", text: "Merged" }, { op: "remove", id: "3" }], newId);
    expect(changed.dropped).toBe(0);
    expect(changed.facts).toHaveLength(30);
  });
  test("leaves locked facts unchanged", () => {
    const facts = [fact("a", "Mine", true)];
    expect(applyFactChanges(facts, [{ op: "replace", id: "a", text: "Theirs" }, { op: "remove", id: "a" }], newId)).toEqual({ facts, dropped: 0 });
  });
  test("ignores unknown ids, blank text and facts already known", () => {
    const facts = [fact("a", "Known")];
    expect(applyFactChanges(facts, [{ op: "replace", id: "z", text: "x" }, { op: "remove", id: "z" }, { op: "add", text: " \n" },
      { op: "replace", id: "a", text: "" }, { op: "add", text: "Known" }], newId)).toEqual({ facts, dropped: 0 });
  });
});

describe("withUserFact", () => {
  test("adds a locked fact, and locks one that was edited", () => {
    expect(withUserFact([fact("a")], { id: "b", text: " Mine " })).toEqual([fact("a"), fact("b", "Mine", true)]);
    expect(withUserFact([fact("a"), fact("b")], { id: "a", text: "Edited" })).toEqual([fact("a", "Edited", true), fact("b")]);
  });
  test("lets Claude's oldest facts make room", () => {
    const changed = withUserFact(many(30), { id: "u", text: "Mine" });
    expect(changed).toHaveLength(30);
    expect(changed?.[0]?.id).toBe("1");
    expect(changed?.at(-1)).toEqual(fact("u", "Mine", true));
  });
  test("refuses blank text and what the user's own facts leave no room for", () => {
    expect(withUserFact([], { id: "u", text: "  " })).toBeNull();
    expect(withUserFact(many(30, true), { id: "u", text: "Mine" })).toBeNull();
    expect(withUserFact([], { id: "u", text: "x".repeat(2001) })).toBeNull();
  });
});

describe("canLock", () => {
  test("counts only locked facts, by number and by characters", () => {
    expect(canLock(many(30, true))).toBe(true);
    expect(canLock(many(31, true))).toBe(false);
    expect(canLock([...many(30, true), fact("u")])).toBe(true);
    expect(canLock([fact("a", "x".repeat(2000), true)])).toBe(true);
    expect(canLock([fact("a", "x".repeat(2001), true)])).toBe(false);
  });
});
