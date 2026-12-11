import { type Intent, type TargetRef } from "musical-intent-protocol";
import { type Clause } from "../parser/support/clauses.js";
import { type ParseContext } from "../parser/parseTypes.js";
import { type ScaleType, scaleValues } from "../parser/support/vocabulary.js";
import { normalizePitchClass, parseTrackReference } from "../parser/support/targets.js";

export const parseHarmony = (clause: Clause, context: ParseContext, previousTarget?: TargetRef): Intent | null => {
  const setKey = clause.normalized.match(/^set\s+key\s+([a-g](?:#|b)?)(?:\s+([a-z_]+))?$/);
  if (setKey) {
    const scale = (setKey[2] as ScaleType | undefined) ?? "major";
    if (!scaleValues.includes(scale)) return null;
    const tonic = normalizePitchClass(setKey[1]);
    if (!tonic) return null;
    return {
      domain: "harmony",
      intent: { action: "set_key", tonic, scale }
    };
  }
  const suffix = clause.raw.match(/\s+(?:on|in)\s+(.+)$/i);
  const target = suffix ? parseTrackReference(suffix[1], context, previousTarget) : undefined;
  if (suffix && !target) return null;
  const raw = suffix ? clause.raw.slice(0, suffix.index) : clause.raw;
  const normalized = raw.toLowerCase();
  const setChord = raw.match(/^set\s+chord\s+"?([\w#b\/\s]+)"?$/i);
  if (setChord) {
    return {
      domain: "harmony",
      intent: { action: "set_chord", chord: setChord[1].trim(), target }
    };
  }
  const progression = raw.match(/^(?:set\s+)?chord\s+progression\s+"?([\w\s,]+)"?$/i);
  if (progression) {
    const progressionList = progression[1]
      .split(/[,\s]+/)
      .map((value) => value.trim())
      .filter(Boolean);
    return {
      domain: "harmony",
      intent: {
        action: "set_chord_progression",
        progression: progressionList,
        notation: "symbols",
        target
      }
    };
  }
  const pitchRange = normalized.match(/^(?:set\s+)?pitch\s+range\s+([a-g][#b]?[0-9])\s+to\s+([a-g][#b]?[0-9])$/);
  if (pitchRange) {
    return {
      domain: "harmony",
      intent: {
        action: "set_pitch_range",
        low: pitchRange[1][0].toUpperCase() + pitchRange[1].slice(1),
        high: pitchRange[2][0].toUpperCase() + pitchRange[2].slice(1),
        target
      }
    };
  }
  return null;
};
