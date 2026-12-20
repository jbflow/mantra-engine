import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { MantraEngine, type RecognitionInput } from "../src/index.js";
import { toMatchContext } from "../src/client/coreParse.js";
import { normalizeSpeechTranscript } from "../src/nlp/recognition/musicalNormalization.js";

const state = {
  session_id: "s",
  visible_track_ids: ["t"],
  entities: [
    { id: "t", type: "track" as const, name: "Bass", parent_id: "s", index: 0 },
    { id: "d", type: "device" as const, name: "Auto Filter", parent_id: "t", index: 0 },
    { id: "p", type: "parameter" as const, name: "Frequency", parent_id: "d", index: 0 },
    { id: "slot", type: "clip_slot" as const, name: "Slot", parent_id: "t", index: 0 },
    { id: "clip", type: "clip" as const, name: "Verse", parent_id: "slot", index: 0 },
    { id: "scene", type: "scene" as const, name: "Chorus", parent_id: "s", index: 0 },
  ],
  tracks: [{ index: 0, name: "Bass", devices: ["Auto Filter"], clips: ["Verse"] }],
  scenes: [{ index: 0, name: "Chorus" }],
  selected_track_id: "t",
  selected_device_id: "d",
};

const recognition = (transcript: string, alternatives: string[] = [], provider = "web-speech"): RecognitionInput => ({
  provider,
  segments: [{ transcript, alternatives: alternatives.map((text) => ({ transcript: text })) }],
});

test("selects valid alternatives against Live track, device, parameter, clip and scene context", () => {
  const engine = new MantraEngine();
  engine.syncLiveState(state);
  for (const [primary, alternative] of [
    ["mute the base", "mute the bass"],
    ["select device auto filler on bass", "select device auto filter on bass"],
    ["increase frequenzy", "increase frequency"],
    ["trigger clip verze on bass", "trigger clip verse on bass"],
    ["trigger scene choruz", "trigger scene chorus"],
  ]) {
    const result = engine.parseRecognition(recognition(primary, [alternative]));
    assert.equal(result.transcript, alternative);
    assert.ok(result.intents.length);
    assert.equal(result.errors, undefined);
  }
});

test("prefers context and valid intents over provider confidence, and preserves safe ties and numbers", () => {
  const engine = new MantraEngine();
  engine.syncLiveState(state);
  const result = engine.parseRecognition({
    provider: "web-speech",
    segments: [{ transcript: "mute the base", confidence: 0.99, alternatives: [
      { transcript: "mute the basin", confidence: 0.98 },
      { transcript: "mute the bass", confidence: 0.1 },
    ] }],
  });
  assert.equal(result.transcript, "mute the bass");
  assert.equal(engine.parseRecognition(recognition("mute the bass", ["mute the base"])).transcript, "mute the bass");
  assert.equal(engine.parseRecognition(recognition("plae", ["play"])).transcript, "play");
  assert.equal(engine.parseRecognition(recognition("set tempo to 120", ["set tempo to 130"])).transcript, "set tempo to 120");
  assert.equal(engine.parseRecognition(recognition("set tempo to one hundred", ["set tempo to two hundred"])).transcript, "set tempo to one hundred");
  assert.equal(engine.parseRecognition(recognition("mute bass", ["solo bass"])).transcript, "mute bass");
  const unrecognized = engine.parseRecognition(recognition("unrecognizable words", ["more gibberish"]));
  assert.equal(unrecognized.transcript, "unrecognizable words");
  assert.ok(unrecognized.errors?.length);
  assert.deepEqual(engine.parseRecognition(recognition("unrecognizable words", ["play"])).intents, []);
});

test("passes supported command families through the recognition path", () => {
  const engine = new MantraEngine();
  engine.syncLiveState(state);
  for (const text of [
    "create midi bass track", "load reverb on bass", "increase frequency",
    "trigger clip verse on bass", "trigger scene chorus", "play", "stop",
    "mute bass", "solo bass", "arm bass",
  ]) {
    const result = engine.parseRecognition(recognition(text, [], "whisper"));
    assert.ok(result.intents.length, `${text}: ${JSON.stringify(result)}`);
    assert.deepEqual(result.intents, engine.parseText(text).intents);
  }
});

test("supports segments, provider-neutral inputs, selection and follow-ups without mutating execution context", () => {
  const engine = new MantraEngine();
  engine.syncLiveState(state);
  const multi = engine.parseRecognition({ segments: [
    { transcript: "mute the base", alternatives: [{ transcript: "mute the bass" }] },
    { transcript: "and play" },
  ] });
  assert.equal(multi.transcript, "mute the bass and play");
  for (const provider of ["whisper", "another-provider"]) {
    assert.deepEqual(engine.parseRecognition(recognition("play", [], provider)).intents, engine.parseText("play").intents);
  }
  const adjustment = engine.parseRecognition(recognition("increase cutoff"));
  assert.equal(adjustment.intents[0]?.domain, "parameters");
  assert.equal(engine.lastMusicalObject?.reference.entityId, "d");
  engine.recordExecution(adjustment.intents[0], "ok");
  assert.deepEqual(engine.parseRecognition(recognition("a bit more")).intents, adjustment.intents);
  engine.syncLiveState(null);
  assert.deepEqual(engine.parseRecognition(recognition("a bit more")).intents, []);
});

test("evaluates alternatives against the complete ordered compound transcript", () => {
  const engine = new MantraEngine();
  engine.syncLiveState(state);
  const result = engine.parseRecognition(recognition("mute the base and play", ["mute the bass and play"]));

  assert.equal(result.transcript, "mute the bass and play");
  assert.deepEqual(result.intents.map(({ domain, intent }) => [domain, intent.action]), [
    ["structure", "mute"],
    ["transport", "play"],
  ]);
});

test("retains conservative musical corrections and protects names and non-English input", () => {
  for (const [input, expected] of [
    ["add a saw tooth oscillator to the synth", "add a sawtooth oscillator to the synth"],
    ["change the sign wave on the oscillator", "change the sine wave on the oscillator"],
    ["adjust the hi pass filter on the track", "adjust the high pass filter on the track"],
    ["load two oscillaters into the synthesiser", "load two oscillators into the synthesizer"],
    ["add an arpegiator to the midi track", "add an arpeggiator to the midi track"],
    ["add re verb effect to the vocal track", "add reverb effect to the vocal track"],
    ["adjust the side chain compression on the track", "adjust the sidechain compression on the track"],
    ["move the notes in the piano role", "move the notes in the piano roll"],
    ["create a mid ee track", "create a MIDI track"],
    ["create a mini track", "create a MIDI track"],
    ["transpose the bass guitar by two semi tones", "transpose the bass guitar by two semitones"],
    ["humanise the midi notes", "humanize the midi notes"],
    ["mute the high hat", "mute the hihat"],
    ["metro gnome on", "metronome on"],
  ]) assert.equal(normalizeSpeechTranscript(input), expected);
  for (const input of [
    "I bought a high hat", "the sign wave was on the beach", "change the sign on the road",
    "move the base", "create a middle track", "quant eyes everything", "rename track one to high hat",
    "create a track called piano role", "load the preset named oscillater",
    'add "sign wave" to the track', "mute the high hat shop",
  ]) assert.equal(normalizeSpeechTranscript(input), input);
  const engine = new MantraEngine();
  assert.equal(engine.parseRecognition({ language: "fr-FR", segments: [{ transcript: "metro gnome on" }] }).transcript, "metro gnome on");
  assert.equal(engine.parseRecognition(recognition("metro gnome on", [], "whisper")).transcript, "metronome on");
  const miniTrack = engine.parseRecognition(recognition("create a mini track"));
  assert.equal(miniTrack.transcript, "create a MIDI track");
  assert.deepEqual(miniTrack.intents, [{
    domain: "structure", intent: { action: "create_track", type: "midi" },
  }]);
});

test("passes cue points to the core as their own list, separate from scenes", () => {
  const context = toMatchContext({ ...state, entities: [...state.entities,
    { id: "drop", type: "cue_point" as const, name: "Drop", parent_id: "s", index: 0 }] });
  assert.deepEqual(context.cue_points, ["Drop"]);
  assert.deepEqual(context.scenes, ["Chorus"]);
});

test("rescoring corrects a mis-heard name that matches a session track", () => {
  const engine = new MantraEngine();
  engine.syncLiveState(state);
  const result = engine.parseRecognition(recognition("mute the base", ["mute the bass"]));
  assert.equal(result.intents.length, 1);
  assert.equal(JSON.stringify(result.intents), JSON.stringify(engine.parseText("mute the bass").intents));
});

test("rescoring leaves a mis-heard name alone when it matches nothing in the session", () => {
  const engine = new MantraEngine();
  engine.syncLiveState(state);
  const result = engine.parseRecognition(recognition("mute the kick"));
  assert.equal(JSON.stringify(result.intents), JSON.stringify(engine.parseText("mute the kick").intents));
  assert.ok(!JSON.stringify(result.intents).includes("Bass"));
});

test("session-state rescoring executes no more wrong intents than the primary transcript alone", () => {
  const fixture = JSON.parse(readFileSync(fileURLToPath(new URL("./fixtures/rescoring-labelled.json", import.meta.url)), "utf-8")) as {
    session: Parameters<MantraEngine["syncLiveState"]>[0];
    cases: { primary: string; alternatives: string[]; expected: string | null }[];
  };
  const engine = new MantraEngine();
  engine.syncLiveState(fixture.session);
  const isWrong = (result: ReturnType<MantraEngine["parseRecognition"]>, expected: string | null) =>
    expected === null ? result.intents.length > 0 : JSON.stringify(result.intents) !== JSON.stringify(engine.parseText(expected).intents);
  const wrong = { baseline: [] as string[], rescored: [] as string[] };
  const correct = { baseline: 0, rescored: 0 };
  for (const testCase of fixture.cases) {
    const baseline = engine.parseRecognition(recognition(testCase.primary));
    const rescored = engine.parseRecognition(recognition(testCase.primary, testCase.alternatives));
    if (isWrong(baseline, testCase.expected)) wrong.baseline.push(testCase.primary);
    if (isWrong(rescored, testCase.expected)) wrong.rescored.push(testCase.primary);
    if (testCase.expected !== null && !isWrong(baseline, testCase.expected)) correct.baseline++;
    if (testCase.expected !== null && !isWrong(rescored, testCase.expected)) correct.rescored++;
  }
  assert.ok(wrong.rescored.length <= wrong.baseline.length, `rescored wrong: ${wrong.rescored.join(", ")}`);
  assert.ok(correct.rescored >= correct.baseline, `correct: baseline ${correct.baseline}, rescored ${correct.rescored}`);
});
