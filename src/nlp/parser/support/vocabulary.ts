import { type Role } from "musical-intent-protocol";

export const roleValues: Role[] = [
  "drums",
  "percussion",
  "kick",
  "snare",
  "clap",
  "hihat",
  "toms",
  "cymbals",
  "bass",
  "subbass",
  "lead",
  "pad",
  "arp",
  "pluck",
  "keys",
  "piano",
  "organ",
  "synth",
  "guitar",
  "acoustic_guitar",
  "electric_guitar",
  "strings",
  "brass",
  "woodwinds",
  "orchestra",
  "vocal",
  "lead_vocal",
  "backing_vocal",
  "choir",
  "fx",
  "riser",
  "impact",
  "sweep",
  "texture",
  "atmosphere",
  "ambience",
  "noise",
  "master",
  "group",
  "bus",
  "reference"
];

export const roleDetailValues = ["kick", "snare", "hihat", "toms", "cymbals"] as const;

export const scaleValues = [
  "major",
  "minor",
  "harmonic_minor",
  "melodic_minor",
  "dorian",
  "phrygian",
  "lydian",
  "mixolydian",
  "locrian",
  "pentatonic_major",
  "pentatonic_minor",
  "blues",
  "chromatic",
  "whole_tone",
  "diminished"
] as const;

export type ScaleType = (typeof scaleValues)[number];

const timbreAttributes = [
  "warmth",
  "brightness",
  "punch",
  "width",
  "distance",
  "space",
  "energy",
  "tightness"
] as const;

export const timbreAdjectives: Record<string, typeof timbreAttributes[number]> = {
  warm: "warmth",
  warmer: "warmth",
  warmth: "warmth",
  bright: "brightness",
  brighter: "brightness",
  brightness: "brightness",
  punchy: "punch",
  punchier: "punch",
  punch: "punch",
  wide: "width",
  wider: "width",
  width: "width",
  distant: "distance",
  farther: "distance",
  distance: "distance",
  spacey: "space",
  spacious: "space",
  space: "space",
  energetic: "energy",
  energy: "energy",
  tight: "tightness",
  tighter: "tightness",
  tightness: "tightness"
};

const grooveValues = ["straight", "swing", "shuffle", "triplet", "dotted"] as const;

export const subdivisions = [
  "1/1",
  "1/2",
  "1/4",
  "1/8",
  "1/16",
  "1/32",
  "1/8T",
  "1/16T"
] as const;

export const numberWords: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90
};

export const commandStart = /^(?:play|stop|record|toggle|set|locate|loop|metronome|create|add|new|select|arm|disarm|mute|unmute|un-mute|solo|unsolo|un-solo|rename|name|delete|remove|duplicate|load|insert|move|route|copy|quantize|transpose|edit|transform|map|trigger|summarize|describe|query|list|make|increase|decrease|raise|lower|reduce|turn|humanize|start|begin|resume|pause|halt|switch|focus|choose|launch|fire|silence|unsilence|show|hide|group|undo|redo|browse|open|navigate|search|find|go|jump)\b/i;
