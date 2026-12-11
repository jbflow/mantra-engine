import { type Intent, type Role, type TargetRef } from "musical-intent-protocol";
import { type Clause } from "../parser/support/clauses.js";
import { type ParseContext } from "../parser/parseTypes.js";
import { roleValues } from "../parser/support/vocabulary.js";
import { findContextDevice, findContextName, parseTrackReference, resolveContextTrack, targetForSelectedTrack } from "../parser/support/targets.js";

export const parseStructure = (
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
