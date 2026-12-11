export { MantraEngine } from "./client/engine.js";
export { parseTextToIntents, supportedDomains } from "./nlp/intentParser.js";
export type { ParseContext, ParseContextTrack, ParseResult } from "./nlp/intentParser.js";
export type { RecognitionAlternative, RecognitionInput, RecognitionResult, RecognitionSegment } from "./nlp/recognition.js";
export { LastMusicalObject } from "./context/lastMusicalObject.js";
export type {
  LastMusicalObjectValue,
  MusicalContextSnapshot,
  MusicalObjectEntity,
  MusicalObjectParent,
  MusicalObjectReference,
  MusicalObjectType
} from "./context/lastMusicalObject.js";
export { validateAndNormalize } from "./validation/validator.js";
export type { MidiActionPayload } from "./types/protocol.js";
