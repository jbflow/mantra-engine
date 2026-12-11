import type { Intent } from "musical-intent-protocol";

export type ParseResult = {
  intents: Intent[];
  errors?: string[];
  clarifications?: string[];
};

export type ParseContextTrack = {
  index: number;
  name: string;
  devices?: readonly string[];
  clips?: readonly (string | null)[];
  mute?: boolean;
  solo?: boolean;
  arm?: boolean;
};

export type ParseContext = {
  tracks?: readonly ParseContextTrack[];
  scenes?: readonly { index: number; name: string }[];
  selectedTrack?: string | null;
  selectedDevice?: string | null;
  previousIntent?: Intent | null;
};
