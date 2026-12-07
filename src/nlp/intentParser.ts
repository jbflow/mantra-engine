import {
  IntentSchema,
  type Domain,
  type Intent,
  type ParametersTarget,
  type ParameterValue,
  type PitchClass,
  type Role,
  type SeriesTransformOperation,
  type TargetRef
} from "musical-intent-protocol";

export type ParseResult = {
  intents: Intent[];
  errors?: string[];
  clarifications?: string[];
};

export type ParseContextTrack = {
  index: number;
  name: string;
  devices?: readonly string[];
  clips?: readonly (string | null)[];
  mute?: boolean;
  solo?: boolean;
  arm?: boolean;
};

export type ParseContext = {
  tracks?: readonly ParseContextTrack[];
  scenes?: readonly { index: number; name: string }[];
  selectedTrack?: string | null;
  selectedDevice?: string | null;
  previousIntent?: Intent | null;
};

const roleValues: Role[] = [
  "drums",
  "percussion",
  "kick",
  "snare",
  "clap",
  "hihat",
  "toms",
  "cymbals",
  "bass",
  "subbass",
  "lead",
  "pad",
  "arp",
  "pluck",
  "keys",
  "piano",
  "organ",
  "synth",
  "guitar",
  "acoustic_guitar",
  "electric_guitar",
  "strings",
  "brass",
  "woodwinds",
  "orchestra",
  "vocal",
  "lead_vocal",
  "backing_vocal",
  "choir",
  "fx",
  "riser",
  "impact",
  "sweep",
  "texture",
  "atmosphere",
  "ambience",
  "noise",
  "master",
  "group",
  "bus",
  "reference"
];

const roleDetailValues = ["kick", "snare", "hihat", "toms", "cymbals"] as const;

const scaleValues = [
  "major",
  "minor",
  "harmonic_minor",
  "melodic_minor",
  "dorian",
  "phrygian",
  "lydian",
  "mixolydian",
  "locrian",
  "pentatonic_major",
  "pentatonic_minor",
  "blues",
  "chromatic",
  "whole_tone",
  "diminished"
] as const;

type ScaleType = (typeof scaleValues)[number];

const timbreAttributes = [
  "warmth",
  "brightness",
  "punch",
  "width",
  "distance",
  "space",
  "energy",
  "tightness"
] as const;

const timbreAdjectives: Record<string, typeof timbreAttributes[number]> = {
  warm: "warmth",
  warmer: "warmth",
  warmth: "warmth",
  bright: "brightness",
  brighter: "brightness",
  brightness: "brightness",
  punchy: "punch",
  punchier: "punch",
  punch: "punch",
  wide: "width",
  wider: "width",
  width: "width",
  distant: "distance",
  farther: "distance",
  distance: "distance",
  spacey: "space",
  spacious: "space",
  space: "space",
  energetic: "energy",
  energy: "energy",
  tight: "tightness",
  tighter: "tightness",
  tightness: "tightness"
};

const grooveValues = ["straight", "swing", "shuffle", "triplet", "dotted"] as const;

const subdivisions = [
  "1/1",
  "1/2",
  "1/4",
  "1/8",
  "1/16",
  "1/32",
  "1/8T",
  "1/16T"
] as const;

type Clause = { raw: string; normalized: string };

const numberWords: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90
};

const commandStart = /^(?:play|stop|record|toggle|set|locate|loop|metronome|create|add|new|select|arm|disarm|mute|unmute|un-mute|solo|unsolo|un-solo|rename|name|delete|remove|duplicate|load|insert|move|route|copy|quantize|transpose|edit|transform|map|trigger|summarize|describe|query|list|make|increase|decrease|raise|lower|reduce|turn|humanize|start|begin|resume|pause|halt|switch|focus|choose|launch|fire|silence|unsilence)\b/i;

const parseNumberWords = (raw: string): number | undefined => {
  const words = raw.toLowerCase().replace(/-/g, " ").split(/\s+/).filter((word) => word !== "and");
  if (!words.length) return undefined;
  let total = 0;
  let current = 0;
  for (const word of words) {
    if (word === "hundred") {
      current = (current || 1) * 100;
    } else if (word === "thousand") {
      total += (current || 1) * 1000;
      current = 0;
    } else if (word in numberWords) {
      current += numberWords[word];
    } else {
      return undefined;
    }
  }
  return total + current;
};

const normalizeSpokenNumbers = (text: string): string => {
  const numberWord = Object.keys(numberWords).join("|");
  const sequence = `(?:${numberWord})(?:[\\s-]+(?:and\\s+)?(?:${numberWord}|hundred|thousand))*`;
  const cue = "(track|tempo|bpm|bars?|beats?|beat|clip|scene|by|to|for|strength|amount|velocity|start|length)";
  const pattern = new RegExp(`\\b${cue}\\s+(${sequence})\\b`, "gi");
  return text.replace(pattern, (_match, prefix: string, number: string) =>
    `${prefix} ${parseNumberWords(number) ?? number}`
  );
};

const normalizeClause = (raw: string): Clause => {
  let normalized = normalizeSpokenNumbers(raw.trim());
  const replacements: Array<[RegExp, string]> = [
    [/^(?:start|begin|resume)\s+(?:the\s+)?(?:playback|playing)\s*$/i, "play"],
    [/^(?:pause|halt)(?:\s+(?:the\s+)?(?:playback|playing))?\s*$/i, "stop"],
    [/^(?:start|begin)\s+(?:the\s+)?recording\s*$/i, "record"],
    [/^(?:change|set)\s+(?:the\s+)?tempo\s+(?:at|to)\s+/i, "set tempo to "],
    [/^(?:change|set)\s+(?:the\s+)?bpm\s+(?:at|to)\s+/i, "set tempo to "],
    [/^(?:go to|switch to|focus on|choose)\s+(?:the\s+)?track\s+/i, "select track "],
    [/^launch\s+(?:the\s+)?(scene|clip)\b/i, "trigger $1"],
    [/^fire\s+(?:the\s+)?(scene|clip)\b/i, "trigger $1"],
    [/^plug\s+in\s+(?:a\s+)?/i, "load "],
    [/^silence\s+/i, "mute "],
    [/^unsilence\s+/i, "unmute "],
    [/^take\s+(.+?)\s+(?:out\s+of|off)\s+solo$/i, "unsolo $1"],
    [/^take\s+(.+?)\s+out\s+of\s+mute$/i, "unmute $1"]
  ];
  for (const [pattern, replacement] of replacements) {
    normalized = normalized.replace(pattern, replacement);
  }
  normalized = normalized.replace(/^((?:set\s+)?(?:tempo|bpm)\b.+?)\s+bpm$/i, "$1");
  const turnedParameter = normalized.match(
    /^turn\s+(?:the\s+)?(.+?)\s+(up|down)(\s+(?:on|in|with|of)\s+.+?)?\s+(by|to)\s+(.+)$/i
  );
  if (turnedParameter) {
    normalized = `turn ${turnedParameter[2].toLowerCase()} ${turnedParameter[1]}${turnedParameter[3] ?? ""} ${turnedParameter[4]} ${turnedParameter[5]}`;
  }
  return { raw: normalized, normalized: normalized.toLowerCase() };
};

export const splitClauses = (text: string): Clause[] => {
  const clauses: Clause[] = [];
  let start = 0;
  let quoted = false;
  const push = (end: number) => {
    const raw = text.slice(start, end).trim().replace(/,\s*$/, "");
    if (raw && !/^(?:and|then)$/i.test(raw)) {
      clauses.push({ raw, normalized: raw.toLowerCase() });
    }
  };
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '"') quoted = !quoted;
    if (quoted) continue;
    const punctuation = /[;!?\n]/.test(text[i]) ||
      (text[i] === "," &&
        commandStart.test(text.slice(i + 1).trimStart().replace(/^(?:and|then|also)\s+/i, ""))) ||
      (text[i] === "." && !(i > 0 && /\d/.test(text[i - 1]) && /\d/.test(text[i + 1] ?? "")));
    if (punctuation) {
      push(i);
      start = i + 1;
      continue;
    }
    if (i > 0 && /\w/.test(text[i - 1])) continue;
    const separator = text.slice(i).match(/^(?:and\s+then|and\s+also|then|also|and)\b\s*/i);
    if (!separator) continue;
    const remainder = text.slice(i + separator[0].length);
    if (/^(?:then|also)/i.test(separator[0]) || /(?:then|also)/i.test(separator[0]) ||
        commandStart.test(remainder) || !remainder.trim()) {
      push(i);
      i += separator[0].length - 1;
      start = i + 1;
    }
  }
  push(text.length);
  return clauses;
};

const normalizeEntityName = (value: string): string =>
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

const matchContextTrack = (
  name: string,
  context: ParseContext
): { name?: string; ambiguous: boolean } => {
  const query = normalizeEntityName(name);
  const tracks = context.tracks ?? [];
  if (!query) return { ambiguous: false };
  const exact = tracks.filter((track) => normalizeEntityName(track.name) === query);
  if (exact.length === 1) return { name: exact[0].name, ambiguous: false };
  if (exact.length > 1) return { ambiguous: true };
  const partial = tracks.filter((track) => normalizeEntityName(track.name).includes(query));
  if (partial.length === 1) return { name: partial[0].name, ambiguous: false };
  if (partial.length > 1) return { ambiguous: true };
  if (query.length < 4) return { ambiguous: false };

  const ranked = tracks
    .map((track) => ({
      name: track.name,
      distance: editDistance(query, normalizeEntityName(track.name)) /
        Math.max(query.length, normalizeEntityName(track.name).length, 1)
    }))
    .sort((left, right) => left.distance - right.distance);
  if (ranked[0]?.distance <= 0.25) {
    if ((ranked[1]?.distance ?? 1) - ranked[0].distance >= 0.08) {
      return { name: ranked[0].name, ambiguous: false };
    }
    return { ambiguous: true };
  }
  return { ambiguous: false };
};

const findContextTrack = (name: string, context: ParseContext): string | undefined =>
  matchContextTrack(name, context).name;

const findContextName = (name: string, candidates: readonly string[]): string | undefined => {
  const query = normalizeEntityName(name);
  const exact = candidates.find((candidate) => normalizeEntityName(candidate) === query);
  if (exact) return exact;
  if (query.length < 4) return undefined;
  const ranked = candidates
    .map((candidate) => ({
      name: candidate,
      distance: editDistance(query, normalizeEntityName(candidate)) /
        Math.max(query.length, normalizeEntityName(candidate).length, 1)
    }))
    .sort((left, right) => left.distance - right.distance);
  if (ranked[0]?.distance <= 0.2 && (ranked[1]?.distance ?? 1) - ranked[0].distance >= 0.08) {
    return ranked[0].name;
  }
  return undefined;
};

const parseTarget = (clause: Clause, context: ParseContext = {}): TargetRef | undefined => {
  const target: TargetRef = {};
  const trackClauseMatch = clause.raw.match(
    /track\s+"?([\w\s_-]+?)"?(?:\s+(?:to|named|for|with|in|on)\b|$)/i
  );
  if (trackClauseMatch) {
    const rawTrack = trackClauseMatch[1].trim();
    const numeric = parseTrackIndex(rawTrack);
    const resolvedTrackMatch = matchContextTrack(rawTrack, context);
    if (resolvedTrackMatch.ambiguous) return undefined;
    if (resolvedTrackMatch.name) {
      target.track_name = resolvedTrackMatch.name;
    } else if (numeric) {
      target.track_name = numeric;
    } else {
      target.track_name = rawTrack;
    }
  }

  const role = roleValues.find((value) =>
    new RegExp(`\\b${value.replace(/_/g, "[ _]")}\\b`).test(clause.normalized)
  );
  if (role) {
    target.role = role;
  }

  const detail = roleDetailValues.find((value) => new RegExp(`\\b${value}\\b`).test(clause.normalized));
  if (detail) {
    target.role_detail = detail;
  }

  return Object.keys(target).length > 0 ? target : undefined;
};

const parseNumber = (value?: string): number | undefined => {
  if (!value) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
};

const parseTrackReference = (
  text: string,
  context: ParseContext = {},
  implicitTarget?: TargetRef
): TargetRef | undefined => {
  const phrase = text.trim().replace(/^(?:the|a|an)\s+/i, "").trim();
  if (/^(?:it|that|this|selected|current)(?:\s+track)?$|^track$/i.test(phrase)) {
    return implicitTarget ?? (context.selectedTrack ? { track_name: context.selectedTrack } : undefined);
  }
  const trackFirst = phrase.match(/^track\s+"?([^"]+?)"?$/i);
  if (trackFirst) {
    const name = trackFirst[1].trim();
    if (!phrase.includes('"') && /\b(?:on|in|to|from|with|between|into|across|below|above|onto|and)\b/i.test(name)) return undefined;
    const index = parseTrackIndex(name);
    if (index) return { track_name: index };
    const trackMatch = matchContextTrack(name, context);
    if (trackMatch.ambiguous) return undefined;
    if (trackMatch.name) return { track_name: trackMatch.name };
    return name ? { track_name: name } : undefined;
  }
  const name = phrase.replace(/\s+track$/i, "").trim().replace(/^"|"$/g, "");
  if (!phrase.includes('"') && /\b(?:on|in|to|from|with|between|into|across|below|above|onto|and)\b/i.test(name)) return undefined;
  const index = parseTrackIndex(name);
  if (index) return { track_name: index };
  const trackMatch = matchContextTrack(name, context);
  if (trackMatch.ambiguous) return undefined;
  if (trackMatch.name) return { track_name: trackMatch.name };
  const normalized = name.toLowerCase().replace(/\s+/g, "_");
  const role = normalized === "vocals" ? "vocal" : normalized;
  if (roleValues.includes(role as Role)) return { role: role as Role };
  if (/\s+track$/i.test(phrase) && name && !parseTrackIndex(name)) {
    return { track_name: name.replace(/^"|"$/g, "") };
  }
  return undefined;
};

const normalizePitchClass = (value?: string): PitchClass | undefined => {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  const letter = trimmed[0].toUpperCase();
  const accidental = trimmed.slice(1, 2);
  if (accidental === "#") return `${letter}#` as PitchClass;
  if (accidental === "b" || accidental === "B") return `${letter}b` as PitchClass;
  return letter as PitchClass;
};

const parseTrackIndex = (value?: string): string | undefined => {
  if (!value) return undefined;
  const normalized = value.trim().toLowerCase().replace(/-/g, " ");
  const numeric = Number(normalized);
  if (Number.isInteger(numeric) && numeric > 0) return String(numeric);
  if (normalized in numberWords && numberWords[normalized] > 0) return String(numberWords[normalized]);
  const spoken = parseNumberWords(normalized);
  if (spoken !== undefined && spoken > 0) return String(spoken);
  return undefined;
};

const parseTransport = (clause: Clause): Intent | null => {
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

const targetForSelectedTrack = (context: ParseContext, previousTarget?: TargetRef): TargetRef | undefined =>
  previousTarget ?? (context.selectedTrack ? { track_name: context.selectedTrack } : undefined);

const resolveContextTrack = (
  target: TargetRef | undefined,
  context: ParseContext
): ParseContextTrack | undefined => {
  if (!target) return undefined;
  const tracks = context.tracks ?? [];
  if (target.track_name) {
    const index = parseTrackIndex(target.track_name);
    if (index) {
      const byIndex = tracks.find((track) => track.index === Number(index) - 1);
      if (byIndex) return byIndex;
    }
    const knownName = findContextTrack(target.track_name, context);
    if (knownName) return tracks.find((track) => normalizeEntityName(track.name) === normalizeEntityName(knownName));
  }
  if (target.role) {
    const roleName = normalizeEntityName(target.role);
    return tracks.find((track) => {
      const trackName = normalizeEntityName(track.name);
      return trackName === roleName || trackName.includes(roleName);
    });
  }
  return undefined;
};

const findContextDevice = (
  name: string | undefined,
  target: TargetRef | undefined,
  context: ParseContext
): string | undefined => {
  const track = resolveContextTrack(target, context);
  const devices = track?.devices ?? [];
  const query = normalizeEntityName(name ?? "");
  const exact = devices.find((device) => normalizeEntityName(device) === query);
  if (exact) return exact;
  if (query.length >= 4) {
    const ranked = devices
      .map((device) => ({
        name: device,
        distance: editDistance(query, normalizeEntityName(device)) /
          Math.max(query.length, normalizeEntityName(device).length, 1)
      }))
      .sort((left, right) => left.distance - right.distance);
    if (ranked[0]?.distance <= 0.2 && (ranked[1]?.distance ?? 1) - ranked[0].distance >= 0.08) {
      return ranked[0].name;
    }
  }
  if (!name && devices.length === 1) return devices[0];
  if (
    context.selectedDevice &&
    context.selectedTrack &&
    track?.name === context.selectedTrack &&
    (!name || /^(?:selected|current)\s+device$/i.test(name.trim()))
  ) {
    return context.selectedDevice;
  }
  return undefined;
};

const parseStructure = (
  clause: Clause,
  context: ParseContext,
  previousTarget?: TargetRef
): Intent | null => {
  const resolve = (text: string) => parseTrackReference(
    text,
    context,
    targetForSelectedTrack(context, previousTarget)
  );
  const create = clause.raw.match(
    /^(?:create|add|new)\s+(?:(?:a|an)\s+)?(?:(audio|midi|return)\s+)?(?:(.+?)\s+)?track(?:\s+(?:for\s+)?(.+))?$/i
  );
  if (create) {
    const rawRole = create[2] ?? create[3];
    const role = rawRole?.trim().toLowerCase().replace(/\s+/g, "_");
    const type = create[1]?.toLowerCase() as "audio" | "midi" | "return" | undefined;
    if (role && roleValues.includes(role as Role)) {
      return { domain: "structure", intent: { action: "create_track", role: role as Role, ...(type ? { type } : {}) } };
    }
    if (!role && type) return { domain: "structure", intent: { action: "create_track", type } };
  }

  const renameScene = clause.raw.match(
    /^rename\s+(?:the\s+)?(?:scene\s+)?(.+?)\s+scene\s+to\s+(.+)$/i
  );
  const explicitRenameScene = renameScene ?? clause.raw.match(
    /^rename\s+(?:the\s+)?scene\s+(.+?)\s+to\s+(.+)$/i
  );
  if (explicitRenameScene) {
    const resolved = findContextName(
      explicitRenameScene[1].trim(),
      (context.scenes ?? []).map((scene) => scene.name)
    );
    return {
      domain: "structure",
      intent: {
        action: "rename_scene",
        target: { scene_name: resolved ?? explicitRenameScene[1].trim() },
        name: explicitRenameScene[2].trim().replace(/^["']|["']$/g, ""),
      },
    };
  }
  const sceneAction = clause.raw.match(
    /^(select|delete|remove|duplicate)\s+(?:the\s+)?(?:scene\s+(.+?)|(.+?)\s+scene)$/i
  );
  if (sceneAction) {
    const spokenScene = (sceneAction[2] ?? sceneAction[3]).trim();
    const resolved = findContextName(
      spokenScene,
      (context.scenes ?? []).map((scene) => scene.name)
    );
    const action = sceneAction[1].toLowerCase() === "select"
      ? "select_scene"
      : sceneAction[1].toLowerCase() === "duplicate"
        ? "duplicate_scene"
        : "delete_scene";
    return {
      domain: "structure",
      intent: {
        action,
        target: { scene_name: resolved ?? spokenScene },
      },
    } as Intent;
  }

  const renameClip = clause.raw.match(
    /^rename\s+(?:the\s+)?clip\s+(.+?)\s+(?:on|in)\s+(.+?)\s+to\s+(.+)$/i
  );
  if (renameClip) {
    const track = resolve(renameClip[2]);
    if (track) {
      return {
        domain: "structure",
        intent: {
          action: "rename_clip",
          target: { ...track, clip_name: renameClip[1].trim() },
          name: renameClip[3].trim().replace(/^["']|["']$/g, ""),
        },
      };
    }
  }
  const namedClipRename = clause.raw.match(
    /^rename\s+(?:the\s+)?(.+?)\s+clip(?:\s+(\d+))?\s+to\s+(.+)$/i
  );
  if (namedClipRename) {
    const track = parseTrackReference(namedClipRename[1], context, previousTarget) ??
      targetForSelectedTrack(context, previousTarget);
    return track ? {
      domain: "structure",
      intent: {
        action: "rename_clip",
        target: { ...track, clip_name: namedClipRename[2] ?? namedClipRename[1] },
        name: namedClipRename[3].trim().replace(/^["']|["']$/g, ""),
      },
    } : null;
  }
  const explicitClip = clause.raw.match(
    /^(select|delete|remove|duplicate)\s+(?:the\s+)?clip\s+(.+?)(?:\s+(?:on|in)\s+(.+))?$/i
  );
  if (explicitClip) {
    const track = explicitClip[3]
      ? resolve(explicitClip[3])
      : targetForSelectedTrack(context, previousTarget);
    if (track) {
      const action = explicitClip[1].toLowerCase() === "select"
        ? "select_clip"
        : explicitClip[1].toLowerCase() === "duplicate"
          ? "duplicate_clip"
          : "delete_clip";
      return {
        domain: "structure",
        intent: { action, target: { ...track, clip_name: explicitClip[2].trim() } },
      } as Intent;
    }
  }
  const namedTrackClip = clause.raw.match(
    /^(select|delete|remove|duplicate)\s+(?:the\s+)?(.+?)\s+clip(?:\s+(\d+))?$/i
  );
  if (namedTrackClip) {
    const track = parseTrackReference(namedTrackClip[2], context, previousTarget);
    const clipName = namedTrackClip[3];
    const selectedTrack = targetForSelectedTrack(context, previousTarget);
    if (track && clipName || selectedTrack) {
      const action = namedTrackClip[1].toLowerCase() === "select"
        ? "select_clip"
        : namedTrackClip[1].toLowerCase() === "duplicate"
          ? "duplicate_clip"
          : "delete_clip";
      return {
        domain: "structure",
        intent: {
          action,
          target: {
            ...(track && clipName ? track : selectedTrack!),
            clip_name: clipName ?? namedTrackClip[2],
          },
        },
      } as Intent;
    }
  }

  const renameDevice = clause.raw.match(
    /^rename\s+(?:the\s+)?device\s+"?(.+?)"?\s+(?:on|in)\s+(.+?)\s+to\s+"?(.+?)"?$/i
  );
  if (renameDevice) {
    const target = resolve(renameDevice[2]);
    const deviceName = renameDevice[1].trim().replace(/^"|"$/g, "");
    const name = renameDevice[3].trim().replace(/^"|"$/g, "");
    if (!target || !deviceName || !name) return null;
    return {
      domain: "structure",
      intent: { action: "rename_device", target, device_name: findContextDevice(deviceName, target, context) ?? deviceName, name }
    };
  }

  const deviceAction = clause.raw.match(
    /^(select|choose|focus|delete|remove)\s+(?:the\s+)?device\s+"?(.+?)"?(?:\s+(?:on|in)\s+(.+))?$/i
  );
  if (deviceAction) {
    const verb = deviceAction[1].toLowerCase();
    const target = deviceAction[3]
      ? resolve(deviceAction[3])
      : targetForSelectedTrack(context, previousTarget);
    const deviceName = deviceAction[2].trim().replace(/^"|"$/g, "");
    if (!target || !deviceName) return null;
    const resolvedDevice = findContextDevice(deviceName, target, context) ?? deviceName;
    const action = verb === "select" || verb === "choose" || verb === "focus"
      ? "select_device"
      : "delete_device";
    return {
      domain: "structure",
      intent: {
        action,
        target,
        device_name: resolvedDevice
      }
    };
  }

  const toggle = clause.raw.match(/^(?:toggle|flip)\s+(mute|solo|arm)\s+(.+)$/i);
  if (toggle) {
    const target = resolve(toggle[2]);
    const track = resolveContextTrack(target, context);
    if (!target || !track) return null;
    const property = toggle[1].toLowerCase() as "mute" | "solo" | "arm";
    const current = track[property];
    if (current === undefined) return null;
    const action = property === "mute"
      ? current ? "unmute" : "mute"
      : property === "solo"
        ? current ? "unsolo" : "solo"
        : current ? "disarm_track" : "arm_track";
    return { domain: "structure", intent: { action, target } };
  }

  const unary = clause.raw.match(/^(select|arm|disarm|mute|unmute|un-mute|solo|unsolo|un-solo|remove|delete)(?:\s+(.+))?$/i);
  if (unary) {
    const target = unary[2] ? resolve(unary[2]) : targetForSelectedTrack(context, previousTarget);
    if (!target) return null;
    const actions = {
      select: "select_track", arm: "arm_track", disarm: "disarm_track",
      mute: "mute", unmute: "unmute", "un-mute": "unmute",
      solo: "solo", unsolo: "unsolo", "un-solo": "unsolo",
      remove: "remove_track", delete: "remove_track"
    } as const;
    const verb = unary[1].toLowerCase() as keyof typeof actions;
    return { domain: "structure", intent: { action: actions[verb], target } };
  }

  const rename = clause.raw.match(/^(?:rename|name)\s+(.+?)\s+to\s+"?([^"]+?)"?$/i) ??
    clause.raw.match(/^(?:rename|name)\s+((?:it|that|this))\s+"?([^"]+?)"?$/i);
  if (rename) {
    const target = resolve(rename[1]);
    return target ? { domain: "structure", intent: { action: "rename_track", target, name: rename[2].trim() } } : null;
  }
  const duplicate = clause.raw.match(/^duplicate\s+(.+?)(?:\s+as\s+"?([^"]+?)"?)?$/i);
  if (duplicate) {
    const target = resolve(duplicate[1]);
    return target ? {
      domain: "structure",
      intent: { action: "duplicate_track", target, ...(duplicate[2] ? { name: duplicate[2].trim() } : {}) }
    } : null;
  }
  const load = clause.raw.match(/^(?:load|add|insert)\s+(?:(?:a|an|the)\s+)?(?:device\s+)?(.+?)\s+(?:on|onto|in|into|to)\s+(.+)$/i);
  if (load) {
    if (/,|\b(?:and|followed by)\b/i.test(load[1])) return null;
    const target = resolve(load[2]);
    const device = load[1].replace(/\s+(?:instrument|effect)$/i, "").replace(/^"|"$/g, "").trim();
    const explicitKind = load[1].match(/\s+(instrument|effect)$/i)?.[1].toLowerCase();
    const deviceRole = device.toLowerCase().replace(/\s+/g, "_");
    const kind = explicitKind === "instrument" || explicitKind === "effect"
      ? explicitKind
      : roleValues.includes(deviceRole as Role) ? "instrument" : "effect";
    if (!target || !device) return null;
    return { domain: "structure", intent: { action: "load_device", target, device, kind } };
  }
  const implicitLoad = clause.raw.match(/^(?:load|insert)\s+(?:(?:a|an|the)\s+)?(?:device\s+)?([^,]+)$/i);
  if (implicitLoad && !/\b(?:and|on|onto|in|into|to|followed by)\b/i.test(implicitLoad[1])) {
    const target = targetForSelectedTrack(context, previousTarget);
    const device = implicitLoad[1].replace(/\s+(?:instrument|effect)$/i, "").replace(/^"|"$/g, "").trim();
    const explicitKind = implicitLoad[1].match(/\s+(instrument|effect)$/i)?.[1].toLowerCase();
    const role = device.toLowerCase().replace(/\s+/g, "_");
    const kind = explicitKind === "instrument" || explicitKind === "effect"
      ? explicitKind : roleValues.includes(role as Role) ? "instrument" : "effect";
    if (target && device) return { domain: "structure", intent: { action: "load_device", target, device, kind } };
  }
  return null;
};

const parseMusic = (clause: Clause, context: ParseContext, previousTarget?: TargetRef): Intent | null => {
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

const parseHarmony = (clause: Clause, context: ParseContext, previousTarget?: TargetRef): Intent | null => {
  const setKey = clause.normalized.match(/^set\s+key\s+([a-g](?:#|b)?)(?:\s+([a-z_]+))?$/);
  if (setKey) {
    const scale = (setKey[2] as ScaleType | undefined) ?? "major";
    if (!scaleValues.includes(scale)) return null;
    const tonic = normalizePitchClass(setKey[1]);
    if (!tonic) return null;
    return {
      domain: "harmony",
      intent: { action: "set_key", tonic, scale }
    };
  }
  const suffix = clause.raw.match(/\s+(?:on|in)\s+(.+)$/i);
  const target = suffix ? parseTrackReference(suffix[1], context, previousTarget) : undefined;
  if (suffix && !target) return null;
  const raw = suffix ? clause.raw.slice(0, suffix.index) : clause.raw;
  const normalized = raw.toLowerCase();
  const setChord = raw.match(/^set\s+chord\s+"?([\w#b\/\s]+)"?$/i);
  if (setChord) {
    return {
      domain: "harmony",
      intent: { action: "set_chord", chord: setChord[1].trim(), target }
    };
  }
  const progression = raw.match(/^(?:set\s+)?chord\s+progression\s+"?([\w\s,]+)"?$/i);
  if (progression) {
    const progressionList = progression[1]
      .split(/[,\s]+/)
      .map((value) => value.trim())
      .filter(Boolean);
    return {
      domain: "harmony",
      intent: {
        action: "set_chord_progression",
        progression: progressionList,
        notation: "symbols",
        target
      }
    };
  }
  const pitchRange = normalized.match(/^(?:set\s+)?pitch\s+range\s+([a-g][#b]?[0-9])\s+to\s+([a-g][#b]?[0-9])$/);
  if (pitchRange) {
    return {
      domain: "harmony",
      intent: {
        action: "set_pitch_range",
        low: pitchRange[1][0].toUpperCase() + pitchRange[1].slice(1),
        high: pitchRange[2][0].toUpperCase() + pitchRange[2].slice(1),
        target
      }
    };
  }
  return null;
};

const parseParameterValue = (raw: string): ParameterValue => {
  const value = raw.trim().replace(/^"|"$/g, "");
  const numeric = Number(value);
  return value !== "" && Number.isFinite(numeric) ? numeric : value;
};

type ParameterSeriesDomain =
  | "pitch"
  | "duration"
  | "dynamics"
  | "articulation"
  | "instrumentation"
  | "time_point";

const parseParameterSeries = (
  clause: Clause,
  domain: ParameterSeriesDomain,
  context: ParseContext,
  previousTarget?: TargetRef
): Intent | null => {
  const domainText = domain.replace("_", " ");
  if (!new RegExp(`^(?:set|transform|map) ${domainText}\\b`).test(clause.normalized)) return null;
  const targetSuffix = clause.normalized.match(/\s+(?:on|in)\s+(.+)$/);
  const target = targetSuffix
    ? parseTrackReference(targetSuffix[1], context, previousTarget)
    : targetForSelectedTrack(context, previousTarget);
  if (targetSuffix && !target) return null;
  const normalized = targetSuffix
    ? clause.normalized.slice(0, targetSuffix.index)
    : clause.normalized;

  const setValue = normalized.match(new RegExp(`^set ${domainText} value(?:\\s+to)?\\s+(.+)$`));
  if (setValue) {
    return {
      domain,
      intent: { action: "set_value", value: parseParameterValue(setValue[1]), target }
    } as Intent;
  }

  const setSeries = normalized.match(new RegExp(`^set ${domainText} series(?:\\s+to)?\\s+(.+)$`));
  if (setSeries) {
    const values = setSeries[1].match(/"[^"]+"|[^,\s]+/g) ?? [];
    return {
      domain,
      intent: { action: "set_series", series: values.map(parseParameterValue), target }
    } as Intent;
  }

  const transform = normalized.match(
    new RegExp(
      `^transform ${domainText} series (invert|retrograde|rotate|shuffle|stretch|compress)(?:\\s+by\\s+(-?\\d+(?:\\.\\d+)?))?$`
    )
  );
  if (transform) {
    return {
      domain,
      intent: {
        action: "transform_series",
        operation: transform[1] as SeriesTransformOperation,
        amount: transform[2] ? Number(transform[2]) : undefined,
        target
      }
    } as Intent;
  }

  const map = normalized.match(new RegExp(`^map ${domainText} from (.+?) to (.+)$`));
  if (map) {
    return {
      domain,
      intent: { action: "map", source: map[1].trim(), destination: map[2].trim(), target }
    } as Intent;
  }

  return null;
};

const parseRhythm = (clause: Clause, context: ParseContext, previousTarget?: TargetRef): Intent | null => {
  const suffix = clause.raw.match(/\s+(?:on|in)\s+(.+)$/i);
  const target = suffix
    ? parseTrackReference(suffix[1], context, previousTarget)
    : targetForSelectedTrack(context, previousTarget);
  if (suffix && !target) return null;
  const raw = suffix ? clause.raw.slice(0, suffix.index) : clause.raw;
  const normalized = raw.toLowerCase();
  const groove = normalized.match(/^(?:set\s+)?groove\s+(straight|swing|shuffle|triplet|dotted)$/);
  if (groove) {
    return { domain: "rhythm", intent: { action: "set_groove", groove: groove[1] as any, target } };
  }
  const swing = normalized.match(/^(?:set\s+)?swing\s*(?:to|=)?\s*(0(?:\.\d+)?|1(?:\.0+)?)$/);
  if (swing) {
    return { domain: "rhythm", intent: { action: "set_swing", amount: Number(swing[1]), target } };
  }
  const subdivision = normalized.match(/^(?:set\s+)?subdivision\s*(1\/\d+t?)$/);
  if (subdivision) {
    const value = subdivision[1].toUpperCase();
    const normalized = value === "1/8T" || value === "1/16T" ? value : value;
    if (subdivisions.includes(normalized as any)) {
      return { domain: "rhythm", intent: { action: "set_subdivision", subdivision: normalized as any, target } };
    }
  }
  const pattern = raw.match(/^(?:set\s+)?rhythm\s+pattern\s+"?([\w\s_-]+)"?$/i);
  if (pattern) {
    return { domain: "rhythm", intent: { action: "set_rhythm_pattern", pattern: pattern[1].trim(), target } };
  }
  const density = normalized.match(/^(?:set\s+)?density\s*(0(?:\.\d+)?|1(?:\.0+)?)$/);
  if (density) {
    return { domain: "rhythm", intent: { action: "set_density", density: Number(density[1]), target } };
  }
  const humanize = normalized.match(/^humanize\s+timing\s*(0(?:\.\d+)?|1(?:\.0+)?)$/);
  if (humanize) {
    return { domain: "rhythm", intent: { action: "humanize_timing", amount: Number(humanize[1]), target } };
  }
  return null;
};

const parsePerformance = (clause: Clause, context: ParseContext, previousTarget?: TargetRef): Intent | null => {
  const scene = clause.raw.match(/^trigger\s+scene\s+"?([\w\s_-]+)"?$/i);
  if (scene) {
    const name = scene[1].trim();
    const resolved = findContextName(name, (context.scenes ?? []).map(({ name: sceneName }) => sceneName));
    return { domain: "performance", intent: { action: "trigger_scene", scene_name: resolved ?? name } };
  }
  const clip = clause.raw.match(/^trigger\s+clip\s+"?([^"]+?)"?\s+(?:on|in)\s+(.+)$/i);
  const clipTarget = clip ? parseTrackReference(clip[2], context, previousTarget) : undefined;
  if (clip && clipTarget) {
    const name = clip[1].trim();
    const track = resolveContextTrack(clipTarget, context);
    const resolved = findContextName(name, (track?.clips ?? []).filter((clipName): clipName is string => !!clipName));
    return {
      domain: "performance",
      intent: { action: "trigger_clip", clip_name: resolved ?? name, target: clipTarget }
    };
  }
  return null;
};

const parseAnalysis = (clause: Clause, context: ParseContext): Intent | null => {
  const target = parseTarget(clause, context);
  const summarize = clause.normalized.match(/^summarize\b/);
  if (summarize) {
    const detail = /\bdetail(?:ed)?\b/.test(clause.normalized)
      ? "detailed"
      : /\bbrief(?:ly)?\b/.test(clause.normalized)
        ? "brief"
        : undefined;
    return { domain: "analysis", intent: { action: "summarize", target, detail } };
  }

  const describe = clause.normalized.match(/^describe\b/);
  if (describe) {
    const focus = clause.normalized.match(/\b(?:focus(?:ing)?(?:\s+on)?|about)\s+([\w\s_-]+)$/)?.[1].trim();
    return { domain: "analysis", intent: { action: "describe", target, focus } };
  }

  const query = clause.raw.match(/^\s*query\s+(.+?)(?:\s+as\s+(text|json))?\s*$/i);
  if (query) {
    return {
      domain: "analysis",
      intent: {
        action: "query",
        question: query[1].trim(),
        target,
        format: query[2]?.toLowerCase() as "text" | "json" | undefined
      }
    };
  }

  const list = clause.normalized.match(/^list\s+(tracks|clips|scenes|devices|notes|automation)\b/);
  if (list) {
    return { domain: "analysis", intent: { action: "list", kind: list[1] as "tracks" | "clips" | "scenes" | "devices" | "notes" | "automation", target } };
  }

  return null;
};

const parseParameters = (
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

const parseTimbre = (
  clause: Clause,
  context: ParseContext,
  previousTarget?: TargetRef
): Intent | null => {
  const match = clause.raw.match(/^make\s+(.+?)\s+((?:(?:more|less)\s+)?[a-z]+(?:\s+(?:and\s+)?[a-z]+)*)(?:\s+by\s+(\d+(?:\.\d+)?))?$/i);
  if (!match) return null;
  const target = parseTrackReference(match[1], context, previousTarget);
  if (!target) return null;
  const words = match[2].toLowerCase().split(/\s+/);
  if (words.some((word) => !["and", "more", "less"].includes(word) && !timbreAdjectives[word])) return null;
  if (words.includes("more") && words.includes("less")) return null;
  const allAttributes = [...new Set(words.map((word) => timbreAdjectives[word]).filter(Boolean))];
  if (!allAttributes.length) return null;
  const direction = words.includes("less") ? -1 : 1;
  const inferredAmount = parseNumber(match[3]) ?? (words.includes("more") ? 0.35 : 0.2);

  if (allAttributes.length === 1) {
    return {
      domain: "timbre",
      intent: {
        action: "adjust",
        target,
        attribute: allAttributes[0],
        amount: inferredAmount * direction
      }
    };
  }

  return {
    domain: "timbre",
    intent: {
      action: "adjust_many",
      target,
      changes: allAttributes.map((attribute) => ({ attribute, amount: inferredAmount * direction }))
    }
  };
};

const parseClause = (
  clause: Clause,
  context: ParseContext,
  previousTarget?: TargetRef
): Intent | null => {
  const unquoted = clause.normalized.replace(/"[^"]*"/g, "");
  if (!/^(?:query|describe|summarize)\b/.test(unquoted) &&
      /\b(?:across|between|below|above)\b/.test(unquoted)) return null;
  const parameter = parseParameters(clause, context, previousTarget);
  if (parameter) return parameter;
  if (/^(?:increase|decrease|raise|lower|reduce|turn up|turn down)\b/i.test(clause.normalized)) return null;
  if (/^(?:move|route|copy)\b/i.test(clause.normalized)) return null;
  const music = parseMusic(clause, context, previousTarget);
  if (music) return music;
  const structure = parseStructure(clause, context, previousTarget);
  if (structure) return structure;
  if (/^(?:create|add|new|select|arm|disarm|mute|unmute|un-mute|solo|unsolo|un-solo|rename|name|delete|remove|duplicate|load|insert)\b/i.test(clause.normalized)) return null;
  return parseTransport(clause) ||
  parseHarmony(clause, context, previousTarget) ||
  parseParameterSeries(clause, "pitch", context, previousTarget) ||
  parseParameterSeries(clause, "duration", context, previousTarget) ||
  parseParameterSeries(clause, "dynamics", context, previousTarget) ||
  parseParameterSeries(clause, "articulation", context, previousTarget) ||
  parseParameterSeries(clause, "instrumentation", context, previousTarget) ||
  parseParameterSeries(clause, "time_point", context, previousTarget) ||
  parseRhythm(clause, context, previousTarget) ||
  parsePerformance(clause, context, previousTarget) ||
  parseAnalysis(clause, context) ||
  parseTimbre(clause, context, previousTarget);
};

const clarificationFor = (clause: Clause, context: ParseContext): string | undefined => {
  const text = clause.normalized;
  if (/^(?:create|add|new)\s+(?:(?:a|an)\s+)?track$/.test(text)) {
    return "Should I create an Audio, MIDI, or Return track?";
  }
  if (/^rename\s+(?:the\s+)?track\s+to\b/.test(text) && !context.selectedTrack) {
    return "Which track should I rename?";
  }
  if (/^(?:mute|unmute|un-mute|solo|unsolo|un-solo|arm|disarm|select|remove|delete|duplicate)$/.test(text)) {
    return "Which track should I use?";
  }
  const toggle = text.match(/^(?:toggle|flip)\s+(mute|solo|arm)(?:\s+(.+))?$/);
  if (toggle && !toggle[2]) return "Which track should I toggle?";
  const toggleTarget = toggle?.[2] ? parseTrackReference(toggle[2], context) : undefined;
  const toggleTrack = resolveContextTrack(toggleTarget, context);
  if (toggle && toggleTrack?.[toggle[1] as "mute" | "solo" | "arm"] === undefined) {
    return "I need the current session state to toggle that track safely.";
  }
  if (/^(?:load|add|insert)\s+.+$/i.test(text) && !/\b(?:on|onto|in|into|to)\b/.test(text)) {
    return "Which track should I load that device onto?";
  }
  const loadTarget = text.match(/^(?:load|add|insert)\s+.+?\s+(?:on|onto|in|into|to)\s+(.+)$/i);
  if (loadTarget && matchContextTrack(loadTarget[1], context).ambiguous) {
    return "Which track should I load that device onto?";
  }
  if (/^(?:increase|decrease|raise|lower|reduce|set|turn up|turn down)\b/.test(text) &&
      !/\b(?:by|to)\s+-?\d+(?:\.\d+)?/.test(text)) {
    return "What amount should I use? Include a value and unit, such as 'by 2 dB'.";
  }
  const parameterChange = text.match(
    /^(?:increase|decrease|raise|lower|reduce|set|turn up|turn down)\s+(?:the\s+)?(.+?)\s+(?:by|to)\s+-?\d+(?:\.\d+)?(?:\s*(?:db|d\s?b|decibels?|hz|hertz|ms|msecs?|milliseconds?|%|percent(?:age)?))?$/i
  );
  if (parameterChange) {
    const parts = parameterChange[1].split(/\s+(?:on|in|with|of)\s+/i).map((part) => part.trim());
    const parameter = parts[0].replace(/^the\s+/i, "").replace(/\s+parameter$/i, "").trim();
    if (!/^(?:volume|pan|panning|send(?:\s+\d+)?)$/i.test(parameter) && parts.length < 3) {
      const target = parts.length === 2
        ? parseTrackReference(parts[1], context) ?? targetForSelectedTrack(context)
        : targetForSelectedTrack(context);
      if (!target) return "Which track should I adjust? Include the device and parameter, such as 'Compressor attack'.";
      if (!findContextDevice(undefined, target, context)) {
        return "Which device should I adjust? Name it, for example 'Compressor'.";
      }
    }
  }
  if (/^(?:set\s+)?(?:tempo|bpm)$/.test(text)) {
    return "What tempo should I set?";
  }
  if (/^(?:trigger|launch|fire)\s+scene$/.test(text)) {
    return "Which scene should I trigger?";
  }
  if (/^(?:trigger|launch|fire)\s+clip$/.test(text)) {
    return "Which clip and track should I trigger?";
  }
  if (/^(?:trigger|launch|fire)\s+clip\s+.+$/i.test(text) && !/\b(?:on|in)\b/.test(text)) {
    return "Which track contains that clip?";
  }
  return undefined;
};

const targetFromIntent = (intent: Intent): TargetRef | undefined => {
  if (intent.domain === "structure") {
    if (intent.intent.action === "create_track") return intent.intent.role ? { role: intent.intent.role } : undefined;
    if (intent.intent.action === "duplicate_track" || intent.intent.action === "remove_track") return undefined;
    return intent.intent.target;
  }
  if (intent.domain === "parameters") {
    const { role, role_detail, track_name, track_id } = intent.intent.target;
    return { role, role_detail, track_name, track_id };
  }
  if ("target" in intent.intent) return intent.intent.target;
  return undefined;
};

const omitUndefined = <T>(value: T): T => {
  if (Array.isArray(value)) {
    return value.map(omitUndefined) as T;
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, entry]) => entry !== undefined)
        .map(([key, entry]) => [key, omitUndefined(entry)])
    ) as T;
  }
  return value;
};

export const parseTextToIntents = (
  text: string,
  context: ParseContext = {},
  resolveContextualClause?: (text: string, target: TargetRef | undefined, prior: readonly Intent[]) => ParseResult | undefined
): ParseResult => {
  const intents: Intent[] = [];
  const errors: string[] = [];
  const clarifications: string[] = [];
  const previousIntent = context.previousIntent;
  const previousIntentRemovedTarget = previousIntent?.domain === "structure" &&
    (previousIntent.intent.action === "duplicate_track" || previousIntent.intent.action === "remove_track");
  let previousTarget: TargetRef | undefined = previousIntentRemovedTarget
    ? undefined
    : targetForSelectedTrack(context, previousIntent ? targetFromIntent(previousIntent) : undefined);

  if ((text.match(/"/g)?.length ?? 0) % 2 !== 0) {
    return { intents: [], errors: ["Unclosed quotation mark"] };
  }
  const unquotedText = text.replace(/"[^"]*"/g, '""').trim();
  if (/\b(?:and|then|also)\s*[.!?;]*$/i.test(unquotedText) &&
      !/^(?:\s|[;.!?]|\band\b|\bthen\b|\balso\b)*$/i.test(unquotedText)) {
    return { intents: [], errors: ["Incomplete command after conjunction"] };
  }
  let implicitBlocked = previousIntentRemovedTarget;
  let nonTrackObject = false;
  let loadedDevice = false;
  const projectedContext: ParseContext = {
    ...context,
    tracks: context.tracks?.map((track) => ({ ...track })),
  };
  const clauses = splitClauses(text);
  for (const clause of clauses) {
    const normalizedClause = normalizeClause(clause.raw);
    if (nonTrackObject && (
      /^(?:select|delete|remove|duplicate|rename|name|mute|unmute|solo|unsolo|arm|disarm)\s+(?:it|that|this)\b/i.test(normalizedClause.raw) ||
      /^(?:increase|decrease|raise|lower|reduce|set|turn)\s+.+?\s+(?:by|to)\s+-?\d/i.test(normalizedClause.raw) &&
        !/\b(?:on|in|with|of)\b/i.test(normalizedClause.raw)
    )) {
      clarifications.push("The result of the previous action cannot be identified safely before execution.");
      continue;
    }
    if (loadedDevice && /^(?:increase|decrease|raise|lower|reduce|turn|set)\s+/i.test(normalizedClause.raw) &&
      !/^(?:set\s+)?(?:tempo|bpm|time\s+signature)\b/i.test(normalizedClause.raw)) {
      clarifications.push("The device must be identified after Live synchronizes.");
      continue;
    }
    const clauseContext = implicitBlocked
      ? { ...projectedContext, selectedTrack: null, selectedDevice: null } : projectedContext;
    let parsed: Intent | null = null;
    if (!implicitBlocked && clauses.length > 1 && resolveContextualClause) {
      const contextual = resolveContextualClause(clause.raw, previousTarget, intents);
      if (contextual?.errors?.length || contextual?.clarifications?.length) {
        errors.push(...(contextual.errors ?? []));
        clarifications.push(...(contextual.clarifications ?? []));
        continue;
      }
      if (contextual?.intents.length === 1) parsed = contextual.intents[0];
    }
    parsed ??= parseClause(normalizedClause, clauseContext, previousTarget);
    if (!parsed) {
      const clarification = implicitBlocked && /\b(?:it|that|this|copy)\b/i.test(normalizedClause.raw)
        ? "The result of the previous action cannot be identified safely before execution."
        : clarificationFor(normalizedClause, clauseContext);
      if (clarification) clarifications.push(clarification);
      else errors.push(`Unrecognized intent: "${clause.raw.trim()}"`);
      continue;
    }

    const validation = IntentSchema.safeParse(parsed);
    if (!validation.success) {
      errors.push(`Invalid intent from clause: "${clause.raw.trim()}"`);
      continue;
    }

    const target = targetFromIntent(parsed);
    if (target?.track_name && parseTrackIndex(target.track_name) && intents.some((intent) =>
      intent.domain === "structure" &&
      ["create_track", "duplicate_track", "remove_track"].includes(intent.intent.action))) {
      clarifications.push("Track positions may change after the previous action. Specify a track name.");
      continue;
    }
    intents.push(omitUndefined(validation.data));
    if (parsed.domain === "structure" && "target" in parsed.intent) {
      const track = resolveContextTrack(parsed.intent.target, projectedContext);
      if (track) {
        const action = parsed.intent.action;
        if (action === "mute" || action === "unmute") track.mute = action === "mute";
        if (action === "solo" || action === "unsolo") track.solo = action === "solo";
        if (action === "arm_track" || action === "disarm_track") track.arm = action === "arm_track";
      }
    }
    const createdRole = parsed.domain === "structure" && parsed.intent.action === "create_track"
      ? parsed.intent.role : undefined;
    const roleMatch = createdRole && context.tracks ? matchContextTrack(createdRole, context) : undefined;
    if (parsed.domain === "structure") {
      nonTrackObject = ["load_device", "select_device", "rename_device", "delete_device",
        "select_clip", "rename_clip", "delete_clip", "duplicate_clip",
        "select_scene", "rename_scene", "delete_scene", "duplicate_scene"].includes(parsed.intent.action);
      loadedDevice = parsed.intent.action === "load_device";
    } else if (parsed.domain === "performance" || parsed.domain === "parameters") {
      nonTrackObject = true;
    }
    if (parsed.domain === "structure" &&
        (parsed.intent.action === "duplicate_track" || parsed.intent.action === "remove_track" ||
          (parsed.intent.action === "create_track" &&
            (!createdRole || !context.tracks || !!roleMatch?.ambiguous || !!roleMatch?.name)))) {
      previousTarget = undefined;
      implicitBlocked = true;
    } else if (parsed.domain === "structure" && parsed.intent.action === "rename_track") {
      const existing = matchContextTrack(parsed.intent.name, context);
      implicitBlocked = existing.ambiguous || !!existing.name;
      previousTarget = implicitBlocked ? undefined : { track_name: parsed.intent.name };
    } else {
      const target = targetFromIntent(parsed);
      if (target) {
        previousTarget = target;
        implicitBlocked = false;
      }
    }
  }

  const result: ParseResult = {
    intents: errors.length || clarifications.length ? [] : intents,
    errors: errors.length ? errors : undefined,
    ...(clarifications.length ? { clarifications } : {})
  };
  return result;
};

export const supportedDomains: Domain[] = [
  "transport",
  "structure",
  "music",
  "harmony",
  "rhythm",
  "performance",
  "analysis",
  "pitch",
  "duration",
  "dynamics",
  "articulation",
  "instrumentation",
  "time_point",
  "timbre",
  "parameters"
];
