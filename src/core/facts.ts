import { LIMITS } from "../shared/limits.ts";
import type { Fact, FactChange } from "../shared/types.ts";

function fits(facts: readonly Fact[]): boolean {
  return facts.length <= LIMITS.facts && facts.reduce((sum, fact) => sum + fact.text.length, 0) <= LIMITS.factCharacters;
}

const tidy = (text: string): string => text.replace(/\s+/g, " ").trim();

/** Applies Claude's changes. Removals go first, so merging facts works in whatever order Claude lists them. */
export function applyFactChanges(
  facts: readonly Fact[], changes: readonly FactChange[], newId: () => string,
): { facts: Fact[]; dropped: number } {
  const unlocked = (id: string): boolean => facts.some((fact) => fact.id === id && !fact.locked);
  const removed = new Set(changes.flatMap((change) => (change.op === "remove" && unlocked(change.id) ? [change.id] : [])));
  let current = facts.filter((fact) => !removed.has(fact.id));
  let dropped = 0;
  const attempt = (next: Fact[]): void => {
    if (fits(next)) current = next;
    else dropped += 1;
  };
  for (const change of changes) {
    if (change.op === "remove") continue;
    const text = tidy(change.text);
    if (text === "" || current.some((fact) => fact.text === text)) continue;
    if (change.op === "add") attempt([...current, { id: newId(), text, locked: false }]);
    else if (unlocked(change.id) && !removed.has(change.id)) {
      attempt(current.map((fact) => (fact.id === change.id ? { ...fact, text } : fact)));
    }
  }
  return { facts: current, dropped };
}

/** Locked facts are always sent, so on their own they have to stay within the limits. */
export function canLock(facts: readonly Fact[]): boolean {
  return fits(facts.filter((fact) => fact.locked));
}
