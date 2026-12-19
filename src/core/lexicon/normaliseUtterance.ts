import type { Lexicon } from "../types.js";

/**
 * Normalises an utterance for matching: lower case, single spaces, and
 * synonyms replaced by their canonical phrase. The longest synonym wins, so
 * "kick drum" is replaced before "kick".
 */
export function normaliseUtterance(text: string, lexicon: Lexicon = {}): string {
  let result = text.toLowerCase().replace(/\s+/g, " ").trim();

  const pairs: [string, string][] = [];
  for (const [canonical, synonyms] of Object.entries(lexicon)) {
    for (const synonym of synonyms) {
      pairs.push([synonym.toLowerCase(), canonical.toLowerCase()]);
    }
  }
  pairs.sort((a, b) => b[0].length - a[0].length);

  for (const [synonym, canonical] of pairs) {
    const pattern = new RegExp(`(^|\\s)${synonym.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=\\s|$)`, "g");
    result = result.replace(pattern, (_m, lead: string) => `${lead}${canonical}`);
  }

  return result;
}
