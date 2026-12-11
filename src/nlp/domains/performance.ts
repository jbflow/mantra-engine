import { type Intent, type TargetRef } from "musical-intent-protocol";
import { type Clause } from "../parser/support/clauses.js";
import { type ParseContext } from "../parser/parseTypes.js";
import { findContextName, parseTrackReference, resolveContextTrack } from "../parser/support/targets.js";

export const parsePerformance = (clause: Clause, context: ParseContext, previousTarget?: TargetRef): Intent | null => {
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
