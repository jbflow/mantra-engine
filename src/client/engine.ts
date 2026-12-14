import type { Intent, TargetRef } from "musical-intent-protocol";
import {
  belongsToTrack,
  contextualClipCommand,
  contextualLaunch,
  contextualMidiCommand,
  contextualSceneCommand,
  contextualParameterCommand,
  parameterFocusFor,
  type ParameterFocus,
} from "../context/contextualCommands.js";
import {
  LastMusicalObject,
  type LastMusicalObjectValue,
  type MusicalContextSnapshot,
  type MusicalObjectEntity,
} from "../context/lastMusicalObject.js";
import { parseTextToIntents, splitClauses, type ParseContext, type ParseResult } from "../nlp/parser/intentParser.js";
import { interpretRecognition, type RecognitionInput, type RecognitionResult } from "../nlp/recognition/recognition.js";

type PendingObject = {
  intent: Intent;
  sessionId: string;
  existingIds: Set<string>;
  name?: string;
};

const normalize = (value: string): string =>
  value.trim().toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ");

const contextDependentCommand = /^(?:(?:a\s+bit\s+)?more|(?:turn|move)\s+(?:it|that)\s+(?:up|down)|(?:delete|remove|duplicate|rename|mute|unmute|un-mute|solo|unsolo|un-solo|arm|disarm|select)\s+(?:it|that|this)|(?:launch|fire|trigger)\s+(?:the\s+)?(?:(?:selected|current)\s+)?(?:it|that|clip|scene))[.!?]?$/i;

const targetOf = (intent: Intent): TargetRef | undefined =>
  "target" in intent.intent ? intent.intent.target : undefined;

const findTrack = (target: TargetRef, snapshot: MusicalContextSnapshot): MusicalObjectEntity | undefined => {
  const tracks = snapshot.entities.filter((entity) => entity.type === "track");
  if ("track_id" in target && target.track_id) {
    return tracks.find((entity) => entity.id === target.track_id);
  }
  if ("index" in target && target.index !== undefined) {
    return tracks.find((entity) => entity.index === target.index);
  }
  if (target.track_name) {
    const index = Number(target.track_name);
    if (Number.isInteger(index) && index > 0) {
      const visibleId = snapshot.visible_track_ids?.[index - 1];
      return tracks.find((entity) => entity.id === visibleId);
    }
    const matches = tracks.filter((entity) => normalize(entity.name) === normalize(target.track_name!));
    if (matches.length === 1) return matches[0];
  }
  const role = target.role ?? target.role_category ?? target.role_detail;
  if (!role) return undefined;
  const matches = tracks.filter((entity) =>
    normalize(entity.name).includes(normalize(role)));
  return matches.length === 1 ? matches[0] : undefined;
};

const findDevice = (
  target: TargetRef,
  track: MusicalObjectEntity,
  snapshot: MusicalContextSnapshot,
  deviceName?: string
): MusicalObjectEntity | undefined => {
  const targetWithDevice = target as TargetRef & { device_name?: string; device_index?: number };
  const name = deviceName ?? targetWithDevice.device_name;
  const devices = snapshot.entities.filter((entity) =>
    entity.type === "device" && belongsToTrack(entity, track.id, snapshot));
  if (targetWithDevice.device_index !== undefined) {
    const indexed = devices.filter((entity) =>
      entity.parent_id === track.id && entity.index === targetWithDevice.device_index);
    return indexed.length === 1 ? indexed[0] : undefined;
  }
  if (!name) return undefined;
  const matches = devices.filter((entity) => normalize(entity.name) === normalize(name));
  return matches.length === 1 ? matches[0] : undefined;
};

const resolveTargetEntity = (intent: Intent, snapshot: MusicalContextSnapshot): MusicalObjectEntity | undefined => {
  if (intent.domain === "parameters") {
    const focus = parameterFocusFor(intent, snapshot);
    return focus ? snapshot.entities.find((entity) => entity.id === focus.parameter) : undefined;
  }
  if (intent.domain === "structure" && (
      intent.intent.action === "select_scene" ||
      intent.intent.action === "rename_scene" ||
      intent.intent.action === "delete_scene" ||
      intent.intent.action === "duplicate_scene" ||
      intent.intent.action === "move_scene")) {
    const sceneName = normalize(intent.intent.target.scene_name ?? "");
    const matches = snapshot.entities.filter((entity) =>
      entity.type === "scene" && normalize(entity.name) === sceneName);
    return matches.length === 1 ? matches[0] : undefined;
  }
  if (intent.domain === "performance" && intent.intent.action === "trigger_scene") {
    const sceneId = targetOf(intent)?.scene_id;
    if (sceneId) return snapshot.entities.find((entity) => entity.type === "scene" && entity.id === sceneId);
    const sceneName = normalize(intent.intent.scene_name);
    const index = Number(sceneName);
    const scenes = snapshot.entities.filter((entity) => entity.type === "scene");
    const matches = Number.isInteger(index) && index > 0
      ? scenes.filter((entity) => entity.index === index - 1)
      : scenes.filter((entity) => normalize(entity.name) === sceneName);
    return matches.length === 1 ? matches[0] : undefined;
  }
  if (intent.domain === "performance" && intent.intent.action === "trigger_clip") {
    const target = intent.intent.target;
    if (target.clip_id) return snapshot.entities.find((entity) => entity.type === "clip" && entity.id === target.clip_id);
    const track = findTrack(target, snapshot);
    if (!track) return undefined;
    const slots = snapshot.entities.filter((entity) =>
      entity.type === "clip_slot" && entity.parent_id === track.id);
    const clipName = normalize(intent.intent.clip_name);
    const slotIndex = Number(clipName);
    const clips = snapshot.entities.filter((entity) => entity.type === "clip" &&
      slots.some((slot) => slot.id === entity.parent_id));
    const matches = Number.isInteger(slotIndex) && slotIndex > 0
      ? clips.filter((clip) => slots.find((slot) => slot.id === clip.parent_id)?.index === slotIndex - 1)
      : clips.filter((clip) => normalize(clip.name) === clipName);
    return matches.length === 1 ? matches[0] : undefined;
  }

  const target = targetOf(intent);
  if (!target) return undefined;
  if (target.clip_id) {
    return snapshot.entities.find((entity) => entity.type === "clip" && entity.id === target.clip_id);
  }
  if (intent.domain === "structure" && (
      intent.intent.action === "select_clip" ||
      intent.intent.action === "rename_clip" ||
      intent.intent.action === "delete_clip" ||
      intent.intent.action === "duplicate_clip" ||
      intent.intent.action === "move_clip" ||
      intent.intent.action === "set_clip_properties")) {
    const track = findTrack(target, snapshot);
    const clipName = normalize(intent.intent.target.clip_name ?? "");
    const matches = snapshot.entities.filter((entity) => entity.type === "clip" &&
      normalize(entity.name) === clipName &&
      trackForEntity(entity.id, snapshot)?.id === track?.id);
    return matches.length === 1 ? matches[0] : undefined;
  }
  if (target.scene_id) {
    return snapshot.entities.find((entity) => entity.type === "scene" && entity.id === target.scene_id);
  }
  const track = findTrack(target, snapshot);
  if (!track) return undefined;
  if (intent.domain === "structure") {
    const action = intent.intent.action;
    if (action === "select_device" || action === "rename_device" || action === "delete_device" ||
      action === "duplicate_device" || action === "move_device") {
      return findDevice(target, track, snapshot, intent.intent.device_name);
    }
  }
  if (intent.domain === "structure" && intent.intent.action === "load_device") return track;
  return track;
};

const trackForEntity = (
  entityId: string,
  snapshot: MusicalContextSnapshot
): MusicalObjectEntity | undefined => {
  let entity = snapshot.entities.find((candidate) => candidate.id === entityId);
  const seen = new Set<string>();
  while (entity && entity.type !== "track" && entity.parent_id !== snapshot.session_id) {
    if (seen.has(entity.id)) return undefined;
    seen.add(entity.id);
    const parentId = entity.parent_id;
    entity = snapshot.entities.find((candidate) => candidate.id === parentId);
  }
  return entity?.type === "track" ? entity : undefined;
};

const deviceForEntity = (
  entityId: string,
  snapshot: MusicalContextSnapshot
): MusicalObjectEntity | undefined => {
  let entity = snapshot.entities.find((candidate) => candidate.id === entityId);
  const seen = new Set<string>();
  while (entity && entity.type !== "device" && entity.parent_id !== snapshot.session_id) {
    if (seen.has(entity.id)) return undefined;
    seen.add(entity.id);
    const parentId = entity.parent_id;
    entity = snapshot.entities.find((candidate) => candidate.id === parentId);
  }
  return entity?.type === "device" ? entity : undefined;
};

export class MantraEngine {
  private readonly lmo = new LastMusicalObject();
  private snapshot: MusicalContextSnapshot | null = null;
  private parameterFocus: ParameterFocus | undefined;
  private pendingObject: PendingObject | undefined;
  private revision = 0;
  private pendingExecutions = 0;

  get lastMusicalObject(): LastMusicalObjectValue | null {
    return this.lmo.current;
  }

  get contextRevision(): number {
    return this.revision;
  }

  parseRecognition(input: RecognitionInput): RecognitionResult {
    return interpretRecognition(input, (text) => this.parseText(text), (text, result) => {
      const snapshot = this.snapshot;
      if (!snapshot) return 0;
      const words = ` ${normalize(text).replace(/[^a-z0-9]+/g, " ")} `;
      const resolved = result.intents.flatMap((intent) => {
        const entity = resolveTargetEntity(intent, snapshot);
        return entity ? [entity] : [];
      });
      const names = new Set<string>();
      for (const entity of resolved) {
        let current: MusicalObjectEntity | undefined = entity;
        const seen = new Set<string>();
        while (current && !seen.has(current.id)) {
          seen.add(current.id);
          const name = normalize(current.name).replace(/[^a-z0-9]+/g, " ").trim();
          if (name.length >= 3 && words.includes(` ${name} `)) names.add(current.id);
          current = snapshot.entities.find((candidate) => candidate.id === current?.parent_id);
        }
      }
      return resolved.length * 2 + names.size;
    });
  }

  syncLiveState(snapshot: MusicalContextSnapshot | null): void {
    if (!snapshot) {
      this.snapshot = null;
      this.lmo.reset();
      this.parameterFocus = undefined;
      this.pendingObject = undefined;
      this.pendingExecutions = 0;
      this.revision++;
      return;
    }

    const priorId = this.lmo.current?.reference.entityId;
    const selectionChanged = this.lmo.synchronize(snapshot);
    if (selectionChanged) {
      this.parameterFocus = undefined;
      this.revision++;
    } else if (priorId && !this.lmo.current) {
      this.parameterFocus = undefined;
      this.revision++;
    }
    this.snapshot = snapshot;

    const pending = this.pendingObject;
    if (!pending) return;
    const selectedIsNew = this.lmo.current?.source === "selection" &&
      !pending.existingIds.has(this.lmo.current.reference.entityId);
    if (!selectionChanged || selectedIsNew) {
      const entity = this.resolvePendingObject(pending, snapshot);
      if (entity) {
        this.lmo.set(entity.id, snapshot, "execution");
        this.parameterFocus = undefined;
      }
    }
    this.pendingObject = undefined;
  }

  parseText(text: string, options: { targetOverride?: string } = {}): ParseResult {
    const snapshot = this.snapshot;
    if (!snapshot) return parseTextToIntents(text);

    const override = options.targetOverride ? this.lmo.resolve(options.targetOverride, snapshot) : null;
    const activeObject = override ?? this.lmo.current;
    const clauses = splitClauses(text);
    if ((this.pendingExecutions > 0 || this.pendingObject) &&
      clauses.some((clause) => contextDependentCommand.test(clause.raw.trim()))) {
      return { intents: [], clarifications: ["That action is still running. Please retry after Live synchronizes."] };
    }
    const contextualSnapshot = this.snapshotForOverride(snapshot, activeObject);
    const previousFocus = this.parameterFocus &&
      this.lmo.current?.reference.entityId === this.parameterFocus.parameter
      ? this.parameterFocus : undefined;
    const hasCorrectionPrefix = /^actually,?\s+/i.test(text.trim());
    const parameterResult = clauses.length <= 1 || hasCorrectionPrefix
      ? contextualParameterCommand(text, contextualSnapshot, previousFocus) : undefined;
    if (parameterResult) return parameterResult;
    const clipContext = activeObject?.reference.entityType === "clip" ||
      activeObject?.reference.entityType === "clip_slot" || /\bclip\b/i.test(text);
    if (clipContext && clauses.length <= 1) {
      const clipResult = contextualClipCommand(text, contextualSnapshot);
      if (clipResult) return clipResult;
    }
    const sceneContext = activeObject?.reference.entityType === "scene" || /\bscene\b/i.test(text);
    if (sceneContext && clauses.length <= 1) {
      const sceneResult = contextualSceneCommand(text, contextualSnapshot);
      if (sceneResult) return sceneResult;
    }
    const midiResult = clauses.length <= 1 ? contextualMidiCommand(text, contextualSnapshot) : undefined;
    if (midiResult) return midiResult;
    const launchResult = clauses.length <= 1 ? contextualLaunch(text, contextualSnapshot) : undefined;
    if (launchResult) return launchResult;

    const lmoTrackId = activeObject?.reference.entityType === "track"
      ? activeObject.reference.entityId
      : activeObject?.ancestors.find((ancestor) => ancestor.entityType === "track")?.entityId;
    const lmoTrackEntity = lmoTrackId
      ? contextualSnapshot.entities.find((entity) =>
        entity.type === "track" && entity.id === lmoTrackId)
      : undefined;
    const selectedTrack = contextualSnapshot.entities.find((entity) =>
      entity.type === "track" && entity.id === contextualSnapshot.selected_track_id &&
      (!contextualSnapshot.visible_track_ids ||
        contextualSnapshot.visible_track_ids.includes(entity.id)));
    const focusTrack = override ? trackForEntity(override.reference.entityId, contextualSnapshot)
      : lmoTrackEntity ?? selectedTrack;
    const uniqueFocusTrack = focusTrack && findTrack({ track_name: focusTrack.name }, contextualSnapshot);
    const objectPronoun = text.trim().match(
      /^(delete|remove|duplicate|rename|mute|unmute|un-mute|solo|unsolo|un-solo|arm|disarm|select)\s+(?:it|that|this)[.!?]?$/i
    );
    if (objectPronoun && (!focusTrack ||
      (["delete", "remove", "duplicate"].includes(objectPronoun[1].toLowerCase()) &&
        (activeObject?.reference.entityType !== "track" || activeObject.source !== "execution")))) {
      return { intents: [], clarifications: ["Which track or device should I use?"] };
    }

    const focusDevice = override
      ? deviceForEntity(override.reference.entityId, contextualSnapshot)
      : this.lmo.current?.reference.entityType === "device"
        ? contextualSnapshot.entities.find((entity) => entity.id === this.lmo.current?.reference.entityId)
        : contextualSnapshot.entities.find((entity) =>
          entity.type === "device" && entity.id === contextualSnapshot.selected_device_id);
    const implicitLoad = clauses.length <= 1 && /^(?:load|insert)\s+.+$/i.test(text.trim()) &&
      !/\b(?:on|onto|in|into|to)\b/i.test(text) && !!focusTrack;
    const input = implicitLoad ? `${text.trim()} on ${focusTrack.name}` : text;
    const previousIntent = uniqueFocusTrack && activeObject && !override
      ? { domain: "structure" as const, intent: { action: "mute" as const, target: { track_name: uniqueFocusTrack.name } } }
      : undefined;
    const parseContext: ParseContext = {
      tracks: contextualSnapshot.tracks,
      scenes: contextualSnapshot.scenes,
      selectedTrack: uniqueFocusTrack?.name ?? null,
      selectedDevice: focusDevice?.name ?? null,
      previousIntent,
    };
    const parsed = parseTextToIntents(input, parseContext, (clause, target, prior) => {
      const noPriorObject = prior.every((intent) => intent.domain === "transport");
      if (noPriorObject && activeObject && activeObject.reference.entityType !== "track") {
        const contextual = activeObject.reference.entityType === "scene"
          ? contextualSceneCommand(clause, contextualSnapshot)
          : activeObject.reference.entityType === "clip" || activeObject.reference.entityType === "clip_slot"
            ? contextualClipCommand(clause, contextualSnapshot) : undefined;
        if (contextual) return contextual;
        if (/^(?:delete|remove|duplicate)\s+(?:it|that|this)[.!?]?$/i.test(clause)) {
          return { intents: [], clarifications: ["Which track or device should I use?"] };
        }
      }
      if (noPriorObject) {
        const launch = contextualLaunch(clause, contextualSnapshot);
        if (launch) return launch;
      }
      if (!/^(?:increase|decrease|raise|lower|reduce|turn|bring|open)\b/i.test(clause) ||
        /\b(?:on|in|with|of|by|to)\b/i.test(clause)) return undefined;
      if (prior.some((intent) => intent.domain === "structure" &&
        ["create_track", "duplicate_track", "load_device", "rename_track", "delete_device"].includes(intent.intent.action))) {
        return { intents: [], clarifications: ["The device must be identified after Live synchronizes."] };
      }
      const track = target ? findTrack(target, contextualSnapshot) : focusTrack;
      if (!track) return undefined;
      const focused = {
        ...contextualSnapshot,
        selected_track_id: track.id,
        selected_device_id: track.id === focusTrack?.id ? contextualSnapshot.selected_device_id : null,
      };
      return contextualParameterCommand(clause, focused, prior.length ? undefined : previousFocus);
    });
    const invalidImplicitInstrument = parsed.intents.some((intent, index) => {
      if (intent.domain !== "structure" || intent.intent.action !== "load_device" ||
        intent.intent.kind !== "instrument") return false;
      const clause = clauses[index]?.raw ?? "";
      if (!/^(?:load|insert)\s+/i.test(clause) || /\b(?:on|onto|in|into|to)\b/i.test(clause)) return false;
      const track = findTrack(intent.intent.target, contextualSnapshot);
      return !!track?.kind && track.kind !== "midi";
    });
    if (invalidImplicitInstrument) {
      return { intents: [], clarifications: ["Which MIDI track should I load that instrument onto?"] };
    }
    return parsed;
  }

  recordExecution(
    intent: Intent,
    status: "ok" | "error",
    details?: unknown,
    contextRevision = this.revision
  ): void {
    if (this.pendingExecutions > 0) this.pendingExecutions--;
    if (status !== "ok" || contextRevision !== this.revision || !this.snapshot) return;
    const snapshot = this.snapshot;
    const body = intent.intent;
    const isCreatedObject = intent.domain === "structure" &&
      ["create_track", "duplicate_track", "load_device", "create_rack", "create_clip", "create_scene"].includes(body.action);

    if (isCreatedObject) {
      const detailsName = details && typeof details === "object" && "track_name" in details &&
        typeof details.track_name === "string" ? details.track_name
        : details && typeof details === "object" && "device_name" in details &&
          typeof details.device_name === "string" ? details.device_name : undefined;
      this.pendingObject = {
        intent,
        sessionId: snapshot.session_id,
        existingIds: new Set(snapshot.entities.map((entity) => entity.id)),
        ...(detailsName ? { name: detailsName } : {}),
      };
      return;
    }

    const entity = resolveTargetEntity(intent, snapshot);
    if (!entity) return;
    const deletesEntity = intent.domain === "structure" &&
      (intent.intent.action === "remove_track" || intent.intent.action === "delete_device" ||
        intent.intent.action === "delete_clip" || intent.intent.action === "delete_scene" ||
        intent.intent.action === "delete_chain");
    if (deletesEntity) {
      const current = this.lmo.current;
      const removesContext = current && (current.reference.entityId === entity.id ||
        current.ancestors.some((ancestor) => ancestor.entityId === entity.id));
      if (removesContext) {
        this.lmo.clear();
        this.parameterFocus = undefined;
        this.revision++;
        return;
      }
    }

    if (this.lmo.set(entity.id, snapshot, "execution")) {
      this.parameterFocus = parameterFocusFor(intent, snapshot);
    }
  }

  beginExecution(intents: readonly Intent[]): number {
    this.pendingExecutions += intents.length;
    return this.revision;
  }

  cancelPendingExecutions(intents: readonly Intent[]): void {
    this.pendingExecutions = Math.max(0, this.pendingExecutions - intents.length);
  }

  private snapshotForOverride(
    snapshot: MusicalContextSnapshot,
    override: LastMusicalObjectValue | null
  ): MusicalContextSnapshot {
    if (!override) return snapshot;
    const track = trackForEntity(override.reference.entityId, snapshot);
    const device = deviceForEntity(override.reference.entityId, snapshot);
    const entity = snapshot.entities.find((candidate) => candidate.id === override.reference.entityId);
    return {
      ...snapshot,
      selected_track_id: track?.id ?? snapshot.selected_track_id,
      selected_device_id: device?.id ?? snapshot.selected_device_id,
      selected_clip_id: entity?.type === "clip" ? entity.id : snapshot.selected_clip_id,
      selected_clip_slot_id: entity?.type === "clip_slot" ? entity.id : snapshot.selected_clip_slot_id,
      selected_scene_id: entity?.type === "scene" ? entity.id : snapshot.selected_scene_id,
      selected_browser_item_id: entity?.type === "browser_item"
        ? entity.id
        : snapshot.selected_browser_item_id,
    };
  }

  private resolvePendingObject(
    pending: PendingObject,
    snapshot: MusicalContextSnapshot
  ): MusicalObjectEntity | undefined {
    if (pending.sessionId !== snapshot.session_id) {
      return undefined;
    }
    const newEntities = snapshot.entities.filter((entity) => !pending.existingIds.has(entity.id));
    if (pending.intent.domain !== "structure") return undefined;
    const body = pending.intent.intent;
    if (body.action === "load_device" || body.action === "create_rack") {
      const track = findTrack(body.target, snapshot);
      if (!track) return undefined;
      const candidates = newEntities.filter((entity) => entity.type === "device" &&
        belongsToTrack(entity, track.id, snapshot) &&
        (!pending.name || normalize(entity.name) === normalize(pending.name)) &&
        (body.action === "create_rack" || normalize(entity.name) === normalize(body.device)));
      return candidates.length === 1 ? candidates[0] : undefined;
    }
    if (body.action === "create_track" || body.action === "duplicate_track") {
      const candidates = newEntities.filter((entity) => entity.type === "track" &&
        (!pending.name || normalize(entity.name) === normalize(pending.name)));
      return candidates.length === 1 ? candidates[0] : undefined;
    }
    if (body.action === "create_scene") {
      const candidates = newEntities.filter((entity) => entity.type === "scene" &&
        (!pending.name || normalize(entity.name) === normalize(pending.name)));
      return candidates.length === 1 ? candidates[0] : undefined;
    }
    if (body.action === "create_clip") {
      const track = findTrack(body.location.target, snapshot);
      const candidates = newEntities.filter((entity) => entity.type === "clip" &&
        (!pending.name || normalize(entity.name) === normalize(pending.name)) &&
        trackForEntity(entity.id, snapshot)?.id === track?.id);
      return candidates.length === 1 ? candidates[0] : undefined;
    }
    return undefined;
  }

  sendText(text: string): ParseResult {
    return this.parseText(text);
  }
}
