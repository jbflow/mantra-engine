/**
 * Shared types for the data-driven core.
 *
 * The core knows nothing about Ableton, Node, or the DOM. Hosts pass in plain
 * data (action definitions, lexicon, and a context snapshot) and get back an
 * intent or a clarification.
 */

export interface MatchContext {
  tracks: { name: string; devices?: string[] }[];
  scenes?: string[];
}

export interface SlotDefinition {
  type: string;
  [option: string]: unknown;
}

export interface ActionDefinition {
  action: string;
  templates: string[];
  slots?: Record<string, SlotDefinition>;
  /** Fixed fields copied into the intent, for example { "control": "volume" }. */
  fixed?: Record<string, unknown>;
  /** Name of the slot whose value becomes the intent's `target`. */
  target?: string;
}

export interface DomainFile {
  domain: string;
  actions: ActionDefinition[];
}

export type Lexicon = Record<string, string[]>;

export interface MatchedIntent {
  domain: string;
  intent: Record<string, unknown> & { action: string };
}

export type Outcome =
  | { outcome: "intent"; intent: MatchedIntent }
  | { outcome: "clarify"; candidates: string[] }
  | { outcome: "unrecognised" };
