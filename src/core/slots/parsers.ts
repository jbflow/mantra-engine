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

/** Matches an existing track by name, ignoring case. Returns the canonical name. */
export const trackSlot: SlotParser = (raw, _definition, context) => {
  const wanted = raw.trim().toLowerCase();
  const track = context.tracks.find((t) => t.name.toLowerCase() === wanted);
  return track ? { track_name: track.name } : undefined;
};

/** Matches an existing scene by name, ignoring case. Returns the canonical name. */
export const sceneSlot: SlotParser = (raw, _definition, context) => {
  const wanted = raw.trim().toLowerCase();
  const scene = (context.scenes ?? []).find((s) => s.toLowerCase() === wanted);
  return scene ? scene : undefined;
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
  choice: choiceSlot,
  device: deviceSlot,
  parameter: parameterSlot,
};
