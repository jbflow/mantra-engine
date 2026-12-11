import { type PitchClass, type Role, type TargetRef } from "musical-intent-protocol";
import { type Clause, parseNumberWords } from "./clauses.js";
import { type ParseContext, type ParseContextTrack } from "../parseTypes.js";
import { numberWords, roleDetailValues, roleValues } from "./vocabulary.js";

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

export const matchContextTrack = (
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

export const findContextName = (name: string, candidates: readonly string[]): string | undefined => {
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

export const parseTarget = (clause: Clause, context: ParseContext = {}): TargetRef | undefined => {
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

export const parseNumber = (value?: string): number | undefined => {
  if (!value) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
};

export const parseTrackReference = (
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

export const normalizePitchClass = (value?: string): PitchClass | undefined => {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  const letter = trimmed[0].toUpperCase();
  const accidental = trimmed.slice(1, 2);
  if (accidental === "#") return `${letter}#` as PitchClass;
  if (accidental === "b" || accidental === "B") return `${letter}b` as PitchClass;
  return letter as PitchClass;
};

export const parseTrackIndex = (value?: string): string | undefined => {
  if (!value) return undefined;
  const normalized = value.trim().toLowerCase().replace(/-/g, " ");
  const numeric = Number(normalized);
  if (Number.isInteger(numeric) && numeric > 0) return String(numeric);
  if (normalized in numberWords && numberWords[normalized] > 0) return String(numberWords[normalized]);
  const spoken = parseNumberWords(normalized);
  if (spoken !== undefined && spoken > 0) return String(spoken);
  return undefined;
};

export const targetForSelectedTrack = (context: ParseContext, previousTarget?: TargetRef): TargetRef | undefined =>
  previousTarget ?? (context.selectedTrack ? { track_name: context.selectedTrack } : undefined);

export const resolveContextTrack = (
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

export const findContextDevice = (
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
