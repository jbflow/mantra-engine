import { clipTracks } from "../slots/parsers.js";
import type { MatchContext } from "../types.js";

/**
 * Named rules that derive an intent field from a slot's text. Templates refer
 * to a rule by name, so the data files stay plain JSON. A rule that returns
 * undefined makes the template fail to match.
 */
export type DeriveRule = (value: string, context: MatchContext) => unknown;

/** Role words that load as instruments when no instrument/effect keyword is spoken. Copied from the legacy parser's roleValues. */
const INSTRUMENT_ROLES = new Set([
  "drums", "percussion", "kick", "snare", "clap", "hihat", "toms", "cymbals",
  "bass", "subbass", "lead", "pad", "arp", "pluck", "keys", "piano", "organ",
  "synth", "guitar", "acoustic_guitar", "electric_guitar", "strings", "brass",
  "woodwinds", "orchestra", "vocal", "lead_vocal", "backing_vocal", "choir",
  "fx", "riser", "impact", "sweep", "texture", "atmosphere", "ambience", "noise",
  "master", "group", "bus", "reference",
]);

export const DERIVE_RULES: Record<string, DeriveRule> = {
  role_kind: (value) =>
    INSTRUMENT_ROLES.has(value.trim().toLowerCase().replace(/\s+/g, "_")) ? "instrument" : "effect",
  /** The track holding the named clip, when exactly one track has it. */
  clip_track: (value, context) => {
    const tracks = clipTracks(context, value);
    return tracks.length === 1 ? { track_name: tracks[0].name } : undefined;
  },
};
