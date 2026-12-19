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
  /** Parameter names on the session's devices, used by `parameter` slots. */
  parameters?: string[];
  /**
   * The track the user is working on: the host resolves this from the Live
   * selection, falling back to the last track worked on. Used by actions with
   * `implicit_target`.
   */
  selected_track?: string;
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
  /** Fields computed from a slot's text by a named rule, for example kind from a device name. */
  derive?: Record<string, { from: string; rule: string }>;
  /**
   * Name of the slot whose value becomes the intent's `target`. A list of
   * slot names builds one target object, for example ParametersTarget.
   */
  target?: string | string[];
  /** Target the selected track from context when the phrase names no track. */
  implicit_target?: boolean;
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
