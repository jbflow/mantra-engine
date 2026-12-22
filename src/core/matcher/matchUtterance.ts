import { DERIVE_RULES } from "../derive/rules.js";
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
    const raw = match[i + 1];
    let value: unknown;
    if (raw === undefined) {
      // An optional group was left out of the phrase, for example "mute" for "mute[ {track}]".
      if (slot.default !== "selected_track" || !context.selected_track) return undefined;
      value = { track_name: context.selected_track };
    } else {
      value = parsers[slot.type](raw, slot, context);
      if (value === undefined) return undefined;
    }
    values[(slot.field as string | undefined) ?? name] = value;
  }

  for (const [name, slot] of Object.entries(definition.slots ?? {})) {
    if (slot.type !== "device" || slot.on === undefined) continue;
    const trackName = (values[slot.on as string] as { track_name?: string } | undefined)?.track_name;
    const track = context.tracks.find((t) => t.name === trackName);
    if (!track?.devices?.includes(values[name] as string)) return undefined;
  }

  const intent: Record<string, unknown> & { action: string } = {
    action: compiled.action,
    ...(definition.fixed ?? {}),
  };

  for (const [field, { from, rule }] of Object.entries(definition.derive ?? {})) {
    const derived = DERIVE_RULES[rule](String(values[from]), context);
    if (derived === undefined) return undefined;
    intent[field] = derived;
  }

  const targetNames = Array.isArray(definition.target)
    ? definition.target
    : definition.target !== undefined ? [definition.target] : [];
  const composite = Array.isArray(definition.target);
  const target: Record<string, unknown> = {};

  for (const [name, value] of Object.entries(values)) {
    if (!targetNames.includes(name)) {
      intent[name] = value;
    } else if (!composite) {
      intent.target = value;
    } else if (typeof value === "object" && value !== null) {
      Object.assign(target, value);
    } else {
      target[name] = value;
    }
  }

  if (composite) intent.target = target;

  // A phrase with no track of its own ("mute it") takes the selected track.
  if (definition.implicit_target && intent.target === undefined) {
    if (!context.selected_track) return undefined;
    intent.target = { track_name: context.selected_track };
  }

  if (definition.toggle) {
    const { from, pairs } = definition.toggle;
    const property = String(values[from]);
    const pair = pairs[property];
    const trackName = (intent.target as { track_name?: string } | undefined)?.track_name;
    // A numeric name is a 1-based track index, as the Remote Script reads it.
    const track = /^\d+$/.test(trackName ?? "")
      ? context.tracks[Number(trackName) - 1]
      : context.tracks.find((t) => t.name === trackName);
    const state = track?.[property as "mute" | "solo" | "arm"];
    // Without a known state the action cannot be chosen, so the phrase falls back.
    if (!pair || typeof state !== "boolean") return undefined;
    intent.action = state ? pair.off : pair.on;
    delete intent[from];
  }

  return { domain: compiled.domain, intent };
}
