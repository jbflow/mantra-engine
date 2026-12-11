import { type Intent, type TargetRef } from "musical-intent-protocol";
import { type Clause } from "../parser/support/clauses.js";
import { type ParseContext } from "../parser/parseTypes.js";
import { parseNumber, parseTrackReference } from "../parser/support/targets.js";

export const parseMusic = (clause: Clause, context: ParseContext, previousTarget?: TargetRef): Intent | null => {
  const pitch = (value: string) => value[0].toUpperCase() + value.slice(1);
  const addNote = clause.raw.match(
    /^add\s+notes?\s+([a-g](?:#|b)?\d)\s+at\s+(?:beat\s+)?(-?\d+(?:\.\d+)?)\s+for\s+(\d+(?:\.\d+)?)\s+beats?\s+(?:to|on|in|into)\s+(.+)$/i
  );
  const addTarget = addNote ? parseTrackReference(addNote[4], context, previousTarget) : undefined;
  if (addNote && addTarget) {
    return {
      domain: "music",
      intent: {
        action: "add_notes",
        target: addTarget,
        notes: [
          {
            pitch: pitch(addNote[1]),
            start_beats: Number(addNote[2]),
            duration_beats: Number(addNote[3])
          }
        ]
      }
    };
  }

  const removeNote = clause.raw.match(
    /^remove\s+notes?\s+([a-g](?:#|b)?\d)\s+(?:from|in|on)\s+(.+)$/i
  );
  const removeTarget = removeNote ? parseTrackReference(removeNote[2], context, previousTarget) : undefined;
  if (removeNote && removeTarget) {
    return {
      domain: "music",
      intent: { action: "remove_notes", target: removeTarget, selection: { pitches: [pitch(removeNote[1])] } }
    };
  }

  const editNote = clause.raw.match(
    /^edit\s+notes?\s+([a-g](?:#|b)?\d)\s+(?:in|on)\s+(.+?)\s+((?:set|transpose|quantize|humanize)\b.+)$/i
  );
  const target = editNote ? parseTrackReference(editNote[2], context, previousTarget) : undefined;
  if (editNote && target) {
    const operationText = editNote[3].toLowerCase();
    const operations = [
      {
        pattern: /^set\s+velocity(?:\s+to)?\s+(0(?:\.\d+)?|1(?:\.0+)?)$/,
        create: (value: string) => ({ type: "set_velocity" as const, velocity: Number(value) })
      },
      {
        pattern: /^set\s+duration(?:\s+to)?\s+(\d+(?:\.\d+)?)(?:\s+beats?)?$/,
        create: (value: string) => ({ type: "set_duration" as const, duration_beats: Number(value) })
      },
      {
        pattern: /^set\s+start(?:\s+to)?\s+(-?\d+(?:\.\d+)?)(?:\s+beats?)?$/,
        create: (value: string) => ({ type: "set_start" as const, start_beats: Number(value) })
      },
      {
        pattern: /^set\s+pitch(?:\s+to)?\s+([a-g](?:#|b)?\d)$/,
        create: (value: string) => ({ type: "set_pitch" as const, pitch: pitch(value) })
      },
      {
        pattern: /^transpose(?:\s+by)?\s+(-?\d+)(?:\s+semitones?)?$/,
        create: (value: string) => ({ type: "transpose" as const, semitones: Number(value) })
      },
      {
        pattern: /^quantize(?:\s+strength)?\s+(0(?:\.\d+)?|1(?:\.0+)?)$/,
        create: (value: string) => ({ type: "quantize" as const, strength: Number(value) })
      },
      {
        pattern: /^humanize(?:\s+amount)?\s+(0(?:\.\d+)?|1(?:\.0+)?)$/,
        create: (value: string) => ({ type: "humanize" as const, amount: Number(value) })
      }
    ];
    for (const { pattern, create } of operations) {
      const match = operationText.match(pattern);
      if (match) {
        return {
          domain: "music",
          intent: {
            action: "edit_notes",
            target,
            selection: { pitches: [pitch(editNote[1])] },
            operation: create(match[1])
          }
        } as Intent;
      }
    }
  }

  const quantize = clause.raw.match(/^quantize\s+(.+?)(?:\s+(?:strength|amount)\s+(0(?:\.\d+)?|1(?:\.0+)?))?$/i);
  const quantizeTarget = quantize ? parseTrackReference(quantize[1], context, previousTarget) : undefined;
  if (quantize && quantizeTarget) {
    const strength = parseNumber(quantize[2]) ?? 0.8;
    return { domain: "music", intent: { action: "quantize", target: quantizeTarget, strength } };
  }
  const transpose = clause.raw.match(/^transpose\s+(.+?)\s+(?:by\s+)?(-?\d+)(?:\s+semitones?)?$/i);
  const transposeTarget = transpose ? parseTrackReference(transpose[1], context, previousTarget) : undefined;
  if (transpose && transposeTarget) {
    return { domain: "music", intent: { action: "transpose", target: transposeTarget, semitones: Number(transpose[2]) } };
  }
  const keySig = clause.normalized.match(/^(?:set\s+)?key\s+signature\s+([a-g](?:#|b)?)(?:\s+(major|minor))?$/);
  if (keySig) {
    return {
      domain: "music",
      intent: {
        action: "set_key_signature",
        key: pitch(keySig[1]),
        scale: (keySig[2] as "major" | "minor") ?? "major"
      }
    };
  }
  return null;
};
