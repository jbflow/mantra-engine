import assert from "node:assert/strict";
import test from "node:test";
import { EnvelopeSchema } from "musical-intent-protocol";
import { parseTextToIntents } from "../src/nlp/parser/intentParser.js";
import { validateAndNormalize } from "../src/validation/validator.js";

const cases: Array<{ domain: string; action: string; text: string }> = [
  { domain: "transport", action: "play", text: "play" },
  { domain: "transport", action: "stop", text: "stop" },
  { domain: "transport", action: "record", text: "record" },
  { domain: "transport", action: "toggle_record", text: "toggle record" },
  { domain: "transport", action: "set_tempo", text: "set tempo to 128" },
  { domain: "transport", action: "set_time_signature", text: "time signature 7/8" },
  { domain: "transport", action: "locate", text: "locate 4 bars 2 beats" },
  { domain: "transport", action: "locate", text: "locate 01:02:03.5" },
  { domain: "transport", action: "metronome_on", text: "metronome on" },
  { domain: "transport", action: "metronome_off", text: "metronome off" },
  { domain: "transport", action: "loop_on", text: "loop on" },
  { domain: "transport", action: "loop_off", text: "loop off" },
  { domain: "transport", action: "set_loop", text: "loop from 2 bars for 8 bars" },
  { domain: "structure", action: "create_track", text: "create bass track" },
  { domain: "structure", action: "create_track", text: "create midi bass track" },
  { domain: "structure", action: "rename_track", text: "rename track bass to low bass" },
  { domain: "structure", action: "duplicate_track", text: "duplicate track bass" },
  { domain: "structure", action: "duplicate_track", text: "duplicate track bass as bass copy" },
  { domain: "structure", action: "remove_track", text: "remove track bass" },
  { domain: "structure", action: "select_track", text: "select track bass" },
  { domain: "structure", action: "arm_track", text: "arm track bass" },
  { domain: "structure", action: "disarm_track", text: "disarm track bass" },
  { domain: "structure", action: "mute", text: "mute bass" },
  { domain: "structure", action: "unmute", text: "unmute bass" },
  { domain: "structure", action: "solo", text: "solo bass" },
  { domain: "structure", action: "unsolo", text: "unsolo bass" },
  { domain: "structure", action: "load_device", text: "load reverb effect on track bass" },
  { domain: "music", action: "quantize", text: "quantize bass strength 0.5" },
  { domain: "music", action: "transpose", text: "transpose bass by 3" },
  { domain: "music", action: "set_key_signature", text: "key signature C minor" },
  { domain: "music", action: "add_notes", text: "add note C4 at beat 0 for 1 beat to piano" },
  { domain: "music", action: "remove_notes", text: "remove note C4 from piano" },
  { domain: "music", action: "edit_notes", text: "edit note C4 in piano transpose by 2 semitones" },
  { domain: "music", action: "edit_notes", text: "edit note C4 in piano set velocity to 0.8" },
  { domain: "music", action: "edit_notes", text: "edit note C4 in piano set duration to 2 beats" },
  { domain: "music", action: "edit_notes", text: "edit note C4 in piano set start to 1.5 beats" },
  { domain: "music", action: "edit_notes", text: "edit note C4 in piano set pitch to D4" },
  { domain: "music", action: "edit_notes", text: "edit note C4 in piano quantize strength 0.5" },
  { domain: "music", action: "edit_notes", text: "edit note C4 in piano humanize amount 0.2" },
  { domain: "harmony", action: "set_key", text: "set key D dorian" },
  { domain: "harmony", action: "set_chord", text: "set chord Cmaj7" },
  { domain: "harmony", action: "set_chord_progression", text: "chord progression I V vi IV" },
  { domain: "harmony", action: "set_pitch_range", text: "pitch range C2 to C6" },
  { domain: "rhythm", action: "set_groove", text: "groove swing" },
  { domain: "rhythm", action: "set_swing", text: "swing 0.6" },
  { domain: "rhythm", action: "set_subdivision", text: "subdivision 1/16" },
  { domain: "rhythm", action: "set_rhythm_pattern", text: "rhythm pattern boom bap" },
  { domain: "rhythm", action: "set_density", text: "density 0.7" },
  { domain: "rhythm", action: "humanize_timing", text: "humanize timing 0.3" },
  { domain: "performance", action: "trigger_scene", text: "trigger scene chorus" },
  { domain: "performance", action: "trigger_clip", text: "trigger clip bass on piano" },
  { domain: "analysis", action: "summarize", text: "summarize bass in detail" },
  { domain: "analysis", action: "describe", text: "describe bass focusing on rhythm" },
  { domain: "analysis", action: "query", text: "query what is happening with bass as json" },
  { domain: "analysis", action: "query", text: "query what changed as text" },
  { domain: "analysis", action: "list", text: "list tracks" },
  { domain: "analysis", action: "list", text: "list clips" },
  { domain: "analysis", action: "list", text: "list scenes" },
  { domain: "analysis", action: "list", text: "list devices" },
  { domain: "analysis", action: "list", text: "list notes" },
  { domain: "analysis", action: "list", text: "list automation" },
  { domain: "pitch", action: "set_value", text: "set pitch value to 60" },
  { domain: "pitch", action: "set_series", text: "set pitch series to 60, 62, 64" },
  { domain: "pitch", action: "transform_series", text: "transform pitch series retrograde" },
  { domain: "pitch", action: "transform_series", text: "transform pitch series invert" },
  { domain: "pitch", action: "transform_series", text: "transform pitch series rotate by 2" },
  { domain: "pitch", action: "transform_series", text: "transform pitch series shuffle" },
  { domain: "pitch", action: "transform_series", text: "transform pitch series stretch by 2" },
  { domain: "pitch", action: "transform_series", text: "transform pitch series compress by 2" },
  { domain: "pitch", action: "map", text: "map pitch from melody to lead" },
  { domain: "duration", action: "set_value", text: "set duration value to 1.5" },
  { domain: "duration", action: "set_series", text: "set duration series to 1, 0.5, 2" },
  { domain: "duration", action: "transform_series", text: "transform duration series stretch by 2" },
  { domain: "duration", action: "map", text: "map duration from quarter to eighth" },
  { domain: "dynamics", action: "set_value", text: "set dynamics value to 0.7" },
  { domain: "dynamics", action: "set_series", text: "set dynamics series to 0.2, 0.7, 1" },
  { domain: "dynamics", action: "transform_series", text: "transform dynamics series invert" },
  { domain: "dynamics", action: "map", text: "map dynamics from velocity to expression" },
  { domain: "articulation", action: "set_value", text: "set articulation value to staccato" },
  { domain: "articulation", action: "set_series", text: "set articulation series to legato, staccato" },
  { domain: "articulation", action: "transform_series", text: "transform articulation series shuffle" },
  { domain: "articulation", action: "map", text: "map articulation from notes to performance" },
  { domain: "instrumentation", action: "set_value", text: "set instrumentation value to flute" },
  { domain: "instrumentation", action: "set_series", text: "set instrumentation series to piano, violin" },
  { domain: "instrumentation", action: "transform_series", text: "transform instrumentation series retrograde" },
  { domain: "instrumentation", action: "map", text: "map instrumentation from score to tracks" },
  { domain: "time_point", action: "set_value", text: "set time point value to 4" },
  { domain: "time_point", action: "set_series", text: "set time point series to 1, 2, 4" },
  { domain: "time_point", action: "transform_series", text: "transform time point series rotate by 2" },
  { domain: "time_point", action: "map", text: "map time point from beats to seconds" },
  { domain: "timbre", action: "adjust", text: "make bass warmer" },
  { domain: "timbre", action: "adjust", text: "make bass brighter" },
  { domain: "timbre", action: "adjust", text: "make bass punchier" },
  { domain: "timbre", action: "adjust", text: "make bass wider" },
  { domain: "timbre", action: "adjust", text: "make bass farther" },
  { domain: "timbre", action: "adjust", text: "make bass spacious" },
  { domain: "timbre", action: "adjust", text: "make bass energetic" },
  { domain: "timbre", action: "adjust", text: "make bass tighter" },
  { domain: "timbre", action: "adjust_many", text: "make bass warmer brighter" }
];

for (const { domain, action, text } of cases) {
  test(`parses ${domain}.${action}: ${text}`, () => {
    const result = parseTextToIntents(text);

    assert.equal(result.errors, undefined);
    assert.equal(result.intents.length, 1);
    assert.equal(result.intents[0].domain, domain);
    assert.equal(result.intents[0].intent.action, action);
  });
}

const selectorKeys = (value: unknown): string[] =>
  !value || typeof value !== "object" ? [] : Object.entries(value).flatMap(([key, entry]) =>
    [...(/^(?:track|clip|scene)_id$/.test(key) ? [key] : []), ...selectorKeys(entry)]);

test("every parsed intent becomes a MIP 0.3 envelope that validates, with unique ids and the given source", () => {
  const intents = cases.flatMap(({ text }) => parseTextToIntents(text).intents);
  const { envelopes, issues } = validateAndNormalize(intents, "speech");

  assert.equal(issues, undefined);
  assert.equal(envelopes.length, cases.length);
  assert.equal(new Set(envelopes.map((envelope) => envelope.id)).size, envelopes.length);
  for (const [index, envelope] of envelopes.entries()) {
    assert.ok(EnvelopeSchema.safeParse(envelope).success, cases[index].text);
    assert.equal(envelope.version, "0.3");
    assert.equal(envelope.source, "speech");
    assert.equal(typeof envelope.timestamp, "number");
    assert.deepEqual({ domain: envelope.domain, intent: envelope.intent }, intents[index]);
  }
});

test("parsing never emits track_id, clip_id or scene_id selectors", () => {
  for (const { text } of cases) {
    assert.deepEqual(selectorKeys(parseTextToIntents(text).intents), [], text);
  }
});