import { IntentSchema, type Domain, type Intent, type TargetRef } from "musical-intent-protocol";
import { clarificationFor } from "./clarifications.js";
import { parseClause } from "./clauseParser.js";
import { normalizeClause, splitClauses } from "./support/clauses.js";
import { omitUndefined, targetFromIntent } from "./support/intentTargets.js";
import type { ParseContext, ParseResult } from "./parseTypes.js";
import { matchContextTrack, parseTrackIndex, resolveContextTrack, targetForSelectedTrack } from "./support/targets.js";

export type { ParseContext, ParseContextTrack, ParseResult } from "./parseTypes.js";
export { splitClauses };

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
        "duplicate_device", "move_device", "create_rack", "select_chain", "move_chain",
        "duplicate_chain", "delete_chain", "select_clip", "create_clip", "rename_clip",
        "delete_clip", "duplicate_clip", "move_clip", "set_clip_properties",
        "create_scene", "select_scene", "rename_scene", "delete_scene", "duplicate_scene",
        "move_scene"].includes(parsed.intent.action);
      loadedDevice = parsed.intent.action === "load_device" || parsed.intent.action === "create_rack";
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
  "parameters",
  "browser"
];
