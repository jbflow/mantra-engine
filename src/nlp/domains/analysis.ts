import { type Intent } from "musical-intent-protocol";
import { type Clause } from "../parser/support/clauses.js";
import { type ParseContext } from "../parser/parseTypes.js";
import { parseTarget } from "../parser/support/targets.js";

export const parseAnalysis = (clause: Clause, context: ParseContext): Intent | null => {
  const target = parseTarget(clause, context);
  const summarize = clause.normalized.match(/^summarize\b/);
  if (summarize) {
    const detail = /\bdetail(?:ed)?\b/.test(clause.normalized)
      ? "detailed"
      : /\bbrief(?:ly)?\b/.test(clause.normalized)
        ? "brief"
        : undefined;
    return { domain: "analysis", intent: { action: "summarize", target, detail } };
  }

  const describe = clause.normalized.match(/^describe\b/);
  if (describe) {
    const focus = clause.normalized.match(/\b(?:focus(?:ing)?(?:\s+on)?|about)\s+([\w\s_-]+)$/)?.[1].trim();
    return { domain: "analysis", intent: { action: "describe", target, focus } };
  }

  const query = clause.raw.match(/^\s*query\s+(.+?)(?:\s+as\s+(text|json))?\s*$/i);
  if (query) {
    return {
      domain: "analysis",
      intent: {
        action: "query",
        question: query[1].trim(),
        target,
        format: query[2]?.toLowerCase() as "text" | "json" | undefined
      }
    };
  }

  const list = clause.normalized.match(/^list\s+(tracks|clips|scenes|devices|notes|automation)\b/);
  if (list) {
    return { domain: "analysis", intent: { action: "list", kind: list[1] as "tracks" | "clips" | "scenes" | "devices" | "notes" | "automation", target } };
  }

  return null;
};
