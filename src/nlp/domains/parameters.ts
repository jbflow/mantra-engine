import { type Intent, type ParametersTarget, type TargetRef } from "musical-intent-protocol";
import { type Clause } from "../parser/support/clauses.js";
import { type ParseContext } from "../parser/parseTypes.js";
import { findContextDevice, parseTrackReference, targetForSelectedTrack } from "../parser/support/targets.js";

export const parseParameters = (
  clause: Clause,
  context: ParseContext,
  previousTarget?: TargetRef
): Intent | null => {
  const match = clause.raw.trim().match(
    /^(increase|decrease|raise|lower|reduce|set|turn up|turn down)\s+(?:the\s+)?(.+?)\s+(by|to)\s+(-?\d+(?:\.\d+)?)\s*(db|d\s?b|decibels?|hz|hertz|ms|msecs?|milliseconds?|%|percent(?:age)?)?$/i
  );
  if (!match) return null;
  const verb = match[1].toLowerCase();
  const action = verb === "set" ? "set"
    : /^(increase|raise|turn up)$/.test(verb) ? "increase" : "decrease";
  if ((action === "set") !== (match[3].toLowerCase() === "to")) return null;
  if (action !== "set" && Number(match[4]) <= 0) return null;

  const parts = match[2].split(/\s+(?:on|in|with|of)\s+/i).map((part) => part.trim());
  if (parts.length > 3) return null;
  const parameter = parts[0].replace(/^the\s+/i, "").replace(/\s+parameter$/i, "").trim();
  if (!parameter) return null;
  if (/^(?:tempo|bpm|time signature|loop|record|playback|key|scale|groove)$/i.test(parameter)) return null;

  let track: TargetRef | undefined;
  let device: string | undefined;
  if (parts.length === 3) {
    track = parseTrackReference(parts[2], context, previousTarget);
    device = parts[1].replace(/^the\s+/i, "").replace(/\s+device$/i, "").trim();
  } else if (parts.length === 2) {
    track = parseTrackReference(parts[1], context, previousTarget);
    if (!track) {
      track = targetForSelectedTrack(context, previousTarget);
      const location = parts[1].replace(/^the\s+/i, "").replace(/\s+device$/i, "").trim();
      device = findContextDevice(location, track, context) ?? (
        /^(?:selected|current)\s+device$/i.test(location) ? context.selectedDevice ?? undefined : location
      );
    }
  } else {
    track = targetForSelectedTrack(context, previousTarget);
  }
  if (!track) return null;

  const mixerParameter = /^(?:volume|pan|panning|send(?:\s+\d+)?)$/i.test(parameter);
  if (!device && !mixerParameter) {
    device = findContextDevice(undefined, track, context);
  }
  if (!device && !mixerParameter) return null;
  if (device) device = findContextDevice(device, track, context) ?? device;

  const target: ParametersTarget = {
    ...track,
    parameter_name: parameter,
    ...(device ? { device_name: device } : {})
  };
  const rawUnit = match[5]?.toLowerCase().replace(/\s+/g, "");
  const unit = rawUnit
    ? /^(?:db|decibels?)$/.test(rawUnit) ? "db"
      : /^(?:hz|hertz)$/.test(rawUnit) ? "hz"
        : /^(?:ms|msecs?|milliseconds?)$/.test(rawUnit) ? "ms"
          : "%"
    : undefined;
  return {
    domain: "parameters",
    intent: { action, target, amount: Number(match[4]), ...(unit ? { unit } : {}) }
  };
};
