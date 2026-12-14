import { type BrowserIntent, type Intent } from "musical-intent-protocol";
import { type Clause } from "../parser/support/clauses.js";
import { type ParseContext } from "../parser/parseTypes.js";
import { parseTrackReference, targetForSelectedTrack } from "../parser/support/targets.js";

const categoryMap: Readonly<Record<string, NonNullable<Extract<BrowserIntent, { action: "search" }>["category"]>>> = {
  instrument: "instruments",
  instruments: "instruments",
  effect: "effects",
  effects: "effects",
  sample: "samples",
  samples: "samples",
  preset: "presets",
  presets: "presets",
  pack: "packs",
  packs: "packs",
};

export const parseBrowser = (
  clause: Clause,
  context: ParseContext,
  previousTarget?: Parameters<typeof parseTrackReference>[2],
): Intent | null => {
  const navigate = clause.raw.match(
    /^(?:browse|open|navigate(?:\s+browser)?)\s+(?:to\s+)?(.+)$/i,
  );
  if (navigate) {
    return {
      domain: "browser",
      intent: { action: "navigate", path: navigate[1].trim() },
    };
  }
  if (/^(?:browser\s+)?back$/i.test(clause.raw)) {
    return { domain: "browser", intent: { action: "back" } };
  }
  const search = clause.raw.match(
    /^(?:search|find)\s+(?:the\s+)?(?:browser\s+)?(?:for\s+)?(.+?)(?:\s+in\s+(instruments?|effects?|samples?|presets?|packs?))?$/i,
  );
  if (search) {
    const query = search[1].trim();
    if (query.toLowerCase() === "for") return null;
    return {
      domain: "browser",
      intent: {
        action: "search",
        query,
        ...(search[2] ? { category: categoryMap[search[2].toLowerCase()] } : {}),
      },
    };
  }
  const select = clause.raw.match(
    /^(?:select|choose)\s+(?:the\s+)?browser\s+(?:item|result)\s+(.+)$/i,
  );
  if (select) {
    const rawItem = select[1].trim().replace(/^["']|["']$/g, "");
    const item = /^\d+$/.test(rawItem) ? Number(rawItem) : rawItem;
    return { domain: "browser", intent: { action: "select", item } };
  }
  const load = clause.raw.match(
    /^(?:load|insert|add)\s+(?:the\s+)?(?:(selected|current)\s+browser\s+item|browser\s+item\s+(.+?))\s+(?:on|onto|in|into|to)\s+(.+)$/i,
  );
  if (load) {
    const target = parseTrackReference(load[3], context, previousTarget);
    if (!target) return null;
    const rawItem = load[2]?.trim().replace(/^["']|["']$/g, "");
    return {
      domain: "browser",
      intent: {
        action: "load",
        target,
        ...(rawItem ? { item: /^\d+$/.test(rawItem) ? Number(rawItem) : rawItem } : {}),
      },
    };
  }
  const selected = clause.raw.match(
    /^(?:load|insert|add)\s+(?:the\s+)?(?:selected|current)\s+browser\s+item$/i,
  );
  if (selected) {
    const target = targetForSelectedTrack(context, previousTarget);
    return target ? { domain: "browser", intent: { action: "load", target } } : null;
  }
  return null;
};
