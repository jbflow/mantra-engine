import { loadRegistry, type CompiledTemplate } from "./registry/loadRegistry.js";
import { matchUtterance } from "./matcher/matchUtterance.js";
import { normaliseUtterance } from "./lexicon/normaliseUtterance.js";
import type { DomainFile, Lexicon, MatchContext, Outcome } from "./types.js";

export interface CoreData {
  files: DomainFile[];
  lexicon?: Lexicon;
}

export interface Core {
  match(utterance: string, context: MatchContext): Outcome;
}

/**
 * Builds a matcher from plain data. Hosts load the data however they like;
 * the core only reads the objects it is given.
 */
export function createCore(data: CoreData): Core {
  const templates: CompiledTemplate[] = loadRegistry(data.files);
  const lexicon = data.lexicon ?? {};

  return {
    match(utterance, context) {
      const text = normaliseUtterance(utterance, lexicon);
      return matchUtterance(text, templates, context);
    },
  };
}

export type { DomainFile, Lexicon, MatchContext, Outcome } from "./types.js";
export { RegistryError } from "./registry/loadRegistry.js";
