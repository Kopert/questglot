import { z } from "zod";
import type { Usage, UsageWindow } from "../shared/types.ts";

const unifiedWindow = z.object({ utilization: z.number(), resetsAt: z.number() })
  .transform(({ utilization, resetsAt }): UsageWindow => ({ usedFraction: utilization, resetsAt: resetsAt * 1000 }))
  .nullable().catch(null);
const usageEvent = z.object({
  type: z.literal("rate_limit_event"),
  rate_limit_info: z.object({ unifiedWindows: z.object({ five_hour: unifiedWindow, seven_day: unifiedWindow }) }),
});

const known = (usage: Usage): Usage | null => (usage.fiveHour || usage.week ? usage : null);

/** Usage from one of Claude Code's messages. Anything unfamiliar is unknown, never a guess. */
export function usageFromEvent(event: unknown, receivedAt: number): Usage | null {
  const parsed = usageEvent.safeParse(event);
  if (!parsed.success) return null;
  const { five_hour: fiveHour, seven_day: week } = parsed.data.rate_limit_info.unifiedWindows;
  return known({ fiveHour, week, receivedAt });
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAY = 24 * 60 * 60 * 1000;

function windowFromLine(text: string, label: string, now: number): UsageWindow | null {
  const line = text.split("\n").find((l) => l.startsWith(`${label}:`));
  const match = /: (\d+(?:\.\d+)?)% used\b.*\bresets (\w{3}) (\d{1,2}), (\d{1,2})(?::(\d{2}))?(am|pm)/.exec(line ?? "");
  if (!match) return null;
  const [, percent, monthName = "", day, hour, minute = "0", half] = match;
  const month = MONTHS.indexOf(monthName);
  if (month < 0) return null;
  const at = (year: number): number =>
    new Date(year, month, Number(day), (Number(hour) % 12) + (half === "pm" ? 12 : 0), Number(minute)).getTime();
  const year = new Date(now).getFullYear();
  // The text has no year, and a reset is never long past.
  const resetsAt = at(year) < now - DAY ? at(year + 1) : at(year);
  return { usedFraction: Number(percent) / 100, resetsAt };
}

/** Usage from the text that Claude Code answers to /usage. */
export function usageFromText(text: string, now: number): Usage | null {
  return known({
    fiveHour: windowFromLine(text, "Current session", now),
    week: windowFromLine(text, "Current week (all models)", now),
    receivedAt: now,
  });
}
