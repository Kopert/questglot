import { LIMITS } from "../shared/limits.ts";
import type { Capture, Fact, Profile } from "../shared/types.ts";

export interface RecentLine {
  source: string;
  translation: string;
}
export interface ContextPayload {
  targetLanguage: string;
  sourceLanguage: string | null;
  facts: Fact[];
  recent: RecentLine[];
  condenseFacts: boolean;
}

/** The text of a capture that is part of the story, or null for menus, titles and anything without text. */
export function storyLine({ state, result }: Capture): RecentLine | null {
  if (state !== "done" || !result || result.blocks.length === 0) return null;
  if (result.kind === "menu" || result.kind === "title") return null;
  return {
    source: result.blocks.map((block) => block.source).join("\n"),
    translation: result.blocks.map(({ speaker, translation }) => (speaker && !translation.startsWith(speaker) ? `${speaker}: ${translation}` : translation)).join("\n"),
  };
}

/** Everything Claude is told besides the picture. `history` and `recent` are oldest first. */
export function buildContext(profile: Profile, history: readonly Capture[]): ContextPayload {
  const recent: RecentLine[] = [];
  let characters = 0;
  for (const capture of history.toReversed()) {
    const line = storyLine(capture);
    if (!line) continue;
    characters += line.source.length + line.translation.length;
    if (characters > LIMITS.recentCharacters) break;
    recent.unshift(line);
    if (recent.length === LIMITS.recentCaptures) break;
  }
  const { targetLanguage, sourceLanguage, facts, condenseFacts } = profile;
  return { targetLanguage, sourceLanguage, facts: [...facts], recent, condenseFacts };
}
