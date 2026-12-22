import { type Intent, type TargetRef } from "musical-intent-protocol";

export const targetFromIntent = (intent: Intent): TargetRef | undefined => {
  if (intent.domain === "structure") {
    if (intent.intent.action === "create_track") return intent.intent.role ? { role: intent.intent.role } : undefined;
    if (intent.intent.action === "duplicate_track" || intent.intent.action === "remove_track") return undefined;
    if ("target" in intent.intent) return intent.intent.target;
    return undefined;
  }
  if (intent.domain === "parameters") {
    const { role, role_detail, track_name, track_id } = intent.intent.target;
    return { role, role_detail, track_name, track_id };
  }
  if ("target" in intent.intent) return intent.intent.target;
  return undefined;
};

export const omitUndefined = <T>(value: T): T => {
  if (Array.isArray(value)) {
    return value.map(omitUndefined) as T;
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, entry]) => entry !== undefined)
        .map(([key, entry]) => [key, omitUndefined(entry)])
    ) as T;
  }
  return value;
};
