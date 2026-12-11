import { IntentSchema } from "musical-intent-protocol";
import type { ParseResult } from "../parser/intentParser.js";
import { normalizeSpeechTranscript } from "./musicalNormalization.js";

export type RecognitionAlternative = { transcript: string; confidence?: number };
export type RecognitionSegment = RecognitionAlternative & {
  alternatives?: readonly RecognitionAlternative[];
};
export type RecognitionInput = {
  segments: readonly RecognitionSegment[];
  provider?: string;
  language?: string;
};
export type RecognitionResult = ParseResult & { transcript: string };

type Evaluation = { result: ParseResult; valid: boolean; evidence: number };

const numbers = /\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand)\b|[+-]?\d+(?:[.,]\d+)?/gi;
const sameNumbers = (left: string, right: string): boolean =>
  (left.match(numbers) ?? []).join("|").toLowerCase() ===
  (right.match(numbers) ?? []).join("|").toLowerCase();

const similar = (left: string, right: string): boolean => {
  const a = left.toLowerCase().replace(/[^a-z0-9]+/g, "");
  const b = right.toLowerCase().replace(/[^a-z0-9]+/g, "");
  if (!a || !b || a.length > 256 || b.length > 256) return false;
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(current[j - 1] + 1, previous[j] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    previous = current;
  }
  return previous[b.length] / Math.max(a.length, b.length) <= 0.35;
};

export function interpretRecognition(
  input: RecognitionInput,
  parse: (text: string) => ParseResult,
  evidence: (text: string, result: ParseResult) => number
): RecognitionResult {
  const segments = input.segments.map((segment) => segment.transcript.trim());
  const clean = (text: string) => !input.language || /^en(?:-|$)/i.test(input.language)
    ? normalizeSpeechTranscript(text.trim()) : text.trim();
  const evaluate = (): { transcript: string; evaluation: Evaluation } => {
    const transcript = clean(segments.filter(Boolean).join(" "));
    const result = parse(transcript);
    const valid = result.intents.length > 0 && !result.errors?.length && !result.clarifications?.length &&
      result.intents.every((intent) => IntentSchema.safeParse(intent).success);
    return { transcript, evaluation: { result, valid, evidence: valid ? evidence(transcript, result) : 0 } };
  };
  let best = evaluate();
  if (input.language && !/^en(?:-|$)/i.test(input.language)) {
    return { transcript: best.transcript, ...best.evaluation.result };
  }
  for (let index = 0; index < input.segments.length; index++) {
    const primary = segments[index];
    let chosen = primary;
    for (const alternative of input.segments[index].alternatives ?? []) {
      const text = alternative.transcript.trim();
      if (!text || !sameNumbers(primary, text) || !similar(primary, text)) continue;
      segments[index] = text;
      const candidate = evaluate();
      const sameActions = !best.evaluation.valid ||
        (candidate.evaluation.result.intents.length === best.evaluation.result.intents.length &&
          candidate.evaluation.result.intents.every((intent, i) =>
            intent.domain === best.evaluation.result.intents[i].domain &&
            intent.intent.action === best.evaluation.result.intents[i].intent.action));
      if (candidate.evaluation.valid &&
        sameActions && (!best.evaluation.valid || candidate.evaluation.evidence > best.evaluation.evidence)) {
        best = candidate;
        chosen = text;
      }
      segments[index] = chosen;
    }
  }
  return { transcript: best.transcript, ...best.evaluation.result };
}
