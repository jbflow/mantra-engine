import { type Intent } from "musical-intent-protocol";
import { type Clause } from "../parser/support/clauses.js";

export const parseTransport = (clause: Clause): Intent | null => {
  if (/^play$/.test(clause.normalized)) {
    return { domain: "transport", intent: { action: "play" } };
  }
  if (/^stop$/.test(clause.normalized)) {
    return { domain: "transport", intent: { action: "stop" } };
  }
  if (/^undo$/.test(clause.normalized)) {
    return { domain: "transport", intent: { action: "undo" } };
  }
  if (/^redo$/.test(clause.normalized)) {
    return { domain: "transport", intent: { action: "redo" } };
  }
  const createLocator = clause.raw.match(
    /^(?:add|create|set)\s+(?:a\s+)?locator\s+(.+?)\s+at\s+bar\s+(\d+)(?:\s+beat\s+(\d+))?$/i,
  );
  if (createLocator) {
    return {
      domain: "transport",
      intent: {
        action: "create_locator",
        name: createLocator[1].trim(),
        bars: Number(createLocator[2]),
        ...(createLocator[3] ? { beats: Number(createLocator[3]) } : {}),
      },
    };
  }
  const locateCue = clause.raw.match(
    /^(?:go\s+to|locate|jump\s+to)\s+(?:cue|locator)\s+(.+)$/i,
  );
  if (locateCue) {
    return {
      domain: "transport",
      intent: { action: "locate_cue", target: { cue_name: locateCue[1].trim() } },
    };
  }
  const renameLocator = clause.raw.match(/^rename\s+(?:cue|locator)\s+(.+?)\s+to\s+(.+)$/i);
  if (renameLocator) {
    return {
      domain: "transport",
      intent: {
        action: "rename_locator",
        target: { cue_name: renameLocator[1].trim() },
        name: renameLocator[2].trim().replace(/^["']|["']$/g, ""),
      },
    };
  }
  const deleteLocator = clause.raw.match(/^(?:delete|remove)\s+(?:cue|locator)\s+(.+)$/i);
  if (deleteLocator) {
    return {
      domain: "transport",
      intent: { action: "delete_locator", target: { cue_name: deleteLocator[1].trim() } },
    };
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
