import assert from "node:assert/strict";
import test from "node:test";
import { parseTextToIntents } from "../src/nlp/parser/intentParser.js";
import { EnvelopeSchema, IntentSchema } from "musical-intent-protocol";
import { validateAndNormalize } from "../src/validation/validator.js";

test("parses multiple clauses into validated intents", () => {
  const result = parseTextToIntents("set tempo to 128 and play");

  assert.equal(result.errors, undefined);
  assert.deepEqual(result.intents, [
    { domain: "transport", intent: { action: "set_tempo", bpm: 128 } },
    { domain: "transport", intent: { action: "play" } }
  ]);
});

test("parses a role-specific track creation", () => {
  const result = parseTextToIntents("create bass track");

  assert.equal(result.errors, undefined);
  assert.deepEqual(result.intents, [
    { domain: "structure", intent: { action: "create_track", role: "bass" } }
  ]);
});

test("creates Audio, MIDI, and Return tracks without requiring a musical role", () => {
  assert.deepEqual(parseTextToIntents("create audio track").intents, [{
    domain: "structure", intent: { action: "create_track", type: "audio" },
  }]);
  assert.deepEqual(parseTextToIntents("create MIDI track").intents, [{
    domain: "structure", intent: { action: "create_track", type: "midi" },
  }]);
  assert.deepEqual(parseTextToIntents("create return track").intents, [{
    domain: "structure", intent: { action: "create_track", type: "return" },
  }]);
  assert.deepEqual(parseTextToIntents("create track").clarifications, [
    "Should I create an Audio, MIDI, or Return track?",
  ]);
});

test("uses the selected track for an unnamed track rename", () => {
  assert.deepEqual(parseTextToIntents("rename track to vocals", {
    selectedTrack: "Guitar",
    tracks: [{ index: 0, name: "Guitar" }],
  }).intents, [{
    domain: "structure",
    intent: { action: "rename_track", target: { track_name: "Guitar" }, name: "vocals" },
  }]);
  assert.deepEqual(parseTextToIntents("rename track to vocals").clarifications, [
    "Which track should I rename?",
  ]);
});

test("returns a structured error for unrecognized text", () => {
  const result = parseTextToIntents("do something surprising");

  assert.deepEqual(result.intents, []);
  assert.deepEqual(result.errors, ['Unrecognized intent: "do something surprising"']);
});

test("ignores empty clauses", () => {
  assert.deepEqual(parseTextToIntents(" ; \n and then "), { intents: [], errors: undefined });
});

test("preserves optional structure and analysis fields", () => {
  assert.deepEqual(parseTextToIntents("duplicate track bass as bass copy").intents[0], {
    domain: "structure",
    intent: { action: "duplicate_track", target: { track_name: "bass" }, name: "bass copy" }
  });
  assert.deepEqual(parseTextToIntents("summarize bass in detail").intents[0], {
    domain: "analysis",
    intent: { action: "summarize", target: { role: "bass" }, detail: "detailed" }
  });
  assert.deepEqual(parseTextToIntents("query what changed as text").intents[0], {
    domain: "analysis",
    intent: { action: "query", question: "what changed", format: "text" }
  });
});

test("preserves series values and nested note edit operations", () => {
  assert.deepEqual(parseTextToIntents("set pitch series to 60, 62, 64").intents[0], {
    domain: "pitch",
    intent: { action: "set_series", series: [60, 62, 64] }
  });

  assert.deepEqual(parseTextToIntents("transform pitch series rotate by 2").intents[0], {
    domain: "pitch",
    intent: { action: "transform_series", operation: "rotate", amount: 2 }
  });

  assert.deepEqual(parseTextToIntents("edit note C4 in piano set velocity to 0.8").intents[0], {
    domain: "music",
    intent: {
      action: "edit_notes",
      target: { role: "piano" },
      selection: { pitches: ["C4"] },
      operation: { type: "set_velocity", velocity: 0.8 }
    }
  });
});

test("parses explicit MIP device parameters and validates numeric values", () => {
  assert.deepEqual(parseTextToIntents("increase attack on Compressor on the bass track by 5 ms"), {
    intents: [{
      domain: "parameters",
      intent: {
        action: "increase",
        target: { role: "bass", device_name: "Compressor", parameter_name: "attack" },
        amount: 5,
        unit: "ms"
      }
    }],
    errors: undefined
  });
  assert.deepEqual(parseTextToIntents("set volume on vocals to -6 dB").intents, [{
    domain: "parameters",
    intent: { action: "set", target: { role: "vocal", parameter_name: "volume" }, amount: -6, unit: "db" }
  }]);
  assert.ok(parseTextToIntents("increase attack on bass").clarifications?.length);
});

test("resolves device objects separately from track destinations", () => {
  for (const preposition of ["on", "in", "to", "onto", "into"]) {
    assert.deepEqual(parseTextToIntents(`add a reverb ${preposition} the bass track`).intents, [{
      domain: "structure",
      intent: { action: "load_device", target: { role: "bass" }, device: "reverb", kind: "effect" }
    }]);
  }
  assert.deepEqual(parseTextToIntents("load piano on drums").intents, [{
    domain: "structure",
    intent: { action: "load_device", target: { role: "drums" }, device: "piano", kind: "instrument" }
  }]);
  assert.deepEqual(parseTextToIntents("trigger clip bass on piano").intents, [{
    domain: "performance",
    intent: { action: "trigger_clip", target: { role: "piano" }, clip_name: "bass" }
  }]);
  assert.ok(parseTextToIntents("load a compressor, and EQ Eight, and a reverb on Guitar").errors?.length);
});

test("keeps source and destination values distinct from targets", () => {
  assert.deepEqual(parseTextToIntents("map pitch from bass to lead").intents, [{
    domain: "pitch", intent: { action: "map", source: "bass", destination: "lead" }
  }]);
  assert.deepEqual(parseTextToIntents("remove note Bb4 from piano").intents, [{
    domain: "music",
    intent: { action: "remove_notes", target: { role: "piano" }, selection: { pitches: ["Bb4"] } }
  }]);
  assert.deepEqual(parseTextToIntents("increase attack with Compressor on bass by 5 ms").intents, [{
    domain: "parameters",
    intent: {
      action: "increase",
      target: { role: "bass", device_name: "Compressor", parameter_name: "attack" },
      amount: 5,
      unit: "ms"
    }
  }]);
  assert.deepEqual(parseTextToIntents("set pitch series to 60, 62 on drums").intents, [{
    domain: "pitch", intent: { action: "set_series", series: [60, 62], target: { role: "drums" } }
  }]);
  assert.deepEqual(parseTextToIntents("set chord Cmaj7 on drums").intents, [{
    domain: "harmony", intent: { action: "set_chord", chord: "Cmaj7", target: { role: "drums" } }
  }]);
  assert.deepEqual(parseTextToIntents("swing 0.6 on bass").intents, [{
    domain: "rhythm", intent: { action: "set_swing", amount: 0.6, target: { role: "bass" } }
  }]);
});

test("preserves command order and only resolves adjacent unambiguous track references", () => {
  assert.deepEqual(parseTextToIntents("mute bass, then solo it and play").intents, [
    { domain: "structure", intent: { action: "mute", target: { role: "bass" } } },
    { domain: "structure", intent: { action: "solo", target: { role: "bass" } } },
    { domain: "transport", intent: { action: "play" } }
  ]);
  assert.deepEqual(parseTextToIntents("mute bass and solo drums").intents, [
    { domain: "structure", intent: { action: "mute", target: { role: "bass" } } },
    { domain: "structure", intent: { action: "solo", target: { role: "drums" } } }
  ]);
  assert.deepEqual(parseTextToIntents("mute bass, solo drums").intents, [
    { domain: "structure", intent: { action: "mute", target: { role: "bass" } } },
    { domain: "structure", intent: { action: "solo", target: { role: "drums" } } }
  ]);
  assert.deepEqual(parseTextToIntents("mute track \"bass and drums\"").intents, [{
    domain: "structure", intent: { action: "mute", target: { track_name: "bass and drums" } }
  }]);
  assert.equal(parseTextToIntents("make bass warmer and brighter").intents[0]?.intent.action, "adjust_many");
});

test("normalizes spoken variants and word numbers into executable MIP intents", () => {
  assert.deepEqual(parseTextToIntents("start playback").intents, [
    { domain: "transport", intent: { action: "play" } }
  ]);
  assert.deepEqual(parseTextToIntents("change tempo to one hundred twenty eight BPM").intents, [
    { domain: "transport", intent: { action: "set_tempo", bpm: 128 } }
  ]);
  assert.deepEqual(parseTextToIntents("turn the volume down on drums by 2 decibels").intents, [
    {
      domain: "parameters",
      intent: { action: "decrease", target: { role: "drums", parameter_name: "volume" }, amount: 2, unit: "db" }
    }
  ]);
  assert.deepEqual(parseTextToIntents("create MIDI bass track and load a piano onto it", { tracks: [] }).intents, [
    { domain: "structure", intent: { action: "create_track", role: "bass", type: "midi" } },
    { domain: "structure", intent: { action: "load_device", target: { role: "bass" }, device: "piano", kind: "instrument" } }
  ]);
});

test("resolves live track names, ASR near-matches, selected context, and device relationships", () => {
  const context = {
    tracks: [
      { index: 0, name: "808 Drums", devices: ["Glue Compressor"], clips: [null, "Fill"], mute: false },
      { index: 1, name: "Bass", devices: ["Compressor"] }
    ],
    scenes: [{ index: 0, name: "Chorus" }],
    selectedTrack: "808 Drums",
    selectedDevice: "Glue Compressor"
  };
  assert.deepEqual(parseTextToIntents("mute 808 Drumz then solo it", context).intents, [
    { domain: "structure", intent: { action: "mute", target: { track_name: "808 Drums" } } },
    { domain: "structure", intent: { action: "solo", target: { track_name: "808 Drums" } } }
  ]);
  assert.deepEqual(parseTextToIntents("increase attack by five milliseconds", context).intents, [
    {
      domain: "parameters",
      intent: {
        action: "increase",
        target: {
          track_name: "808 Drums",
          device_name: "Glue Compressor",
          parameter_name: "attack"
        },
        amount: 5,
        unit: "ms"
      }
    }
  ]);
  assert.deepEqual(parseTextToIntents("set volume to -6 dB", context).intents, [
    {
      domain: "parameters",
      intent: {
        action: "set",
        target: { track_name: "808 Drums", parameter_name: "volume" },
        amount: -6,
        unit: "db"
      }
    }
  ]);
  assert.deepEqual(parseTextToIntents("mute bass", context).intents, [
    { domain: "structure", intent: { action: "mute", target: { track_name: "Bass" } } }
  ]);
  assert.deepEqual(parseTextToIntents("select device Glue Compressor on 808 Drumz", context).intents, [
    { domain: "structure", intent: { action: "select_device", target: { track_name: "808 Drums" }, device_name: "Glue Compressor" } }
  ]);
  assert.deepEqual(parseTextToIntents("rename device Glue Compressor on 808 Drums to Glue", context).intents, [
    { domain: "structure", intent: { action: "rename_device", target: { track_name: "808 Drums" }, device_name: "Glue Compressor", name: "Glue" } }
  ]);
  assert.deepEqual(parseTextToIntents("delete device Glue Compressor on 808 Drums", context).intents, [
    { domain: "structure", intent: { action: "delete_device", target: { track_name: "808 Drums" }, device_name: "Glue Compressor" } }
  ]);
  const priorContext = {
    ...context,
    selectedTrack: "Bass",
    previousIntent: {
      domain: "structure" as const,
      intent: { action: "select_track" as const, target: { track_name: "808 Drums" } }
    }
  };
  assert.deepEqual(parseTextToIntents("mute it", priorContext).intents, [
    { domain: "structure", intent: { action: "mute", target: { track_name: "808 Drums" } } }
  ]);
  assert.deepEqual(parseTextToIntents("toggle mute 808 Drums", context).intents, [
    { domain: "structure", intent: { action: "mute", target: { track_name: "808 Drums" } } }
  ]);
  assert.deepEqual(parseTextToIntents("launch scene Choruz", context).intents, [
    { domain: "performance", intent: { action: "trigger_scene", scene_name: "Chorus" } }
  ]);
  assert.deepEqual(parseTextToIntents("launch clip Fill on 808 Drumz", context).intents, [
    {
      domain: "performance",
      intent: { action: "trigger_clip", target: { track_name: "808 Drums" }, clip_name: "Fill" }
    }
  ]);
  const duplicateNames = { tracks: [{ index: 0, name: "Bass" }, { index: 1, name: "Bass" }] };
  assert.ok(parseTextToIntents("mute bass", duplicateNames).errors?.length);
});

test("asks for required information instead of treating incomplete commands as executable", () => {
  for (const text of ["create track", "mute", "load reverb", "set tempo", "increase attack on bass", "search browser for", "load selected browser item"]) {
    const result = parseTextToIntents(text);
    assert.deepEqual(result.intents, [], text);
    assert.ok(result.clarifications?.length, text);
    assert.equal(result.errors, undefined, text);
  }
  const missingDevice = parseTextToIntents("increase attack on bass by 5 ms");
  assert.deepEqual(missingDevice.intents, []);
  assert.deepEqual(missingDevice.clarifications, ["Which device should I adjust? Name it, for example 'Compressor'."]);
});

test("rejects ambiguous, unsupported, or incomplete instructions atomically", () => {
  for (const text of [
    "move the synth from track two to track four",
    "duplicate the bass track and move it below the drums",
    "turn down the volume on the drums and increase the reverb on the vocals",
    "duplicate bass and solo it",
    "trigger clip bass",
    "quantize bass across drums",
    "mute bass between drums and vocals",
    "play backwards",
    "play and",
    "mute bass then",
    "set tempo to 120 across drums",
    "swing 0.6 across drums",
    "set key D imaginary",
    "edit note C4 in piano set velocity to 0.8 on drums",
    "mute track \"bass"
  ]) {
    const result = parseTextToIntents(text);
    assert.ok(result.errors?.length || result.clarifications?.length, text);
    assert.deepEqual(result.intents, [], text);
  }

  assert.deepEqual(parseTextToIntents("mute track two").intents, [
    { domain: "structure", intent: { action: "mute", target: { track_name: "2" } } }
  ]);
  assert.equal(parseTextToIntents("mute bass and play and solo it").intents.length, 3);
  assert.equal(parseTextToIntents("load unknown on bass").intents[0]?.intent.action, "load_device");
});

test("uses requested quantization strength and rejects conflicting track relationships", () => {
  assert.deepEqual(parseTextToIntents("quantize bass strength 0.5").intents, [{
    domain: "music", intent: { action: "quantize", target: { role: "bass" }, strength: 0.5 }
  }]);
  assert.ok(parseTextToIntents("add reverb to bass with drums").errors);
});

test("generates concrete MIDI notes and expands compound organization workflows", () => {
  assert.deepEqual(
    parseTextToIntents("add C major chord at beat 2 with 2 beat notes to piano").intents,
    [{
      domain: "music",
      intent: {
        action: "add_notes",
        target: { role: "piano" },
        notes: [
          { pitch: "C4", start_beats: 2, duration_beats: 2 },
          { pitch: "E4", start_beats: 2, duration_beats: 2 },
          { pitch: "G4", start_beats: 2, duration_beats: 2 },
        ],
      },
    }],
  );
  assert.deepEqual(
    parseTextToIntents("add C minor pentatonic scale at beat 0 on piano").intents[0]?.intent,
    {
      action: "add_notes",
      target: { role: "piano" },
      notes: [
        { pitch: "C4", start_beats: 0, duration_beats: 0.5 },
        { pitch: "D#4", start_beats: 0.5, duration_beats: 0.5 },
        { pitch: "F4", start_beats: 1, duration_beats: 0.5 },
        { pitch: "G4", start_beats: 1.5, duration_beats: 0.5 },
        { pitch: "A#4", start_beats: 2, duration_beats: 0.5 },
        { pitch: "C5", start_beats: 2.5, duration_beats: 0.5 },
      ],
    },
  );
  assert.deepEqual(
    parseTextToIntents("hide bass and route it output to master and play").intents,
    [
      {
        domain: "structure",
        intent: { action: "set_track_visibility", target: { role: "bass" }, visible: false },
      },
      {
        domain: "structure",
        intent: {
          action: "set_track_routing",
          target: { role: "bass" },
          direction: "output",
          routing: "master",
        },
      },
      { domain: "transport", intent: { action: "play" } },
    ],
  );
});

test("interprets ordered clauses with shared, explicit, and fuzzy track targets", () => {
  const context = {
    tracks: [
      { index: 0, name: "808 Drums", mute: false, solo: false },
      { index: 1, name: "Bass", mute: false, solo: false },
    ],
    selectedTrack: "Bass",
  };
  const result = parseTextToIntents("mute 808 Drumz, also solo and then unmute it; start playback", context);
  assert.deepEqual(result.intents, [
    { domain: "structure", intent: { action: "mute", target: { track_name: "808 Drums" } } },
    { domain: "structure", intent: { action: "solo", target: { track_name: "808 Drums" } } },
    { domain: "structure", intent: { action: "unmute", target: { track_name: "808 Drums" } } },
    { domain: "transport", intent: { action: "play" } },
  ]);
  assert.deepEqual(parseTextToIntents("rename track two to guitar and delete track one", context).intents, [
    { domain: "structure", intent: { action: "rename_track", target: { track_name: "2" }, name: "guitar" } },
    { domain: "structure", intent: { action: "remove_track", target: { track_name: "1" } } },
  ]);
  assert.deepEqual(parseTextToIntents("rename bass to low bass and arm it", context).intents, [
    { domain: "structure", intent: { action: "rename_track", target: { track_name: "Bass" }, name: "low bass" } },
    { domain: "structure", intent: { action: "arm_track", target: { track_name: "low bass" } } },
  ]);
  assert.deepEqual(parseTextToIntents("mute bass and move it below guitar", context).intents, [
    { domain: "structure", intent: { action: "mute", target: { track_name: "Bass" } } },
    {
      domain: "structure",
      intent: {
        action: "move_track",
        target: { track_name: "Bass" },
        destination: { relative_to: { role: "guitar" }, placement: "after" },
      },
    },
  ]);
  const normalized = validateAndNormalize(result.intents, "test");
  assert.equal(normalized.issues, undefined);
  assert.equal(normalized.envelopes.length, result.intents.length);
  for (const [index, envelope] of normalized.envelopes.entries()) {
    assert.ok(IntentSchema.safeParse(result.intents[index]).success);
    assert.ok(EnvelopeSchema.safeParse(envelope).success);
    assert.deepEqual({ domain: envelope.domain, intent: envelope.intent }, result.intents[index]);
  }
});

test("projects repeated track toggles without modifying session state", () => {
  const context = { tracks: [{ index: 0, name: "Bass", mute: false }], selectedTrack: "Bass" };
  assert.deepEqual(parseTextToIntents("mute bass and toggle mute it and toggle mute it", context).intents, [
    { domain: "structure", intent: { action: "mute", target: { track_name: "Bass" } } },
    { domain: "structure", intent: { action: "unmute", target: { track_name: "Bass" } } },
    { domain: "structure", intent: { action: "mute", target: { track_name: "Bass" } } },
  ]);
  assert.equal(context.tracks[0].mute, false);
});

test("rejects unsafe dependencies and invalid compound clauses atomically", () => {
  const context = {
    tracks: [{ index: 0, name: "Bass" }, { index: 1, name: "Guitar" }],
    selectedTrack: "Bass",
  };
  for (const text of [
    "create a MIDI track and name it drums",
    "create bass track and arm it",
    "duplicate the guitar track, rename the copy lead and arm it",
    "load reverb and mute it",
    "load reverb and reduce gain by 5",
    "load reverb and reduce gain on bass by 5",
    "delete track 1 and mute track 2",
    "mute bass and increase volume to 5",
    "mute bass also",
  ]) {
    const result = parseTextToIntents(text, context);
    assert.deepEqual(result.intents, [], text);
    assert.ok(result.errors?.length || result.clarifications?.length, text);
  }
  assert.deepEqual(parseTextToIntents("create bass track and delete it").intents, []);
});