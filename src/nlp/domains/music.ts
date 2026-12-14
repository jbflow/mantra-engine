import { type Intent, type TargetRef } from "musical-intent-protocol";
import { type Clause } from "../parser/support/clauses.js";
import { type ParseContext } from "../parser/parseTypes.js";
import { parseNumber, parseTrackReference } from "../parser/support/targets.js";

export const parseMusic = (clause: Clause, context: ParseContext, previousTarget?: TargetRef): Intent | null => {
  const pitch = (value: string) => value[0].toUpperCase() + value.slice(1);
  const semitones: Record<string, number> = {
    C: 0, "C#": 1, Db: 1, D: 2, "D#": 3, Eb: 3, E: 4, F: 5,
    "F#": 6, Gb: 6, G: 7, "G#": 8, Ab: 8, A: 9, "A#": 10, Bb: 10, B: 11,
  };
  const pitchAt = (root: string, octave: number, offset: number): string => {
    const midi = octave * 12 + 12 + semitones[root] + offset;
    const names = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
    return `${names[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;
  };
  const chord = clause.raw.match(
    /^add\s+([a-g](?:#|b)?)(\d*)\s+(major|minor|maj7|min7|dominant|dim(?:inished)?|aug(?:mented)?)\s+chord\s+at\s+(?:beat\s+)?(\d+(?:\.\d+)?)(?:\s+with\s+(\d+(?:\.\d+)?)\s+beat\s+notes?)?\s+(?:to|on|in|into)\s+(.+)$/i,
  );
  if (chord) {
    const target = parseTrackReference(chord[6], context, previousTarget);
    if (target) {
      const quality = chord[3].toLowerCase();
      const intervals = quality === "minor"
        ? [0, 3, 7]
        : quality === "maj7"
          ? [0, 4, 7, 11]
          : quality === "min7"
            ? [0, 3, 7, 10]
            : quality === "dominant"
              ? [0, 4, 7, 10]
              : quality.startsWith("dim")
                ? [0, 3, 6]
                : quality.startsWith("aug")
                  ? [0, 4, 8]
                  : [0, 4, 7];
      const root = pitch(chord[1]);
      const octave = chord[2] ? Number(chord[2]) : 4;
      return {
        domain: "music",
        intent: {
          action: "add_notes",
          target,
          notes: intervals.map((interval) => ({
            pitch: pitchAt(root, octave, interval),
            start_beats: Number(chord[4]),
            duration_beats: Number(chord[5] ?? 1),
          })),
        },
      };
    }
  }
  const scale = clause.raw.match(
    /^add\s+([a-g](?:#|b)?)(?:\s+(major|minor|harmonic minor|melodic minor|dorian|phrygian|lydian|mixolydian|locrian|pentatonic major|minor pentatonic|pentatonic minor|blues))\s+scale\s+at\s+(?:beat\s+)?(\d+(?:\.\d+)?)\s+(?:to|on|in|into)\s+(.+)$/i,
  );
  if (scale) {
    const target = parseTrackReference(scale[4], context, previousTarget);
    if (target) {
      const mode = scale[2].toLowerCase();
      const intervals = mode === "minor" ? [0, 2, 3, 5, 7, 8, 10, 12]
        : mode === "harmonic minor" ? [0, 2, 3, 5, 7, 8, 11, 12]
          : mode === "melodic minor" ? [0, 2, 3, 5, 7, 9, 11, 12]
            : mode === "dorian" ? [0, 2, 3, 5, 7, 9, 10, 12]
              : mode === "phrygian" ? [0, 1, 3, 5, 7, 8, 10, 12]
                : mode === "lydian" ? [0, 2, 4, 6, 7, 9, 11, 12]
                  : mode === "mixolydian" ? [0, 2, 4, 5, 7, 9, 10, 12]
                    : mode === "locrian" ? [0, 1, 3, 5, 6, 8, 10, 12]
                      : mode.includes("pentatonic") && mode.includes("minor")
                        ? [0, 3, 5, 7, 10, 12]
                        : mode.includes("pentatonic")
                          ? [0, 2, 4, 7, 9, 12]
                          : mode === "blues"
                            ? [0, 3, 5, 6, 7, 10, 12]
                            : [0, 2, 4, 5, 7, 9, 11, 12];
      return {
        domain: "music",
        intent: {
          action: "add_notes",
          target,
          notes: intervals.map((interval, index) => ({
            pitch: pitchAt(pitch(scale[1]), 4, interval),
            start_beats: Number(scale[3]) + index * 0.5,
            duration_beats: 0.5,
          })),
        },
      };
    }
  }
  const rhythm = clause.raw.match(
    /^add\s+([01xX\s-]+)\s+rhythm\s+with\s+([a-g](?:#|b)?\d)\s+(?:to|on|in|into)\s+(.+)$/i,
  );
  if (rhythm) {
    const target = parseTrackReference(rhythm[3], context, previousTarget);
    if (target) {
      const steps = rhythm[1].replace(/[-\s]+/g, "").split("");
      return {
        domain: "music",
        intent: {
          action: "add_notes",
          target,
          notes: steps.flatMap((step, index) =>
            /[1x]/i.test(step)
              ? [{ pitch: pitch(rhythm[2]), start_beats: index * 0.5, duration_beats: 0.5 }]
              : []),
        },
      };
    }
  }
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
        pattern: /^set\s+probability(?:\s+to)?\s+(0(?:\.\d+)?|1(?:\.0+)?)$/,
        create: (value: string) => ({ type: "set_probability" as const, probability: Number(value) })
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
