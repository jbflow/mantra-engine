import type { SlotParser } from "../slots/parsers.js";
import { SLOT_PARSERS } from "../slots/parsers.js";
import type { CompiledTemplate } from "../registry/loadRegistry.js";
import type { MatchContext, MatchedIntent, Outcome } from "../types.js";

/**
 * Runs every compiled template against the (already normalised) utterance.
 * Returns an outcome, and never a guess:
 * - one action matched: an intent
 * - several different actions matched: clarify
 * - nothing matched: unrecognised
 */
export function matchUtterance(
  text: string,
  templates: CompiledTemplate[],
  context: MatchContext,
  parsers: Record<string, SlotParser> = SLOT_PARSERS
): Outcome {
  const hits: { key: string; intent: MatchedIntent }[] = [];

  for (const compiled of templates) {
    const found = matchTemplate(text, compiled, context, parsers);
    if (found) {
      hits.push({ key: `${compiled.domain}.${compiled.action}`, intent: found });
    }
  }

  if (hits.length === 0) return { outcome: "unrecognised" };

  const distinct = [...new Set(hits.map((h) => h.key))];
  if (distinct.length > 1) return { outcome: "clarify", candidates: distinct };

  return { outcome: "intent", intent: hits[0].intent };
}

function matchTemplate(
  text: string,
  compiled: CompiledTemplate,
  context: MatchContext,
  parsers: Record<string, SlotParser>
): MatchedIntent | undefined {
  const match = compiled.pattern.exec(text);
  if (!match) return undefined;

  const { definition } = compiled;
  const values: Record<string, unknown> = {};

  for (let i = 0; i < compiled.slotNames.length; i++) {
    const name = compiled.slotNames[i];
    const slot = definition.slots?.[name];
    if (!slot) return undefined;
    const value = parsers[slot.type](match[i + 1], slot, context);
    if (value === undefined) return undefined;
    values[name] = value;
  }

  const intent: Record<string, unknown> & { action: string } = {
    action: compiled.action,
    ...(definition.fixed ?? {}),
  };

  for (const [name, value] of Object.entries(values)) {
    if (name === definition.target) {
      intent.target = value;
    } else {
      intent[name] = value;
    }
  }

  return { domain: compiled.domain, intent };
}
