import {
  EnvelopeSchema as MipEnvelopeSchema,
  IntentSchema as MipIntentSchema,
  type Envelope,
  type Intent
} from "musical-intent-protocol";

type ParseFailure = Extract<ReturnType<typeof MipIntentSchema.safeParse>, { success: false }>;
type TypedParse<T> = { success: true; data: T } | ParseFailure;

// MIP's zod schemas infer move_device's device_index and device_name as optional, while its
// TypeScript types require exactly one of them. The schemas' refine checks enforce that at
// runtime, so a successful parse already satisfies the TypeScript types.
export const IntentSchema = {
  safeParse: (value: unknown): TypedParse<Intent> =>
    MipIntentSchema.safeParse(value) as unknown as TypedParse<Intent>
};

export const EnvelopeSchema = {
  safeParse: (value: unknown): TypedParse<Envelope> =>
    MipEnvelopeSchema.safeParse(value) as unknown as TypedParse<Envelope>
};
