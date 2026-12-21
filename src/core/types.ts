/**
 * Shared types for the data-driven core.
 *
 * The core knows nothing about Ableton, Node, or the DOM. Hosts pass in plain
 * data (action definitions, lexicon, and a context snapshot) and get back an
 * intent or a clarification.
 */

export interface MatchContext {
  tracks: { name: string; devices?: string[]; clips?: string[]; mute?: boolean; solo?: boolean; arm?: boolean }[];
  scenes?: string[];
  /** Cue point names from the Arrangement, kept separate from scenes. */
  cue_points?: string[];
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
  /**
   * Chooses the action from the target track's current state. `from` names a
   * choice slot whose option is also the track flag to read (mute, solo, arm).
   * If that flag is on the `off` action is used, otherwise the `on` action.
   */
  toggle?: { from: string; pairs: Record<string, { on: string; off: string }> };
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
