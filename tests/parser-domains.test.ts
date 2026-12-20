import assert from "node:assert/strict";
import test from "node:test";
import { parseTextToIntents } from "../src/nlp/parser/intentParser.js";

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
  { domain: "performance", action: "trigger_scene", text: "trigger scene chorus" },
  { domain: "performance", action: "trigger_clip", text: "trigger clip bass on piano" },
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
  { domain: "time_point", action: "map", text: "map time point from beats to seconds" }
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