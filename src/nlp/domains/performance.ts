import { type Intent, type TargetRef } from "musical-intent-protocol";
import { type Clause } from "../parser/support/clauses.js";
import { type ParseContext } from "../parser/parseTypes.js";
import { findContextName, parseTrackReference, resolveContextTrack } from "../parser/support/targets.js";

export const parsePerformance = (clause: Clause, context: ParseContext, previousTarget?: TargetRef): Intent | null => {
  if (/^stop\s+all\s+clips$/i.test(clause.raw)) {
    return { domain: "performance", intent: { action: "stop_all_clips" } };
  }
  const stopClip = clause.raw.match(/^stop\s+clip\s+(.+?)\s+(?:on|in)\s+(.+)$/i);
  if (stopClip) {
    const target = parseTrackReference(stopClip[2], context, previousTarget);
    if (target) {
      return {
        domain: "performance",
        intent: { action: "stop_clip", target: { ...target, clip_name: stopClip[1].trim() } },
      };
    }
  }
  const stopScene = clause.raw.match(/^stop\s+scene\s+(.+)$/i);
  if (stopScene) {
    return {
      domain: "performance",
      intent: { action: "stop_scene", target: { scene_name: stopScene[1].trim() } },
    };
  }
  const recordClip = clause.raw.match(
    /^record\s+(?:(\d+(?:\.\d+)?)\s+beat\s+)?clip\s+(?:on|in)\s+(.+)$/i,
  );
  if (recordClip) {
    const target = parseTrackReference(recordClip[2], context, previousTarget);
    if (target) {
      return {
        domain: "performance",
        intent: {
          action: "record_clip",
          target,
          ...(recordClip[1] ? { length_beats: Number(recordClip[1]) } : {}),
        },
      };
    }
  }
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
