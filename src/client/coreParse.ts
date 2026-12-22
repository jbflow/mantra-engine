import type { Intent } from "musical-intent-protocol";
import { createCore, type MatchContext } from "../core/index.js";
import { bundledCoreData } from "../core/data/bundle.js";
import type { MusicalContextSnapshot } from "../context/lastMusicalObject.js";
import type { ParseResult } from "../nlp/parser/parseTypes.js";

const core = createCore(bundledCoreData);

/** Builds the core's view of the Live session from the engine snapshot. */
export const toMatchContext = (snapshot: MusicalContextSnapshot, selectedTrack?: string): MatchContext => ({
  tracks: (snapshot.tracks ?? []).map((track) => ({
    name: track.name,
    devices: [...(track.devices ?? [])],
    clips: (track.clips ?? []).filter((clip): clip is string => !!clip),
    mute: track.mute,
    solo: track.solo,
    arm: track.arm,
  })),
  scenes: (snapshot.scenes ?? []).map((scene) => scene.name),
  cue_points: snapshot.entities.filter((entity) => entity.type === "cue_point").map((entity) => entity.name),
  parameters: snapshot.entities.filter((entity) => entity.type === "parameter").map((entity) => entity.name),
  selected_track: selectedTrack,
});

/**
 * Tries the template core first. Returns a result only for a single confident intent; anything else
 * (no match, ambiguity) is left to the legacy parser so its clarifications still apply.
 */
export const parseWithCore = (
  text: string,
  snapshot: MusicalContextSnapshot,
  selectedTrack?: string
): ParseResult | undefined => {
  const outcome = core.match(text, toMatchContext(snapshot, selectedTrack));
  if (outcome.outcome !== "intent") return undefined;
  return { intents: [outcome.intent as Intent] };
};
