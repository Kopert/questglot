import { expect, test } from "vitest";
import { usageFromEvent, usageFromText } from "./usage.ts";

const event = (unifiedWindows: unknown): unknown => ({ type: "rate_limit_event", rate_limit_info: { status: "allowed", unifiedWindows } });

test("an event gives both windows, with times in milliseconds", () => {
  expect(usageFromEvent(event({ five_hour: { utilization: 0.21, resetsAt: 1000 }, seven_day: { utilization: 0.43, resetsAt: 2000 } }), 5)).toEqual({
    fiveHour: { usedFraction: 0.21, resetsAt: 1_000_000 }, week: { usedFraction: 0.43, resetsAt: 2_000_000 }, receivedAt: 5 });
});
test("a missing or changed window is unknown", () => {
  expect(usageFromEvent(event({ five_hour: { utilization: "21%" }, seven_day: { utilization: 0.43, resetsAt: 2000 } }), 5)).toEqual({
    fiveHour: null, week: { usedFraction: 0.43, resetsAt: 2_000_000 }, receivedAt: 5 });
});
test.each([null, 3, {}, { type: "result" }, { type: "rate_limit_event", rate_limit_info: "?" }, event({}), event(null)])("%j has no usage", (value) => {
  expect(usageFromEvent(value, 5)).toBeNull();
});

const now = new Date(2026, 2, 4, 10, 20).getTime();
const text = (session: string, week: string): string => `Hello\n\nCurrent session: ${session}\nCurrent week (all models): ${week}\nCurrent week (Opus): 5% used\n`;

test("the text of /usage gives both windows", () => {
  expect(usageFromText(text("21% used · 1h 10m of 5h · resets Mar 4, 2:10pm (Europe/Paris)", "43% used · day 3 of 7 · resets Mar 8, 9am (Europe/Paris)"), now)).toEqual({
    fiveHour: { usedFraction: 0.21, resetsAt: new Date(2026, 2, 4, 14, 10).getTime() },
    week: { usedFraction: 0.43, resetsAt: new Date(2026, 2, 8, 9).getTime() }, receivedAt: now });
});
test("a reset in January is next year, and 12am is midnight", () => {
  expect(usageFromText(text("1% used · resets Jan 1, 12am (X)", "2% used · resets Jan 3, 12:05pm (X)"), now)).toMatchObject({
    fiveHour: { resetsAt: new Date(2027, 0, 1, 0).getTime() }, week: { resetsAt: new Date(2027, 0, 3, 12, 5).getTime() } });
});
test("changed wording is unknown, never a guess", () => {
  expect(usageFromText("All good!", now)).toBeNull();
  expect(usageFromText(text("21% used · resets soon", "43% used · resets Mar 8, 9am"), now)).toMatchObject({ fiveHour: null, week: { usedFraction: 0.43 } });
});
