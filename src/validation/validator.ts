import {
  EnvelopeSchema,
  IntentSchema,
  makeEnvelope,
  type Envelope,
  type Intent,
  type Source
} from "musical-intent-protocol";

export type ValidationResult = {
  envelopes: Envelope[];
  issues?: unknown[];
};

const normalizeInput = (
  payload: Intent | Intent[] | Envelope | Envelope[]
): Array<Intent | Envelope> => (Array.isArray(payload) ? payload : [payload]);

/**
 * Turns intents (or envelopes) into MIP 0.3 envelopes, in input order. All or nothing: if any item
 * is invalid, `envelopes` is empty and `issues` explains why, so a partial batch is never sent.
 */
export const validateAndNormalize = (
  payload: Intent | Intent[] | Envelope | Envelope[],
  source: Source
): ValidationResult => {
  const items = normalizeInput(payload);
  const envelopes: Envelope[] = [];
  const issues: unknown[] = [];

  for (const item of items) {
    const envelopeParse = EnvelopeSchema.safeParse(item);
    if (envelopeParse.success) {
      envelopes.push(envelopeParse.data);
      continue;
    }

    const intentParse = IntentSchema.safeParse(item);
    if (intentParse.success) {
      const intent = intentParse.data;
      const domain = intent.domain;
      envelopes.push(
        makeEnvelope({
          source,
          domain,
          intent: intent.intent
        })
      );
      continue;
    }

    issues.push({
      envelope: envelopeParse.error.issues,
      intent: intentParse.error.issues
    });
  }

  return issues.length > 0 ? { envelopes: [], issues } : { envelopes };
};
