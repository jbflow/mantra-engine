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

export const SLOT_PARSERS: Record<string, SlotParser> = {
  number: numberSlot,
  text: textSlot,
  track: trackSlot,
  scene: sceneSlot,
};
