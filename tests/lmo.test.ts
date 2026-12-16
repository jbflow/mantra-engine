import assert from "node:assert/strict";
import test from "node:test";
import { MantraEngine } from "../src/index.js";

const state = (overrides: Record<string, unknown> = {}) => ({
  session_id: "session",
  visible_track_ids: ["bass", "lead"],
  entities: [
    { id: "bass", type: "track", name: "Bass", parent_id: "session", index: 0 },
    { id: "lead", type: "track", name: "Lead", parent_id: "session", index: 1 },
    { id: "rack", type: "device", name: "Rack", parent_id: "bass", index: 0 },
    { id: "chain", type: "chain", name: "Chain", parent_id: "rack", index: 0 },
    { id: "synth", type: "device", name: "Synth", parent_id: "chain", index: 0 },
    { id: "eq", type: "device", name: "EQ", parent_id: "bass", index: 1 },
    { id: "cutoff", type: "parameter", name: "Cutoff", parent_id: "synth", index: 0,
      display_value: 1000, is_quantized: false },
    { id: "eq-cutoff", type: "parameter", name: "Cutoff", parent_id: "eq", index: 0,
      display_value: 200, is_quantized: false },
  ],
  tracks: [
    { index: 0, name: "Bass", devices: ["Rack"], clips: [], mute: false, solo: false, arm: false },
    { index: 1, name: "Lead", devices: [], clips: [], mute: false, solo: false, arm: false },
  ],
  scenes: [],
  selected_track: "Bass",
  selected_track_id: "bass",
  selected_device: "Synth",
  selected_device_id: "synth",
  selected_scene_id: null,
  selected_clip_id: null,
  ...overrides,
});

test("initializes LMO from the Live selection and retains authoritative nested identity across renames", () => {
  const engine = new MantraEngine();
  engine.syncLiveState(state());

  assert.equal(engine.lastMusicalObject?.reference.entityId, "synth");
  assert.deepEqual(engine.lastMusicalObject?.ancestors.map(({ entityId }) => entityId), [
    "chain", "rack", "bass",
  ]);

  engine.syncLiveState(state({
    entities: state().entities.map((entity) =>
      entity.id === "synth" ? { ...entity, name: "Wavetable", index: 1 } : entity),
    selected_device: "Wavetable",
  }));
  assert.equal(engine.lastMusicalObject?.reference.entityId, "synth");
  assert.equal(engine.lastMusicalObject?.name, "Wavetable");
});

test("updates LMO only after successful execution and resolves parameter identity", () => {
  const engine = new MantraEngine();
  engine.syncLiveState(state());

  const parsed = engine.parseText("increase cutoff");
  assert.equal(parsed.intents.length, 1);
  engine.recordExecution(parsed.intents[0], "error");
  assert.equal(engine.lastMusicalObject?.reference.entityId, "synth");

  engine.recordExecution(parsed.intents[0], "ok");
  assert.equal(engine.lastMusicalObject?.reference.entityId, "cutoff");
  assert.equal(engine.lastMusicalObject?.reference.parent?.entityId, "synth");
});

test("Live selection changes supersede command context and stale objects are invalidated", () => {
  const engine = new MantraEngine();
  engine.syncLiveState(state());

  const mute = engine.parseText("mute Bass").intents[0];
  engine.recordExecution(mute, "ok");
  assert.equal(engine.lastMusicalObject?.reference.entityId, "bass");

  engine.syncLiveState(state({
    selected_track: "Lead",
    selected_track_id: "lead",
    selected_device: null,
    selected_device_id: null,
  }));
  assert.equal(engine.lastMusicalObject?.reference.entityId, "lead");

  engine.syncLiveState(state({
    entities: state().entities.filter((entity) => entity.id !== "lead"),
    visible_track_ids: ["bass"],
    tracks: [state().tracks[0]],
    selected_track: "Lead",
    selected_track_id: "lead",
    selected_device: null,
    selected_device_id: null,
  }));
  assert.equal(engine.lastMusicalObject, null);
});

test("an explicit target overrides prior LMO context", () => {
  const engine = new MantraEngine();
  engine.syncLiveState(state());
  engine.recordExecution(engine.parseText("mute Bass").intents[0], "ok");

  const explicit = engine.parseText("mute Lead");
  assert.deepEqual(explicit.intents[0], {
    domain: "structure",
    intent: { action: "mute", target: { track_name: "Lead" } },
  });
  engine.recordExecution(explicit.intents[0], "ok");
  assert.equal(engine.lastMusicalObject?.reference.entityId, "lead");
});

test("uses Live selection as an implicit track target without overriding explicit targets", () => {
  const engine = new MantraEngine();
  engine.syncLiveState(state({
    selected_device: null,
    selected_device_id: null,
  }));
  assert.deepEqual(engine.parseText("load Compressor").intents[0]?.intent, {
    action: "load_device",
    target: { track_name: "Bass" },
    device: "Compressor",
    kind: "effect",
  });
  assert.deepEqual(engine.parseText("load Compressor on Lead").intents[0]?.intent, {
    action: "load_device",
    target: { track_name: "Lead" },
    device: "Compressor",
    kind: "effect",
  });
  assert.deepEqual(engine.parseText("rename track to Low Bass").intents[0]?.intent, {
    action: "rename_track",
    target: { track_name: "Bass" },
    name: "Low Bass",
  });
});

test("loads implicit instruments on the selected MIDI track and preserves explicit destinations", () => {
  const engine = new MantraEngine();
  engine.syncLiveState(state({
    entities: state().entities.map((entity) =>
      entity.id === "bass" ? { ...entity, kind: "midi" } : entity),
    selected_device: null,
    selected_device_id: null,
  }));
  assert.deepEqual(engine.parseText("load piano").intents[0]?.intent, {
    action: "load_device",
    target: { track_name: "Bass" },
    device: "piano",
    kind: "instrument",
  });

  engine.syncLiveState(state({
    entities: state().entities.map((entity) =>
      entity.id === "bass" ? { ...entity, kind: "audio" } : entity),
    selected_device: null,
    selected_device_id: null,
  }));
  assert.deepEqual(engine.parseText("load piano").clarifications, [
    "Which MIDI track should I load that instrument onto?",
  ]);
  assert.deepEqual(engine.parseText("load piano on Lead").intents[0]?.intent.target, {
    track_name: "Lead",
  });
  assert.deepEqual(engine.parseText("load Compressor").intents[0]?.intent.target, {
    track_name: "Bass",
  });
});

test("asks for clarification when selection cannot identify a unique target", () => {
  const engine = new MantraEngine();
  engine.syncLiveState(state({
    entities: [
      { id: "bass", type: "track", name: "Bass", parent_id: "session", index: 0 },
      { id: "bass-copy", type: "track", name: "Bass", parent_id: "session", index: 1 },
    ],
    visible_track_ids: ["bass", "bass-copy"],
    tracks: [{ index: 0, name: "Bass" }, { index: 1, name: "Bass" }],
    selected_device: null,
    selected_device_id: null,
  }));

  assert.deepEqual(engine.parseText("load Compressor").intents, []);
  assert.ok(engine.parseText("load Compressor").clarifications?.length);
});

test("blocks contextual commands during execution and invalidates hidden LMO targets", () => {
  const engine = new MantraEngine();
  engine.syncLiveState(state({ selected_device: null, selected_device_id: null }));

  const create = engine.parseText("create midi synth track").intents;
  engine.beginExecution(create);
  assert.deepEqual(engine.parseText("solo it").clarifications, [
    "That action is still running. Please retry after Live synchronizes.",
  ]);
  assert.deepEqual(engine.parseText("launch it").clarifications, [
    "That action is still running. Please retry after Live synchronizes.",
  ]);
  engine.cancelPendingExecutions(create);

  engine.syncLiveState(state({ visible_track_ids: ["lead"] }));
  assert.equal(engine.lastMusicalObject, null);
  assert.deepEqual(engine.parseText("solo it").clarifications, [
    "Which track or device should I use?",
  ]);
});

test("resolves loaded devices after Live synchronizes the successful operation", () => {
  const engine = new MantraEngine();
  engine.syncLiveState(state({ selected_device: null, selected_device_id: null }));

  const load = engine.parseText("load Serum on Bass").intents[0];
  engine.recordExecution(load, "ok", { device: "Serum" });
  assert.equal(engine.lastMusicalObject?.reference.entityId, "bass");

  engine.syncLiveState(state({
    entities: [...state().entities, {
      id: "serum", type: "device", name: "Serum", parent_id: "bass", index: 1,
    }],
    selected_device: "Serum",
    selected_device_id: "serum",
  }));
  assert.equal(engine.lastMusicalObject?.reference.entityId, "serum");
  assert.equal(engine.lastMusicalObject?.source, "execution");
});

test("contextual parameter repeats and selected-clip launches remain in the engine", () => {
  const engine = new MantraEngine();
  engine.syncLiveState(state());

  const adjustment = engine.parseText("turn the cutoff down");
  assert.equal(adjustment.intents[0]?.domain, "parameters");
  engine.recordExecution(adjustment.intents[0], "ok");
  assert.deepEqual(engine.parseText("a bit more").intents, adjustment.intents);

  const clipSnapshot = state({
    entities: [
      ...state().entities,
      { id: "scene", type: "scene", name: "Verse", parent_id: "session", index: 1 },
      { id: "slot", type: "clip_slot", name: "Slot", parent_id: "bass", index: 1 },
      { id: "clip", type: "clip", name: "Verse", parent_id: "slot", index: 1, location: "session" },
    ],
    selected_clip_id: "clip",
    selected_scene_id: "scene",
  });
  engine.syncLiveState(clipSnapshot);
  assert.equal(engine.lastMusicalObject?.reference.entityId, "clip");
  assert.deepEqual(engine.parseText("launch it").intents, [{
    domain: "performance",
    intent: { action: "trigger_clip", target: { track_name: "Bass" }, clip_name: "2" },
  }]);
  assert.deepEqual(engine.parseText("launch the scene").intents, [{
    domain: "performance",
    intent: { action: "trigger_scene", scene_name: "2" },
  }]);
  assert.deepEqual(engine.parseText("duplicate that scene").intents, [{
    domain: "structure",
    intent: { action: "duplicate_scene", target: { scene_name: "Verse" } },
  }]);
  assert.deepEqual(engine.parseText("play then delete it").intents, [
    { domain: "transport", intent: { action: "play" } },
    { domain: "structure", intent: { action: "delete_clip", target: { track_name: "Bass", clip_name: "Verse" } } },
  ]);
  assert.deepEqual(engine.parseText("play then launch it").intents, [
    { domain: "transport", intent: { action: "play" } },
    { domain: "performance", intent: { action: "trigger_clip", target: { track_name: "Bass" }, clip_name: "2" } },
  ]);
});

test("resolves compound parameter clauses using the prior track and existing Live state", () => {
  const engine = new MantraEngine();
  engine.syncLiveState(state());
  assert.deepEqual(engine.parseText("select bass and reduce cutoff and start playback").intents, [
    { domain: "structure", intent: { action: "select_track", target: { track_name: "Bass" } } },
    {
      domain: "parameters",
      intent: {
        action: "decrease",
        target: { track_name: "Bass", device_name: "Synth", parameter_index: 0 },
        amount: 10,
        relative_steps: true,
      },
    },
    { domain: "transport", intent: { action: "play" } },
  ]);
  const unresolved = engine.parseText("select bass, load EQ and reduce cutoff");
  assert.deepEqual(unresolved.intents, []);
  assert.ok(unresolved.clarifications?.length);
});

test("does not bypass pending context or an audio-track instrument guard in a compound", () => {
  const engine = new MantraEngine();
  engine.syncLiveState(state({
    entities: state().entities.map((entity) =>
      entity.id === "bass" ? { ...entity, kind: "audio" } : entity),
    selected_device: null,
    selected_device_id: null,
  }));
  assert.deepEqual(engine.parseText("select bass and load piano").intents, []);
  assert.ok(engine.parseText("select bass and load piano").clarifications?.length);
  const pending = engine.parseText("create MIDI track").intents;
  engine.beginExecution(pending);
  assert.deepEqual(engine.parseText("play and solo it").intents, []);
  assert.ok(engine.parseText("play and solo it").clarifications?.length);
});

test("does not resolve pronouns against a non-track LMO or retain a deleted object", () => {
  const engine = new MantraEngine();
  engine.syncLiveState(state());
  engine.recordExecution(engine.parseText("increase cutoff").intents[0], "ok");

  assert.deepEqual(engine.parseText("delete it").intents, []);
  assert.deepEqual(engine.parseText("delete it").clarifications, ["Which track or device should I use?"]);

  const trackContext = state({
    selected_device: null,
    selected_device_id: null,
  });
  engine.syncLiveState(trackContext);
  const remove = engine.parseText("delete Bass").intents[0];
  engine.recordExecution(remove, "ok");
  assert.equal(engine.lastMusicalObject, null);
});

test("resolves selected nested parameters and refuses ambiguity while using default steps and stale focus", () => {
  const engine = new MantraEngine();
  engine.syncLiveState(state());
  const nested = engine.parseText("increase cutoff");
  assert.deepEqual(nested.intents[0]?.intent.target, {
    track_name: "Bass",
    device_name: "Synth",
    parameter_index: 0,
  });
  engine.recordExecution(nested.intents[0], "ok");
  const replaced = state({
    entities: state().entities.map((entity) =>
      entity.id === "cutoff" ? { ...entity, id: "replacement" } : entity),
  });
  engine.syncLiveState(replaced);
  assert.deepEqual(engine.parseText("a bit more").clarifications, [
    "Which parameter should I adjust, and by how much?",
  ]);

  const zeroValue = state({
    entities: state().entities.map((entity) =>
      entity.id === "cutoff" ? { ...entity, display_value: 0 } : entity),
  });
  engine.syncLiveState(zeroValue);
  assert.deepEqual(engine.parseText("turn cutoff down").intents[0]?.intent, {
    action: "decrease",
    target: { track_name: "Bass", device_name: "Synth", parameter_index: 0 },
    amount: 10,
    relative_steps: true,
  });

  const quantized = state({
    entities: state().entities.map((entity) =>
      entity.id === "cutoff" ? { ...entity, is_quantized: true } : entity),
  });
  engine.syncLiveState(quantized);
  assert.equal(engine.parseText("turn cutoff down").intents[0]?.intent.amount, 10);
});

test("uses selected-device and device-name context for spoken parameter references", () => {
  const snapshot = state({
    entities: [
      ...state().entities,
      { id: "reverb", type: "device", name: "Hybrid Reverb", parent_id: "bass", index: 2 },
      { id: "drywet", type: "parameter", name: "Dry/Wet", parent_id: "reverb", index: 0,
        display_value: 40, is_quantized: false },
      { id: "freq", type: "parameter", name: "Frequency", parent_id: "synth", index: 1,
        display_value: 1000, is_quantized: false },
    ],
    selected_device: "Hybrid Reverb",
    selected_device_id: "reverb",
  });

  test("falls back to explicit parser targets when Live has no selected track context", () => {
    const engine = new MantraEngine();
    engine.syncLiveState({
      session_id: "session",
      entities: [],
      visible_track_ids: [],
      tracks: [],
      scenes: [],
      selected_track_id: null,
      selected_device_id: null,
      selected_scene_id: null,
      selected_clip_slot_id: null,
      selected_clip_id: null,
    });

    assert.deepEqual(
      engine.parseText("increase attack on Compressor on the bass track by 5 ms").intents,
      [{
        domain: "parameters",
        intent: {
          action: "increase",
          target: { role: "bass", device_name: "Compressor", parameter_name: "attack" },
          amount: 5,
          unit: "ms",
        },
      }],
    );
  });
  const engine = new MantraEngine();
  engine.syncLiveState(snapshot);

  const dryWet = engine.parseText("increase the dry wet").intents[0];
  assert.deepEqual(dryWet.intent.target, {
    track_name: "Bass", device_index: 2, parameter_index: 0,
  });
  assert.equal(dryWet.intent.amount, 10);
  engine.recordExecution(dryWet, "ok");
  assert.deepEqual(engine.parseText("a bit more").intents, [dryWet]);

  const reverb = engine.parseText("turn up the reverb").intents[0];
  assert.deepEqual(reverb.intent.target, {
    track_name: "Bass", device_index: 2, parameter_index: 0,
  });

  const guitarSnapshot = state({
    entities: [
      { id: "guitar", type: "track", name: "Guitar", parent_id: "session", index: 0 },
      { id: "compressor", type: "device", name: "Compressor", parent_id: "guitar", index: 0 },
      { id: "attack", type: "parameter", name: "Attack", parent_id: "compressor", index: 0,
        display_value: 10, is_quantized: false },
    ],
    visible_track_ids: ["guitar"],
    tracks: [{ index: 0, name: "Guitar", devices: ["Compressor"], clips: [],
      mute: false, solo: false, arm: false }],
    selected_track: "Guitar",
    selected_track_id: "guitar",
    selected_device: "Compressor",
    selected_device_id: "compressor",
  });
  engine.syncLiveState(guitarSnapshot);
  assert.deepEqual(engine.parseText("increase the attack of the guitar compressor").intents[0]?.intent, {
    action: "increase",
    target: { track_name: "Guitar", device_index: 0, parameter_index: 0 },
    amount: 10,
    relative_steps: true,
  });
});

test("manipulates the selected clip and selected MIDI notes without target clarification", () => {
  const snapshot = state({
    entities: [
      ...state().entities,
      { id: "scene", type: "scene", name: "Verse", parent_id: "session", index: 0 },
      { id: "slot", type: "clip_slot", name: "Clip Slot 1", parent_id: "bass", index: 0 },
      { id: "clip", type: "clip", name: "Bass Loop", parent_id: "slot", index: 0,
        location: "session", selected_note_ids: ["42"] },
    ],
    selected_clip_slot_id: "slot",
    selected_clip_id: "clip",
    selected_scene_id: "scene",
  });
  const engine = new MantraEngine();
  engine.syncLiveState(snapshot);

  assert.deepEqual(engine.parseText("delete that clip").intents[0], {
    domain: "structure",
    intent: {
      action: "delete_clip",
      target: { track_name: "Bass", clip_name: "Bass Loop" },
    },
  });
  assert.deepEqual(engine.parseText("move these MIDI notes up by 3").intents[0], {
    domain: "music",
    intent: {
      action: "edit_notes",
      target: { track_name: "Bass", clip_name: "Bass Loop" },
      selection: { note_ids: ["42"] },
      operation: { type: "transpose", semitones: 3 },
    },
  });

  engine.syncLiveState(state({
    entities: [
      ...state().entities,
      { id: "scene", type: "scene", name: "Empty", parent_id: "session", index: 0 },
      { id: "slot", type: "clip_slot", name: "Clip Slot 1", parent_id: "bass", index: 0 },
    ],
    selected_clip_slot_id: "slot",
    selected_clip_id: null,
    selected_scene_id: "scene",
  }));
  assert.deepEqual(engine.parseText("launch that clip slot").intents, [{
    domain: "performance",
    intent: { action: "trigger_clip", target: { track_name: "Bass" }, clip_name: "1" },
  }]);
  assert.deepEqual(engine.parseText("launch clip slot 1").intents, [{
    domain: "performance",
    intent: { action: "trigger_clip", target: { track_name: "Bass" }, clip_name: "1" },
  }]);
});

test("prefers the selected device and rejects duplicate nested device identity", () => {
  const engine = new MantraEngine();
  const selectedEq = state({
    selected_device: "EQ",
    selected_device_id: "eq",
  });
  engine.syncLiveState(selectedEq);
  const result = engine.parseText("increase cutoff");
  assert.deepEqual(result.intents[0]?.intent.target, {
    track_name: "Bass",
    device_index: 1,
    parameter_index: 0,
  });

  const duplicate = state({
    entities: [
      ...state().entities,
      { id: "synth2", type: "device", name: "Synth", parent_id: "chain", index: 1 },
      { id: "cutoff2", type: "parameter", name: "Cutoff", parent_id: "synth2", index: 0,
        display_value: 200, is_quantized: false },
    ],
  });
  engine.syncLiveState(duplicate);
  assert.deepEqual(engine.parseText("increase cutoff").clarifications, ["Which device should I adjust?"]);
});

test("contextual parsing emits names and positions, never id selectors", () => {
  const engine = new MantraEngine();
  engine.syncLiveState(state());
  const intents = ["increase cutoff", "mute it", "mute Lead", "select Bass"]
    .flatMap((text) => engine.parseText(text).intents);

  assert.equal(intents.length, 4);
  assert.doesNotMatch(JSON.stringify(intents), /"(?:track|clip|scene)_id"/);
});

test("a rejected batch releases pending execution state without touching the LMO", () => {
  const engine = new MantraEngine();
  engine.syncLiveState(state());
  const batch = engine.parseText("mute Lead and mute Bass").intents;

  engine.beginExecution(batch);
  assert.match(engine.parseText("mute it").clarifications?.[0] ?? "", /still running/);

  engine.cancelPendingExecutions(batch);
  assert.equal(engine.parseText("mute it").intents.length, 1);
  assert.equal(engine.lastMusicalObject?.reference.entityId, "synth");
});

test("a runtime error leaves the LMO untouched and later results in the batch still apply", () => {
  const engine = new MantraEngine();
  engine.syncLiveState(state());
  const [first, second] = engine.parseText("mute Bass and mute Lead").intents;
  const revision = engine.beginExecution([first, second]);

  engine.recordExecution(first, "error", { message: "target track not found" }, revision);
  assert.equal(engine.lastMusicalObject?.reference.entityId, "synth");
  assert.match(engine.parseText("mute it").clarifications?.[0] ?? "", /still running/);

  engine.recordExecution(second, "ok", undefined, revision);
  assert.equal(engine.lastMusicalObject?.reference.entityId, "lead");
  assert.equal(engine.parseText("mute it").intents.length, 1);
});
