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
  const position = (value: string): number => Math.max(0, Number(value) - 1);

  const moveTrack = clause.raw.match(
    /^move\s+(.+?)\s+(before|after|above|below)\s+(.+)$/i,
  );
  if (moveTrack) {
    const target = resolve(moveTrack[1]);
    const relativeTo = resolve(moveTrack[3]);
    if (target && relativeTo) {
      return {
        domain: "structure",
        intent: {
          action: "move_track",
          target,
          destination: {
            relative_to: relativeTo,
            placement: /^(before|above)$/i.test(moveTrack[2]) ? "before" : "after",
          },
        },
      };
    }
  }
  const indexedTrack = clause.raw.match(/^move\s+(.+?)\s+to\s+(?:track\s+)?position\s+(\d+)$/i);
  if (indexedTrack) {
    const target = resolve(indexedTrack[1]);
    if (target) {
      return {
        domain: "structure",
        intent: {
          action: "move_track",
          target,
          destination: { index: position(indexedTrack[2]) },
        },
      };
    }
  }
  const group = clause.raw.match(
    /^group\s+(.+?)\s+and\s+(.+?)(?:\s+(?:as|named)\s+(.+))?$/i,
  );
  if (group) {
    const left = resolve(group[1]);
    const right = resolve(group[2]);
    if (left && right) {
      return {
        domain: "structure",
        intent: {
          action: "group_tracks",
          targets: [left, right],
          ...(group[3] ? { name: group[3].trim() } : {}),
        },
      };
    }
  }
  const visibility = clause.raw.match(/^(show|hide)\s+(?:track\s+)?(.+)$/i);
  if (visibility) {
    const target = resolve(visibility[2]);
    if (target) {
      return {
        domain: "structure",
        intent: {
          action: "set_track_visibility",
          target,
          visible: visibility[1].toLowerCase() === "show",
        },
      };
    }
  }
  const monitoring = clause.raw.match(
    /^set\s+(?:track\s+)?monitor(?:ing)?\s+(?:on\s+)?(.+?)\s+to\s+(auto|in|off)$/i,
  );
  if (monitoring) {
    const target = resolve(monitoring[1]);
    if (target) {
      return {
        domain: "structure",
        intent: {
          action: "set_track_monitoring",
          target,
          mode: monitoring[2].toLowerCase() as "auto" | "in" | "off",
        },
      };
    }
  }
  const routing = clause.raw.match(
    /^route\s+(.+?)\s+(input|output)\s+to\s+(.+?)(?:\s+channel\s+(.+))?$/i,
  );
  if (routing) {
    const target = resolve(routing[1]);
    if (target) {
      return {
        domain: "structure",
        intent: {
          action: "set_track_routing",
          target,
          direction: routing[2].toLowerCase() as "input" | "output",
          routing: routing[3].trim(),
          ...(routing[4] ? { channel: routing[4].trim() } : {}),
        },
      };
    }
  }
  const createScene = clause.raw.match(
    /^create\s+(?:a\s+)?scene(?:\s+(.+?))?(?:\s+at\s+(?:position\s+)?(\d+))?$/i,
  );
  if (createScene) {
    return {
      domain: "structure",
      intent: {
        action: "create_scene",
        ...(createScene[1] ? { name: createScene[1].trim() } : {}),
        ...(createScene[2] ? { index: position(createScene[2]) } : {}),
      },
    };
  }
  const moveScene = clause.raw.match(
    /^move\s+scene\s+(.+?)\s+to\s+(?:position\s+)?(\d+)$/i,
  );
  if (moveScene) {
    return {
      domain: "structure",
      intent: {
        action: "move_scene",
        target: { scene_name: moveScene[1].trim() },
        index: position(moveScene[2]),
      },
    };
  }
  const createClip = clause.raw.match(
    /^create\s+(?:(\d+(?:\.\d+)?)\s+(?:beat\s+)?)?(midi|audio)\s+clip(?:\s+(?:on|in)\s+(.+?))?\s+(?:in\s+)?scene\s+(\d+)$/i,
  );
  if (createClip) {
    const target = createClip[3]
      ? resolve(createClip[3])
      : targetForSelectedTrack(context, previousTarget);
    if (target) {
      return {
        domain: "structure",
        intent: {
          action: "create_clip",
          kind: createClip[2].toLowerCase() as "midi" | "audio",
          length_beats: Number(createClip[1] ?? 4),
          location: {
            view: "session",
            target,
            slot_index: position(createClip[4]),
          },
        },
      };
    }
  }
  const createArrangementClip = clause.raw.match(
    /^create\s+(?:(\d+(?:\.\d+)?)\s+(?:beat\s+)?)?(midi|audio)\s+clip\s+(?:on|in)\s+(.+?)\s+(?:in|at)\s+arrangement(?:\s+at\s+beat\s+(\d+(?:\.\d+)?))?$/i,
  );
  if (createArrangementClip) {
    const target = resolve(createArrangementClip[3]);
    if (target) {
      return {
        domain: "structure",
        intent: {
          action: "create_clip",
          kind: createArrangementClip[2].toLowerCase() as "midi" | "audio",
          length_beats: Number(createArrangementClip[1] ?? 4),
          location: {
            view: "arrangement",
            target,
            start_beats: Number(createArrangementClip[4] ?? 0),
          },
        },
      };
    }
  }
  const arrangementClip = clause.raw.match(
    /^move\s+clip\s+(.+?)\s+(?:on|in)\s+(.+?)\s+to\s+arrangement\s+(?:at\s+)?(?:beat\s+)?(\d+(?:\.\d+)?)$/i,
  );
  if (arrangementClip) {
    const target = resolve(arrangementClip[2]);
    if (target) {
      return {
        domain: "structure",
        intent: {
          action: "move_clip",
          target: { ...target, clip_name: arrangementClip[1].trim() },
          location: {
            view: "arrangement",
            target,
            start_beats: Number(arrangementClip[3]),
          },
        },
      };
    }
  }
  const clipLoop = clause.raw.match(
    /^(loop|unloop)\s+clip\s+(.+?)\s+(?:on|in)\s+(.+?)(?:\s+from\s+(\d+(?:\.\d+)?)\s+to\s+(\d+(?:\.\d+)?)\s+beats?)?$/i,
  );
  if (clipLoop) {
    const target = resolve(clipLoop[3]);
    if (target) {
      return {
        domain: "structure",
        intent: {
          action: "set_clip_properties",
          target: { ...target, clip_name: clipLoop[2].trim() },
          loop: clipLoop[1].toLowerCase() === "loop",
          ...(clipLoop[4] && clipLoop[5] ? {
            loop_start_beats: Number(clipLoop[4]),
            loop_end_beats: Number(clipLoop[5]),
          } : {}),
        },
      };
    }
  }
  const duplicateDevice = clause.raw.match(
    /^duplicate\s+device\s+(.+?)\s+(?:on|in)\s+(.+)$/i,
  );
  if (duplicateDevice) {
    const target = resolve(duplicateDevice[2]);
    if (target) {
      return {
        domain: "structure",
        intent: {
          action: "duplicate_device",
          target,
          device_name: findContextDevice(duplicateDevice[1].trim(), target, context) ?? duplicateDevice[1].trim(),
        },
      };
    }
  }
  const moveDevice = clause.raw.match(
    /^move\s+device\s+(.+?)\s+(?:on|in)\s+(.+?)\s+to\s+(?:position\s+)?(\d+)$/i,
  );
  if (moveDevice) {
    const target = resolve(moveDevice[2]);
    if (target) {
      return {
        domain: "structure",
        intent: {
          action: "move_device",
          target,
          device_name: findContextDevice(moveDevice[1].trim(), target, context) ?? moveDevice[1].trim(),
          destination: { index: position(moveDevice[3]) },
        },
      };
    }
  }
  const rack = clause.raw.match(
    /^create\s+(audio|midi|instrument)\s+rack(?:\s+(?:on|in)\s+(.+))?$/i,
  );
  if (rack) {
    const target = rack[2] ? resolve(rack[2]) : targetForSelectedTrack(context, previousTarget);
    if (target) {
      return {
        domain: "structure",
        intent: {
          action: "create_rack",
          target,
          kind: rack[1].toLowerCase() as "audio" | "midi" | "instrument",
        },
      };
    }
  }
  const chain = clause.raw.match(
    /^(select|move|duplicate|delete|remove)\s+chain\s+(.+?)\s+(?:on|in)\s+(.+?)(?:\s+to\s+(?:position\s+)?(\d+))?$/i,
  );
  if (chain) {
    const target = resolve(chain[3]);
    if (!target) return null;
    const verb = chain[1].toLowerCase();
    const chainName = chain[2].trim();
    if (verb === "move" && !chain[4]) return null;
    const intent = verb === "select"
      ? { action: "select_chain" as const, target, chain_name: chainName }
      : verb === "move"
        ? { action: "move_chain" as const, target, chain_name: chainName, index: position(chain[4]) }
        : verb === "duplicate"
          ? { action: "duplicate_chain" as const, target, chain_name: chainName }
          : { action: "delete_chain" as const, target, chain_name: chainName };
    return { domain: "structure", intent };
  }
  const macro = clause.raw.match(
    /^set\s+macro\s+(.+?)\s+(?:on|in)\s+(.+?)\s+to\s+(0(?:\.\d+)?|1(?:\.0+)?)$/i,
  );
  if (macro) {
    const target = resolve(macro[2]);
    if (target) {
      const raw = macro[1].trim();
      return {
        domain: "structure",
        intent: {
          action: "set_macro",
          target,
          macro: /^\d+$/.test(raw) ? Number(raw) : raw,
          value: Number(macro[3]),
        },
      };
    }
  }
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
