import { type Intent, type TargetRef } from "musical-intent-protocol";
import { type Clause } from "../parser/support/clauses.js";
import { type ParseContext } from "../parser/parseTypes.js";
import { subdivisions } from "../parser/support/vocabulary.js";
import { parseTrackReference, targetForSelectedTrack } from "../parser/support/targets.js";

export const parseRhythm = (clause: Clause, context: ParseContext, previousTarget?: TargetRef): Intent | null => {
  const suffix = clause.raw.match(/\s+(?:on|in)\s+(.+)$/i);
  const target = suffix
    ? parseTrackReference(suffix[1], context, previousTarget)
    : targetForSelectedTrack(context, previousTarget);
  if (suffix && !target) return null;
  const raw = suffix ? clause.raw.slice(0, suffix.index) : clause.raw;
  const normalized = raw.toLowerCase();
  const groove = normalized.match(/^(?:set\s+)?groove\s+(straight|swing|shuffle|triplet|dotted)$/);
  if (groove) {
    return { domain: "rhythm", intent: { action: "set_groove", groove: groove[1] as any, target } };
  }
  const swing = normalized.match(/^(?:set\s+)?swing\s*(?:to|=)?\s*(0(?:\.\d+)?|1(?:\.0+)?)$/);
  if (swing) {
    return { domain: "rhythm", intent: { action: "set_swing", amount: Number(swing[1]), target } };
  }
  const subdivision = normalized.match(/^(?:set\s+)?subdivision\s*(1\/\d+t?)$/);
  if (subdivision) {
    const value = subdivision[1].toUpperCase();
    const normalized = value === "1/8T" || value === "1/16T" ? value : value;
    if (subdivisions.includes(normalized as any)) {
      return { domain: "rhythm", intent: { action: "set_subdivision", subdivision: normalized as any, target } };
    }
  }
  const pattern = raw.match(/^(?:set\s+)?rhythm\s+pattern\s+"?([\w\s_-]+)"?$/i);
  if (pattern) {
    return { domain: "rhythm", intent: { action: "set_rhythm_pattern", pattern: pattern[1].trim(), target } };
  }
  const density = normalized.match(/^(?:set\s+)?density\s*(0(?:\.\d+)?|1(?:\.0+)?)$/);
  if (density) {
    return { domain: "rhythm", intent: { action: "set_density", density: Number(density[1]), target } };
  }
  const humanize = normalized.match(/^humanize\s+timing\s*(0(?:\.\d+)?|1(?:\.0+)?)$/);
  if (humanize) {
    return { domain: "rhythm", intent: { action: "humanize_timing", amount: Number(humanize[1]), target } };
  }
  return null;
};
