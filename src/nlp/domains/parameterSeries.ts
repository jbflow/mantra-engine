import { type Intent, type ParameterValue, type SeriesTransformOperation, type TargetRef } from "musical-intent-protocol";
import { type Clause } from "../parser/support/clauses.js";
import { type ParseContext } from "../parser/parseTypes.js";
import { parseTrackReference, targetForSelectedTrack } from "../parser/support/targets.js";

const parseParameterValue = (raw: string): ParameterValue => {
  const value = raw.trim().replace(/^"|"$/g, "");
  const numeric = Number(value);
  return value !== "" && Number.isFinite(numeric) ? numeric : value;
};

type ParameterSeriesDomain =
  | "pitch"
  | "duration"
  | "dynamics"
  | "articulation"
  | "instrumentation"
  | "time_point";

export const parseParameterSeries = (
  clause: Clause,
  domain: ParameterSeriesDomain,
  context: ParseContext,
  previousTarget?: TargetRef
): Intent | null => {
  const domainText = domain.replace("_", " ");
  if (!new RegExp(`^(?:set|transform|map) ${domainText}\\b`).test(clause.normalized)) return null;
  const targetSuffix = clause.normalized.match(/\s+(?:on|in)\s+(.+)$/);
  const target = targetSuffix
    ? parseTrackReference(targetSuffix[1], context, previousTarget)
    : targetForSelectedTrack(context, previousTarget);
  if (targetSuffix && !target) return null;
  const normalized = targetSuffix
    ? clause.normalized.slice(0, targetSuffix.index)
    : clause.normalized;

  const setValue = normalized.match(new RegExp(`^set ${domainText} value(?:\\s+to)?\\s+(.+)$`));
  if (setValue) {
    return {
      domain,
      intent: { action: "set_value", value: parseParameterValue(setValue[1]), target }
    } as Intent;
  }

  const setSeries = normalized.match(new RegExp(`^set ${domainText} series(?:\\s+to)?\\s+(.+)$`));
  if (setSeries) {
    const values = setSeries[1].match(/"[^"]+"|[^,\s]+/g) ?? [];
    return {
      domain,
      intent: { action: "set_series", series: values.map(parseParameterValue), target }
    } as Intent;
  }

  const transform = normalized.match(
    new RegExp(
      `^transform ${domainText} series (invert|retrograde|rotate|shuffle|stretch|compress)(?:\\s+by\\s+(-?\\d+(?:\\.\\d+)?))?$`
    )
  );
  if (transform) {
    return {
      domain,
      intent: {
        action: "transform_series",
        operation: transform[1] as SeriesTransformOperation,
        amount: transform[2] ? Number(transform[2]) : undefined,
        target
      }
    } as Intent;
  }

  const map = normalized.match(new RegExp(`^map ${domainText} from (.+?) to (.+)$`));
  if (map) {
    return {
      domain,
      intent: { action: "map", source: map[1].trim(), destination: map[2].trim(), target }
    } as Intent;
  }

  return null;
};
