import { IntentSchema, type Intent } from "musical-intent-protocol";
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
  name.trim().toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ");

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
  const phrase = text.trim().replace(/^actually,?\s+/i, "");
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
  const name = normalized(explicit?.[2] ?? match?.[2] ?? match?.[4] ?? "");
  if (!name || /\b(?:on|in|by|to|with|of)\b/.test(name)) return undefined;
  if (/^(?:tempo|bpm|time signature|loop|record|playback|key|scale|groove)$/.test(name)) return undefined;
  const track = snapshot.entities.find((entity) => entity.id === snapshot.selected_track_id && entity.type === "track");
  if (!track) return { intents: [], clarifications: ["Which track should I adjust?"] };
  if (snapshot.entities.filter((entity) =>
    entity.type === "track" && normalized(entity.name) === normalized(track.name)).length !== 1) {
    return { intents: [], clarifications: ["Which track should I adjust?"] };
  }
  const devices = snapshot.entities.filter((entity) =>
    entity.type === "device" && belongsToTrack(entity, track.id, snapshot));
  const parameters = snapshot.entities.filter((entity) => entity.type === "parameter" &&
    devices.some((device) => device.id === entity.parent_id));
  const exact = parameters.filter((entity) => normalized(entity.name) === name);
  const candidates = exact.length ? exact : parameters.filter((entity) => normalized(entity.name).includes(name));
  const mixer = candidates.filter((entity) => devices.some((device) =>
    device.id === entity.parent_id && device.kind === "mixer"));
  const selected = candidates.filter((entity) => entity.parent_id === snapshot.selected_device_id);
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
  const display = parameter.display_value;
  const inferredAmount = typeof display === "number" && Number.isFinite(display) && display !== 0 &&
    parameter.is_quantized === false ? Number((Math.abs(display) * 0.05).toPrecision(6)) : undefined;
  if (!explicit && (!inferredAmount || !Number.isFinite(inferredAmount))) {
    return { intents: [], clarifications: ["How much should I adjust it by?"] };
  }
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
    },
  };
  const parsed = IntentSchema.safeParse(candidate);
  return parsed.success ? { intents: [parsed.data] } : { intents: [], errors: ["Invalid parameter adjustment."] };
};

export const contextualLaunch = (text: string, snapshot: MusicalContextSnapshot): ParseResult | undefined => {
  const phrase = text.trim();
  if (/^(?:launch|fire|trigger)\s+(?:the\s+)?(?:selected\s+|current\s+)?scene[.!?]?$/i.test(phrase)) {
    const scene = snapshot.entities.find((entity) =>
      entity.type === "scene" && entity.id === snapshot.selected_scene_id);
    if (!scene) return { intents: [], clarifications: ["Which scene should I launch?"] };
    const parsed = IntentSchema.safeParse({
      domain: "performance",
      intent: { action: "trigger_scene", scene_name: String(scene.index + 1) },
    });
    return parsed.success ? { intents: [parsed.data] } : { intents: [], errors: ["Invalid scene target."] };
  }
  if (!/^(?:launch|fire|trigger)\s+(?:the\s+)?(?:(?:selected|current)\s+)?(?:clip|it|that)[.!?]?$/i.test(phrase)) {
    return undefined;
  }
  const clip = snapshot.entities.find((entity) => entity.type === "clip" && entity.id === snapshot.selected_clip_id);
  const slot = snapshot.entities.find((entity) => entity.type === "clip_slot" && entity.id === clip?.parent_id);
  const track = slot && trackForEntity(slot.parent_id, snapshot);
  if (!clip || !slot || !track || !snapshot.visible_track_ids?.includes(track.id) ||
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
