import { type Intent, type TargetRef } from "musical-intent-protocol";
import { type Clause } from "../parser/support/clauses.js";
import { type ParseContext } from "../parser/parseTypes.js";
import { timbreAdjectives } from "../parser/support/vocabulary.js";
import { parseNumber, parseTrackReference } from "../parser/support/targets.js";

export const parseTimbre = (
  clause: Clause,
  context: ParseContext,
  previousTarget?: TargetRef
): Intent | null => {
  const match = clause.raw.match(/^make\s+(.+?)\s+((?:(?:more|less)\s+)?[a-z]+(?:\s+(?:and\s+)?[a-z]+)*)(?:\s+by\s+(\d+(?:\.\d+)?))?$/i);
  if (!match) return null;
  const target = parseTrackReference(match[1], context, previousTarget);
  if (!target) return null;
  const words = match[2].toLowerCase().split(/\s+/);
  if (words.some((word) => !["and", "more", "less"].includes(word) && !timbreAdjectives[word])) return null;
  if (words.includes("more") && words.includes("less")) return null;
  const allAttributes = [...new Set(words.map((word) => timbreAdjectives[word]).filter(Boolean))];
  if (!allAttributes.length) return null;
  const direction = words.includes("less") ? -1 : 1;
  const inferredAmount = parseNumber(match[3]) ?? (words.includes("more") ? 0.35 : 0.2);

  if (allAttributes.length === 1) {
    return {
      domain: "timbre",
      intent: {
        action: "adjust",
        target,
        attribute: allAttributes[0],
        amount: inferredAmount * direction
      }
    };
  }

  return {
    domain: "timbre",
    intent: {
      action: "adjust_many",
      target,
      changes: allAttributes.map((attribute) => ({ attribute, amount: inferredAmount * direction }))
    }
  };
};
