import type { MatchContext, SlotDefinition } from "../types.js";

/**
 * A slot parser reads one blank from a template, for example the "120" in
 * "set tempo to 120". It returns undefined when the text does not fit, which
 * makes the whole template fail to match.
 */
export type SlotParser = (
  raw: string,
  definition: SlotDefinition,
  context: MatchContext
) => unknown | undefined;

const NUMBER = /^(minus\s+)?(\d+(?:\.\d+)?)$/;

export const numberSlot: SlotParser = (raw, definition) => {
  const match = NUMBER.exec(raw.trim());
  if (!match) return undefined;
  const value = Number(match[2]) * (match[1] ? -1 : 1);
  const min = definition.min as number | undefined;
  const max = definition.max as number | undefined;
  if (min !== undefined && value < min) return undefined;
  if (max !== undefined && value > max) return undefined;
  return value;
};

export const textSlot: SlotParser = (raw) => {
  const value = raw.trim();
  return value.length > 0 ? value : undefined;
};

const normalizeName = (value: string): string =>
  value.toLowerCase().replace(/[_-]/g, " ").replace(/[^a-z0-9\s]/g, "").trim().replace(/\s+/g, " ");

const editDistance = (left: string, right: string): number => {
  let previous = Array.from({ length: right.length + 1 }, (_value, index) => index);
  for (let i = 1; i <= left.length; i++) {
    const current = [i];
    for (let j = 1; j <= right.length; j++) {
      current[j] = Math.min(
        current[j - 1] + 1,
        previous[j] + 1,
        previous[j - 1] + (left[i - 1] === right[j - 1] ? 0 : 1)
      );
    }
    previous = current;
  }
  return previous[right.length];
};

/**
 * Resolves a spoken name to a track in the session, using the same rules as
 * the legacy parser: exact, then partial, then a close edit-distance match.
 * An ambiguous result is reported so the caller can ask rather than guess.
 */
const matchTrackName = (
  name: string,
  tracks: readonly { name: string }[]
): { name?: string; ambiguous: boolean } => {
  const query = normalizeName(name);
  if (!query) return { ambiguous: false };
  const exact = tracks.filter((track) => normalizeName(track.name) === query);
  if (exact.length === 1) return { name: exact[0].name, ambiguous: false };
  if (exact.length > 1) return { ambiguous: true };
  const partial = tracks.filter((track) => normalizeName(track.name).includes(query));
  if (partial.length === 1) return { name: partial[0].name, ambiguous: false };
  if (partial.length > 1) return { ambiguous: true };
  if (query.length < 4) return { ambiguous: false };

  const ranked = tracks
    .map((track) => {
      const candidate = normalizeName(track.name);
      return {
        name: track.name,
        distance: editDistance(query, candidate) / Math.max(query.length, candidate.length, 1)
      };
    })
    .sort((left, right) => left.distance - right.distance);
  if (ranked[0] && ranked[0].distance <= 0.25) {
    if ((ranked[1]?.distance ?? 1) - ranked[0].distance >= 0.08) {
      return { name: ranked[0].name, ambiguous: false };
    }
    return { ambiguous: true };
  }
  return { ambiguous: false };
};

/**
 * Accepts any track reference: an existing name (canonical casing is kept
 * when the track exists), a 1-based position such as "track 1" or "1", or
 * anything else as a name. The Remote Script decides whether the track
 * exists and reports unknown names as errors rather than acting on the
 * selected track. Text with " on " or " from " is another object's phrase
 * ("clip X on Bass", "Operator from Keys"), so it is not a track.
 */
export const trackSlot: SlotParser = (raw, _definition, context) => {
  const cleaned = raw.trim().replace(/^the\s+/i, "");
  if (cleaned.length === 0) return undefined;
  if (/\s(on|from)\s/i.test(cleaned)) return undefined;
  if (/^(scene|clip|device|parameter|cue|marker)\s/i.test(cleaned)) return undefined;
  if (/^(it|this|that|track|this track|selected track)$/i.test(cleaned)) return undefined;
  const position = /^(?:track\s+)?(\d+)$/i.exec(cleaned);
  if (position) return { track_name: position[1] };
  const name = cleaned.replace(/^track\s+/i, "");
  const match = matchTrackName(name, context.tracks);
  if (match.ambiguous) return undefined;
  return { track_name: match.name ?? name };
};

/** Matches an existing scene by name, ignoring case. Returns the canonical name. */
export const sceneSlot: SlotParser = (raw, _definition, context) => {
  const wanted = raw.trim().toLowerCase();
  const scene = (context.scenes ?? []).find((s) => s.toLowerCase() === wanted);
  return scene ? scene : undefined;
};

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The tracks holding a clip with this name, ignoring case. */
export const clipTracks = (context: MatchContext, name: string) =>
  context.tracks.filter((track) => (track.clips ?? []).some((clip) => sameName(clip, name)));

/**
 * Matches an existing cue point by name, ignoring case. Returns the canonical name.
 * With `exclusive`, a name that is also a scene or clip is rejected, so a phrase
 * with no cue keyword never picks a cue over them.
 */
export const cueSlot: SlotParser = (raw, definition, context) => {
  const cue = (context.cue_points ?? []).find((c) => sameName(c, raw));
  if (!cue) return undefined;
  if (definition.exclusive && (sceneSlot(raw, definition, context) !== undefined || clipTracks(context, raw).length > 0)) {
    return undefined;
  }
  return cue;
};

/**
 * Matches a clip by name on exactly one track, ignoring case. Returns the canonical name.
 * With `unless_scene`, a name that is also a scene is rejected, so scenes win over clips.
 */
export const clipSlot: SlotParser = (raw, definition, context) => {
  const tracks = clipTracks(context, raw);
  if (tracks.length !== 1) return undefined;
  if (definition.unless_scene && sceneSlot(raw, definition, context) !== undefined) return undefined;
  return (tracks[0].clips ?? []).find((clip) => sameName(clip, raw));
};

/** Matches one of a fixed list of options, ignoring case. Returns the canonical option. */
export const choiceSlot: SlotParser = (raw, definition) => {
  const wanted = raw.trim().toLowerCase();
  const options = (definition.options as string[] | undefined) ?? [];
  return options.find((option) => option.toLowerCase() === wanted);
};

/**
 * Matches a device by name on any track in the session, ignoring case.
 * Returns the canonical name. A slot with `on` naming a track slot is also
 * checked against that track by the matcher.
 */
export const deviceSlot: SlotParser = (raw, _definition, context) => {
  const wanted = raw.trim().toLowerCase();
  for (const track of context.tracks) {
    const device = (track.devices ?? []).find((d) => d.toLowerCase() === wanted);
    if (device) return device;
  }
  return undefined;
};

/** Matches a parameter by name on the session's devices, ignoring case. Returns the canonical name. */
export const parameterSlot: SlotParser = (raw, _definition, context) => {
  const wanted = raw.trim().toLowerCase();
  const parameter = (context.parameters ?? []).find((p) => p.toLowerCase() === wanted);
  return parameter;
};

const TIMECODE = /^\d{1,2}:\d{2}:\d{2}(?:\.\d+)?$/;

/** Matches an hours:minutes:seconds position such as 0:01:02. Kept separate from text so "5 bars" is not a timecode. */
export const timecodeSlot: SlotParser = (raw) => {
  const value = raw.trim();
  return TIMECODE.test(value) ? value : undefined;
};

const UNIT_ALIASES: Record<string, string> = {
  db: "db", decibel: "db", decibels: "db",
  hz: "hz", hertz: "hz",
  ms: "ms", msec: "ms", msecs: "ms", millisecond: "ms", milliseconds: "ms",
  "%": "%", percent: "%", percentage: "%",
};

/** Maps a spoken unit such as "decibels" or "percent" to the MIP unit name (db, hz, ms or %). */
export const unitSlot: SlotParser = (raw) => {
  return UNIT_ALIASES[raw.trim().toLowerCase()];
};

export const SLOT_PARSERS: Record<string, SlotParser> = {
  number: numberSlot,
  text: textSlot,
  timecode: timecodeSlot,
  unit: unitSlot,
  track: trackSlot,
  scene: sceneSlot,
  cue: cueSlot,
  clip: clipSlot,
  choice: choiceSlot,
  device: deviceSlot,
  parameter: parameterSlot,
};
