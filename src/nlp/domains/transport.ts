import { type Intent } from "musical-intent-protocol";
import { type Clause } from "../parser/support/clauses.js";

export const parseTransport = (clause: Clause): Intent | null => {
  if (/^play$/.test(clause.normalized)) {
    return { domain: "transport", intent: { action: "play" } };
  }
  if (/^stop$/.test(clause.normalized)) {
    return { domain: "transport", intent: { action: "stop" } };
  }
  if (/^toggle record$/.test(clause.normalized)) {
    return { domain: "transport", intent: { action: "toggle_record" } };
  }
  if (/^record$/.test(clause.normalized)) {
    return { domain: "transport", intent: { action: "record" } };
  }
  if (/^metronome\s+on$/.test(clause.normalized)) {
    return { domain: "transport", intent: { action: "metronome_on" } };
  }
  if (/^metronome\s+off$/.test(clause.normalized)) {
    return { domain: "transport", intent: { action: "metronome_off" } };
  }
  if (/^loop\s+on$/.test(clause.normalized)) {
    return { domain: "transport", intent: { action: "loop_on" } };
  }
  if (/^loop\s+off$/.test(clause.normalized)) {
    return { domain: "transport", intent: { action: "loop_off" } };
  }
  const setLoop = clause.normalized.match(/^loop\s+from\s+(\d+)\s+bars?\s+(?:for|length)\s+(\d+)\s+bars?$/);
  if (setLoop) {
    return {
      domain: "transport",
      intent: { action: "set_loop", startBars: Number(setLoop[1]), lengthBars: Number(setLoop[2]) }
    };
  }
  const tempoMatch = clause.normalized.match(/^(?:set\s+)?(?:tempo|bpm)\s*(?:to|=)?\s*(\d{2,3})$/);
  if (tempoMatch) {
    return { domain: "transport", intent: { action: "set_tempo", bpm: Number(tempoMatch[1]) } };
  }
  const timeSigMatch = clause.normalized.match(/^(?:set\s+)?time\s*signature\s*(?:to\s*)?(\d+)\s*\/\s*(\d+)$/);
  if (timeSigMatch) {
    return {
      domain: "transport",
      intent: {
        action: "set_time_signature",
        numerator: Number(timeSigMatch[1]),
        denominator: Number(timeSigMatch[2])
      }
    };
  }
  const locateBars = clause.normalized.match(/^locate\s+(\d+)\s+bars?(?:\s+(\d+)\s+beats?)?$/);
  if (locateBars) {
    return {
      domain: "transport",
      intent: {
        action: "locate",
        bars: Number(locateBars[1]),
        beats: locateBars[2] ? Number(locateBars[2]) : undefined
      }
    };
  }
  const locateTimecode = clause.normalized.match(/^locate\s+(\d{1,2}:\d{2}:\d{2}(?:\.\d+)?)$/);
  if (locateTimecode) {
    return { domain: "transport", intent: { action: "locate", timecode: locateTimecode[1] } };
  }
  return null;
};
