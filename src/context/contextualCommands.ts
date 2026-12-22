import { type Intent } from "musical-intent-protocol";
import type { TargetRef } from "musical-intent-protocol";
import { IntentSchema } from "../validation/mipSchemas.js";
import type {
  MusicalContextSnapshot,
  MusicalObjectEntity,
} from "./lastMusicalObject.js";

type ParameterIntent = Extract<Intent, { domain: "parameters" }>;

export type ParameterFocus = {
  session: string;
  track: string;
  device: string;
  parameter: string;
  intent: ParameterIntent;
};

type ParseResult = { intents: Intent[]; errors?: string[]; clarifications?: string[] };

const normalized = (name: string): string =>
  name.trim().toLowerCase().replace(/[\/_-]+/g, " ").replace(/\s+/g, " ");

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

const nameMatches = (query: string, candidate: string): boolean => {
  const left = normalized(query);
  const right = normalized(candidate);
  if (left === right || right.includes(left) || left.includes(right)) return true;
  const aliases = new Map([
    ["cutoff", "frequency"],
    ["filter cutoff", "frequency"],
    ["dry wet", "dry wet"],
    ["drywear", "dry wet"],
    ["drywall", "dry wet"],
  ]);
  const aliased = aliases.get(left);
  if (aliased && (right === aliased || right.includes(aliased))) return true;
  if (Math.min(left.length, right.length) < 4) return false;
  return editDistance(left, right) / Math.max(left.length, right.length) <= 0.22;
};

export const belongsToTrack = (
  entity: MusicalObjectEntity,
  trackId: string,
  snapshot: MusicalContextSnapshot
): boolean => {
  let parentId = entity.parent_id;
  const seen = new Set<string>();
  while (parentId !== trackId && parentId !== snapshot.session_id) {
    if (seen.has(parentId)) return false;
    seen.add(parentId);
    const ancestor = snapshot.entities.find((candidate) => candidate.id === parentId);
    if (!ancestor || ancestor.type === "track") return false;
    parentId = ancestor.parent_id;
  }
  return parentId === trackId;
};

const findParameter = (intent: ParameterIntent, snapshot: MusicalContextSnapshot): ParameterFocus | undefined => {
  const target = intent.intent.target;
  const tracks = snapshot.entities.filter((entity) => entity.type === "track");
  const track = target.track_id
    ? tracks.find((entity) => entity.id === target.track_id)
    : target.index !== undefined
      ? tracks.find((entity) => entity.index === target.index && entity.kind !== "return" && entity.kind !== "master")
      : tracks.find((entity) => normalized(entity.name) === normalized(target.track_name ?? ""));
  if (!track || (target.track_name && tracks.filter((entity) =>
    normalized(entity.name) === normalized(track.name)).length !== 1)) return undefined;
  const devices = snapshot.entities.filter((entity) =>
    entity.type === "device" && belongsToTrack(entity, track.id, snapshot));
  const device = target.device_index !== undefined
    ? devices.find((entity) => entity.parent_id === track.id && entity.index === target.device_index)
    : devices.find((entity) => normalized(entity.name) === normalized(target.device_name ?? "Mixer"));
  if (!device || (target.device_index === undefined && devices.filter((entity) =>
    normalized(entity.name) === normalized(device.name)).length !== 1)) return undefined;
  const parameters = snapshot.entities.filter((entity) =>
    entity.type === "parameter" && entity.parent_id === device.id);
  const parameter = target.parameter_index !== undefined
    ? parameters.find((entity) => entity.index === target.parameter_index)
    : parameters.find((entity) => normalized(entity.name) === normalized(target.parameter_name ?? ""));
  if (!parameter || (target.parameter_index === undefined && parameters.filter((entity) =>
    normalized(entity.name) === normalized(parameter.name)).length !== 1)) return undefined;
  return { session: snapshot.session_id, track: track.id, device: device.id, parameter: parameter.id, intent };
};

export const parameterFocusFor = (
  intent: Intent,
  snapshot: MusicalContextSnapshot
): ParameterFocus | undefined => intent.domain === "parameters" ? findParameter(intent, snapshot) : undefined;

const validFocus = (focus: ParameterFocus, snapshot: MusicalContextSnapshot): boolean => {
  const current = findParameter(focus.intent, snapshot);
  return !!current && current.session === focus.session && current.track === focus.track &&
    current.device === focus.device && current.parameter === focus.parameter;
};

const trackForEntity = (entityId: string, snapshot: MusicalContextSnapshot): MusicalObjectEntity | undefined => {
  let entity = snapshot.entities.find((candidate) => candidate.id === entityId);
  const seen = new Set<string>();
  while (entity && entity.type !== "track" && entity.parent_id !== snapshot.session_id) {
    if (seen.has(entity.id)) return undefined;
    seen.add(entity.id);
    entity = snapshot.entities.find((candidate) => candidate.id === entity?.parent_id);
  }
  return entity?.type === "track" ? entity : undefined;
};

export const contextualParameterCommand = (
  text: string,
  snapshot: MusicalContextSnapshot,
  previous?: ParameterFocus
): ParseResult | undefined => {
  const phrase = text.trim().replace(/^actually,?\s+/i, "")
    .replace(/^turn\s+(up|down)\s+(?:the\s+)?(.+)$/i, "turn $2 $1");
  const repeat = /^(?:a\s+bit\s+)?more[.!?]?$/i.test(phrase);
  const pronoun = phrase.match(/^(?:turn|move)\s+(?:it|that)\s+(up|down)(?:\s+a\s+bit)?[.!?]?$/i);
  if (repeat || pronoun) {
    if (!previous || !validFocus(previous, snapshot) || previous.intent.intent.action === "set") {
      return { intents: [], clarifications: ["Which parameter should I adjust, and by how much?"] };
    }
    const action = pronoun ? (pronoun[1].toLowerCase() === "up" ? "increase" : "decrease")
      : previous.intent.intent.action;
    const candidate: Intent = { domain: "parameters", intent: { ...previous.intent.intent, action } };
    const parsed = IntentSchema.safeParse(candidate);
    return parsed.success ? { intents: [parsed.data] } : { intents: [], errors: ["Invalid parameter adjustment."] };
  }

  const explicit = phrase.match(
    /^(increase|decrease|raise|lower|reduce|set)\s+(?:the\s+)?(.+?)\s+(by|to)\s+(-?\d+(?:\.\d+)?)\s*(db|decibels?|hz|hertz|ms|milliseconds?|%|percent(?:age)?)?[.!?]?$/i
  );
  const match = phrase.match(
    /^(?:(increase|decrease|raise|lower|reduce)\s+(?:the\s+)?(.+?)|(turn|bring|open)\s+(?:the\s+)?(.+?)\s+(up|down))(?:\s+a\s+bit)?[.!?]?$/i
  );
  if (!match && !explicit) return undefined;
  if (explicit && ((explicit[1].toLowerCase() === "set") !== (explicit[3].toLowerCase() === "to") ||
    (explicit[1].toLowerCase() !== "set" && Number(explicit[4]) <= 0))) return undefined;
  const rawName = explicit?.[2] ?? match?.[2] ?? match?.[4] ?? "";
  const relationship = rawName.match(/^(.*?)\s+(?:of|on|in|with)\s+(.+)$/i);
  const name = normalized(relationship?.[1] ?? rawName);
  const location = normalized(relationship?.[2] ?? "");
  if (!name || /\b(?:by|to)\b/.test(name)) return undefined;
  if (/^(?:tempo|bpm|time signature|loop|record|playback|key|scale|groove)$/.test(name)) return undefined;
  const allTracks = snapshot.entities.filter((entity) => entity.type === "track");
  const contextualTracks = location
    ? allTracks.filter((entity) => location.includes(normalized(entity.name)))
    : [];
  const track = contextualTracks.length === 1
    ? contextualTracks[0]
    : snapshot.entities.find((entity) => entity.id === snapshot.selected_track_id && entity.type === "track");
  if (!track) return relationship ? undefined : { intents: [], clarifications: ["Which track should I adjust?"] };
  if (snapshot.entities.filter((entity) =>
    entity.type === "track" && normalized(entity.name) === normalized(track.name)).length !== 1) {
    return { intents: [], clarifications: ["Which track should I adjust?"] };
  }
  const devices = snapshot.entities.filter((entity) =>
    entity.type === "device" && belongsToTrack(entity, track.id, snapshot));
  const locationDevices = location
    ? devices.filter((entity) =>
      location.includes(normalized(entity.name)) ||
      normalized(entity.name).includes(location) ||
      nameMatches(location, entity.name))
    : [];
  const parameters = snapshot.entities.filter((entity) => entity.type === "parameter" &&
    (locationDevices.length === 1 ? entity.parent_id === locationDevices[0].id
      : devices.some((device) => device.id === entity.parent_id)));
  const exact = parameters.filter((entity) => normalized(entity.name) === name);
  let candidates = exact.length ? exact : parameters.filter((entity) => nameMatches(name, entity.name));
  const deviceMatches = devices.filter((entity) => nameMatches(name, entity.name));
  if (!candidates.length && deviceMatches.length === 1) {
    const deviceId = deviceMatches[0].id;
    candidates = parameters.filter((entity) => entity.parent_id === deviceId &&
      nameMatches("dry wet", entity.name));
  }
  const mixer = candidates.filter((entity) => devices.some((device) =>
    device.id === entity.parent_id && device.kind === "mixer"));
  const selected = candidates.filter((entity) =>
    entity.parent_id === (locationDevices.length === 1
      ? locationDevices[0].id
      : snapshot.selected_device_id));
  const choices = /^(?:volume|pan|panning|send(?:\s+\d+)?)$/.test(name) && mixer.length
    ? mixer : selected.length ? selected : candidates;
  if (!choices.length) {
    return parameters.length ? { intents: [], clarifications: [`Which ${name} parameter should I adjust?`] } : undefined;
  }
  if (choices.length !== 1) return { intents: [], clarifications: [`Which ${name} parameter should I adjust?`] };
  const parameter = choices[0];
  const device = devices.find((entity) => entity.id === parameter.parent_id);
  if (!device) return undefined;
  if (device.parent_id !== track.id && (normalized(device.name) === "mixer" ||
    devices.filter((entity) => normalized(entity.name) === normalized(device.name)).length !== 1)) {
    return { intents: [], clarifications: ["Which device should I adjust?"] };
  }
  const inferredAmount = 10;
  const verb = (explicit?.[1] ?? match?.[1] ?? match?.[5] ?? "").toLowerCase();
  const action = verb === "set" ? "set" : /^(?:increase|raise|up)$/.test(verb) ? "increase" : "decrease";
  const rawUnit = explicit?.[5]?.toLowerCase();
  const unit = rawUnit ? /^(?:db|decibels?)$/.test(rawUnit) ? "db"
    : /^(?:hz|hertz)$/.test(rawUnit) ? "hz"
      : /^(?:ms|milliseconds?)$/.test(rawUnit) ? "ms" : "%" : undefined;
  const target = {
    track_name: track.name,
    ...(device.kind === "mixer" ? {} : device.parent_id === track.id
      ? { device_index: device.index } : { device_name: device.name }),
    parameter_index: parameter.index,
  };
  const candidate: Intent = {
    domain: "parameters",
    intent: {
      action,
      target,
      amount: explicit ? Number(explicit[4]) : inferredAmount!,
      ...(unit ? { unit } : {}),
      ...(!explicit ? { relative_steps: true } : {}),
    },
  };
  const parsed = IntentSchema.safeParse(candidate);
  return parsed.success ? { intents: [parsed.data] } : { intents: [], errors: ["Invalid parameter adjustment."] };
};

export const contextualLaunch = (text: string, snapshot: MusicalContextSnapshot): ParseResult | undefined => {
  const phrase = text.trim();
  if (/^(?:launch|fire|trigger)\s+(?:the\s+)?(?:(?:selected|current)\s+)?(?:scene|that\s+scene|this\s+scene)[.!?]?$/i.test(phrase)) {
    const scene = snapshot.entities.find((entity) =>
      entity.type === "scene" && entity.id === snapshot.selected_scene_id);
    if (!scene) return { intents: [], clarifications: ["Which scene should I launch?"] };
    const parsed = IntentSchema.safeParse({
      domain: "performance",
      intent: { action: "trigger_scene", scene_name: String(scene.index + 1) },
    });
    return parsed.success ? { intents: [parsed.data] } : { intents: [], errors: ["Invalid scene target."] };
  }
  const numberedSlot = phrase.match(
    /^(?:launch|fire|trigger)\s+(?:the\s+)?(?:clip\s+)?slot\s+(\d+)[.!?]?$/i
  );
  if (numberedSlot) {
    const track = snapshot.entities.find((entity) =>
      entity.type === "track" && entity.id === snapshot.selected_track_id);
    const slot = snapshot.entities.find((entity) =>
      entity.type === "clip_slot" && entity.parent_id === track?.id &&
      entity.index === Number(numberedSlot[1]) - 1);
    if (!track || !slot) return { intents: [], clarifications: ["Which clip slot should I launch?"] };
    const parsed = IntentSchema.safeParse({
      domain: "performance",
      intent: {
        action: "trigger_clip",
        target: { track_name: track.name },
        clip_name: numberedSlot[1],
      },
    });
    return parsed.success ? { intents: [parsed.data] } : { intents: [], errors: ["Invalid clip target."] };
  }
  if (!/^(?:launch|fire|trigger)\s+(?:the\s+)?(?:(?:selected|current)\s+)?(?:clip|clip\s+slot|that\s+clip(?:\s+slot)?|it|that)[.!?]?$/i.test(phrase)) {
    return undefined;
  }
  const clip = snapshot.entities.find((entity) => entity.type === "clip" && entity.id === snapshot.selected_clip_id);
  const slot = snapshot.entities.find((entity) =>
    entity.type === "clip_slot" &&
    (entity.id === clip?.parent_id || entity.id === snapshot.selected_clip_slot_id));
  const track = slot && trackForEntity(slot.parent_id, snapshot);
  if (!slot || !track || !snapshot.visible_track_ids?.includes(track.id) ||
      snapshot.entities.filter((entity) => entity.type === "track" &&
        entity.name.trim().toLowerCase() === track.name.trim().toLowerCase()).length !== 1) {
    return { intents: [], clarifications: ["Which session clip should I launch?"] };
  }
  const parsed = IntentSchema.safeParse({
    domain: "performance",
    intent: {
      action: "trigger_clip",
      target: { track_name: track.name },
      clip_name: String(slot.index + 1),
    },
  });
  return parsed.success ? { intents: [parsed.data] } : { intents: [], errors: ["Invalid clip target."] };
};

export const selectedClipTarget = (snapshot: MusicalContextSnapshot): TargetRef | undefined => {
  const clip = snapshot.entities.find((entity) =>
    entity.type === "clip" && entity.id === snapshot.selected_clip_id);
  const track = clip ? trackForEntity(clip.id, snapshot) : undefined;
  if (!clip || !track) return undefined;
  return { track_name: track.name, clip_name: clip.name };
};

export const contextualClipCommand = (
  text: string,
  snapshot: MusicalContextSnapshot
): ParseResult | undefined => {
  const phrase = text.trim();
  const target = selectedClipTarget(snapshot);
  const object = /^(?:it|that|this|(?:that|this|the)\s+clip|the\s+(?:selected|current)\s+clip|(?:selected|current)\s+clip|clip)$/i;
  const direct = phrase.match(/^(select|delete|remove|duplicate)\s+(.+?)[.!?]?$/i);
  const rename = phrase.match(/^rename\s+(.+?)\s+to\s+(.+?)[.!?]?$/i);
  if (!direct && !rename) return undefined;
  if (direct && !object.test(direct[2].trim())) return undefined;
  if (rename && !object.test(rename[1].trim())) return undefined;
  if (!target) return { intents: [], clarifications: ["Which clip should I use?"] };
  const verb = direct?.[1].toLowerCase();
  const action = rename
    ? "rename_clip"
    : verb === "select"
      ? "select_clip"
      : verb === "duplicate"
        ? "duplicate_clip"
        : "delete_clip";
  const candidate: Intent = {
    domain: "structure",
    intent: {
      action,
      target,
      ...(rename ? { name: rename[2].trim().replace(/^["']|["']$/g, "") } : {}),
    },
  } as Intent;
  const parsed = IntentSchema.safeParse(candidate);
  return parsed.success ? { intents: [parsed.data] } : { intents: [], errors: ["Invalid clip action."] };
};

export const contextualMidiCommand = (
  text: string,
  snapshot: MusicalContextSnapshot
): ParseResult | undefined => {
  const phrase = text.trim();
  const transpose = phrase.match(
    /^(?:move|transpose)\s+(?:these\s+|the\s+selected\s+|selected\s+)?midi\s+notes?\s+(?:up|down)(?:\s+by\s+(-?\d+)(?:\s+semitones?)?)?[.!?]?$/i
  );
  if (!transpose) return undefined;
  const target = selectedClipTarget(snapshot);
  if (!target) return { intents: [], clarifications: ["Which MIDI clip should I edit?"] };
  const clip = snapshot.entities.find((entity) =>
    entity.type === "clip" && entity.id === snapshot.selected_clip_id);
  if (clip?.selected_note_ids && clip.selected_note_ids.length === 0) {
    return { intents: [], clarifications: ["Which MIDI notes are selected in the clip?"] };
  }
  const isDown = /\s+down(?:\s|$)/i.test(phrase);
  const candidate: Intent = {
    domain: "music",
    intent: {
      action: "edit_notes",
      target,
      selection: clip?.selected_note_ids ? { note_ids: [...clip.selected_note_ids] } : {},
      operation: {
        type: "transpose",
        semitones: (Number(transpose[1] ?? 1) || 1) * (isDown ? -1 : 1),
      },
    },
  };
  const parsed = IntentSchema.safeParse(candidate);
  return parsed.success ? { intents: [parsed.data] } : { intents: [], errors: ["Invalid MIDI note operation."] };
};

export const contextualSceneCommand = (
  text: string,
  snapshot: MusicalContextSnapshot
): ParseResult | undefined => {
  const phrase = text.trim();
  const object = /^(?:it|that|this|(?:that|this|the)\s+scene|the\s+(?:selected|current)\s+scene|(?:selected|current)\s+scene|scene)$/i;
  const direct = phrase.match(/^(select|delete|remove|duplicate)\s+(.+?)[.!?]?$/i);
  const rename = phrase.match(/^rename\s+(.+?)\s+to\s+(.+?)[.!?]?$/i);
  if ((!direct || !object.test(direct[2].trim())) && (!rename || !object.test(rename[1].trim()))) {
    return undefined;
  }
  const scene = snapshot.entities.find((entity) =>
    entity.type === "scene" && entity.id === snapshot.selected_scene_id);
  if (!scene) return { intents: [], clarifications: ["Which scene should I use?"] };
  const action = rename ? "rename_scene"
    : direct?.[1].toLowerCase() === "select" ? "select_scene"
      : direct?.[1].toLowerCase() === "duplicate" ? "duplicate_scene"
        : "delete_scene";
  const candidate = {
    domain: "structure",
    intent: {
      action,
      target: { scene_name: scene.name },
      ...(rename ? { name: rename[2].trim().replace(/^["']|["']$/g, "") } : {}),
    },
  };
  const parsed = IntentSchema.safeParse(candidate);
  return parsed.success ? { intents: [parsed.data] } : { intents: [], errors: ["Invalid scene action."] };
};
