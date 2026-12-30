import { describe, expect, test } from "vitest";
import { GROUPS, groupOf, isSameModel, TESTED } from "./tested-models.ts";

const good = { misread: 0.02, placed: 0.85, answered: 1, seconds: 15 };

test.each([
  [{}, "recommended"], [{ misread: 0.021 }, "usable"], [{ placed: 0.84 }, "usable"], [{ answered: 0.99 }, "usable"], [{ seconds: 15.1 }, "usable"],
  [{ misread: 0.05, placed: 0, answered: 0.9, seconds: 59 }, "usable"], [{ misread: 0.051 }, "not-recommended"], [{ answered: 0.89 }, "not-recommended"],
])("%j is %s", (change, group) => {
  expect(groupOf({ ...good, ...change })).toBe(group);
});
describe("the published results", () => {
  test("have a date and a service once there are any", () => {
    if (TESTED.models.length > 0) expect([TESTED.date, TESTED.service]).toEqual([expect.stringMatching(/^\d{4}-\d\d-\d\d$/), expect.any(String)]);
  });
  test("are never better than the rules allow, and a worse group has a reason", () => {
    for (const model of TESTED.models) {
      const [given, earned] = [GROUPS.indexOf(model.group), GROUPS.indexOf(groupOf(model))];
      expect([model.name, given >= earned]).toEqual([model.name, true]);
      if (given > earned) expect([model.name, model.note]).toEqual([model.name, expect.any(String)]);
    }
  });
});
test("a result counts for the same model under another maker's name, not for its variants", () => {
  const same = (name: string) => isSameModel("google/gemma-4-31b-it", name);
  expect(["gemma-4-31b-it", "Google/Gemma-4-31B-it", "models/google/gemma-4-31b-it"].map(same)).toEqual([true, true, true]);
  expect(["google/gemma-4-31b-it:thinking", "gemma-4-31b-it-uncensored", "gemma-4-31b", "gemma4:31b"].map(same)).toEqual([false, false, false, false]);
});
