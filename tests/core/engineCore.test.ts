import assert from "node:assert/strict";
import test from "node:test";
import { MantraEngine } from "../../src/index.js";

const state = (selectedTrackId: string | null) => ({
  session_id: "session",
  visible_track_ids: ["bass", "lead"],
  entities: [
    { id: "bass", type: "track", name: "Bass", parent_id: "session", index: 0 },
    { id: "lead", type: "track", name: "Lead", parent_id: "session", index: 1 },
  ],
  tracks: [
    { index: 0, name: "Bass", devices: [], clips: [], mute: false, solo: false, arm: false },
    { index: 1, name: "Lead", devices: [], clips: [], mute: false, solo: false, arm: false },
  ],
  scenes: [],
  selected_track: selectedTrackId === "bass" ? "Bass" : null,
  selected_track_id: selectedTrackId,
  selected_device: null,
  selected_device_id: null,
  selected_scene_id: null,
  selected_clip_id: null,
});

test("core resolves 'mute it' to the selected track", () => {
  const engine = new MantraEngine();
  engine.syncLiveState(state("bass"));
  assert.deepEqual(engine.parseText("mute it").intents, [
    { domain: "structure", intent: { action: "mute", target: { track_name: "Bass" } } },
  ]);
});

test("core arm is used for an explicit track", () => {
  const engine = new MantraEngine();
  engine.syncLiveState(state("bass"));
  assert.deepEqual(engine.parseText("arm lead").intents, [
    { domain: "structure", intent: { action: "arm_track", target: { track_name: "Lead" } } },
  ]);
});

test("'mute it' with no track in focus still asks for clarification via the legacy parser", () => {
  const engine = new MantraEngine();
  engine.syncLiveState(state(null));
  const parsed = engine.parseText("mute it");
  assert.equal(parsed.intents.length, 0);
  assert.deepEqual(parsed.clarifications, ["Which track or device should I use?"]);
});
