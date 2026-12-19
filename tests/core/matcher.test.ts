import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createCore } from "../../src/core/index.js";
import type { DomainFile, MatchContext } from "../../src/core/types.js";

const context: MatchContext = {
  tempo: 120,
  tracks: [
    { name: "Bass", type: "midi", devices: [] },
    { name: "Lead Vocal", type: "audio", devices: [] },
  ],
  scenes: ["Chorus"],
};

const transport: DomainFile = {
  domain: "transport",
  actions: [
    { action: "play", templates: ["play"] },
    {
      action: "set_tempo",
      templates: ["set tempo to {bpm}"],
      slots: { bpm: { type: "number", min: 20, max: 999 } },
    },
  ],
};

describe("createCore().match", () => {
  it("parses a number slot, including negatives", () => {
    const core = createCore({ files: [transport] });
    assert.deepEqual(core.match("set tempo to 128", context), {
      outcome: "intent",
      intent: { domain: "transport", intent: { action: "set_tempo", bpm: 128 } },
    });
  });

  it("rejects a number outside the declared range", () => {
    const core = createCore({ files: [transport] });
    assert.deepEqual(core.match("set tempo to 5000", context), { outcome: "unrecognised" });
  });

  it("applies lexicon synonyms before matching", () => {
    const core = createCore({
      files: [
        {
          domain: "structure",
          actions: [
            {
              action: "remove_track",
              templates: ["delete {track}"],
              slots: { track: { type: "track" } },
              target: "track",
            },
          ],
        },
      ],
      lexicon: { "bass drum": ["kick"] },
    });
    const outcome = core.match("delete kick", { ...context, tracks: [{ name: "bass drum", type: "midi", devices: [] }] });
    assert.equal(outcome.outcome, "intent");
    assert.deepEqual(outcome.outcome === "intent" && outcome.intent.intent, {
      action: "remove_track",
      target: { track_name: "bass drum" },
    });
  });

  it("matches a track name ignoring case and returns the canonical name", () => {
    const core = createCore({
      files: [
        {
          domain: "structure",
          actions: [
            {
              action: "rename_track",
              templates: ["rename track {track} to {name}"],
              slots: { track: { type: "track" }, name: { type: "text" } },
              target: "track",
            },
          ],
        },
      ],
    });
    const outcome = core.match("rename track lead vocal to lead", context);
    assert.equal(outcome.outcome, "intent");
    assert.deepEqual(outcome.outcome === "intent" && outcome.intent.intent, {
      action: "rename_track",
      target: { track_name: "Lead Vocal" },
      name: "lead",
    });
  });

  it("passes a track name that is not in the context through for the Remote Script to check", () => {
    const core = createCore({
      files: [
        {
          domain: "structure",
          actions: [
            {
              action: "remove_track",
              templates: ["delete the {track} track"],
              slots: { track: { type: "track" } },
              target: "track",
            },
          ],
        },
      ],
    });
    assert.deepEqual(core.match("delete the synth track", context), {
      outcome: "intent",
      intent: { domain: "structure", intent: { action: "remove_track", target: { track_name: "synth" } } },
    });
  });

  it("resolves a close spelling of an existing track to its name", () => {
    const core = createCore({
      files: [
        {
          domain: "structure",
          actions: [
            { action: "mute", templates: ["mute {track}"], slots: { track: { type: "track" } }, target: "track" },
          ],
        },
      ],
    });
    assert.deepEqual(core.match("mute 808 Drumz", { ...context, tracks: [{ name: "808 Drums" }] }), {
      outcome: "intent",
      intent: { domain: "structure", intent: { action: "mute", target: { track_name: "808 Drums" } } },
    });
  });

  it("takes the selected track when a bare mute names none, and fails without one", () => {
    const core = createCore({
      files: [
        {
          domain: "structure",
          actions: [
            {
              action: "mute",
              templates: ["mute[ {track}]"],
              slots: { track: { type: "track", default: "selected_track" } },
              target: "track",
            },
          ],
        },
      ],
    });
    const withSelection = { ...context, tracks: [{ name: "Keys" }], selected_track: "Keys" };
    assert.deepEqual(core.match("mute", withSelection), {
      outcome: "intent",
      intent: { domain: "structure", intent: { action: "mute", target: { track_name: "Keys" } } },
    });
    assert.deepEqual(core.match("mute", { ...context, selected_track: undefined }), { outcome: "unrecognised" });
  });

  it("chooses a toggle's action from the track state, and falls back when the state is unknown", () => {
    const core = createCore({
      files: [
        {
          domain: "structure",
          actions: [
            {
              action: "toggle",
              templates: ["toggle {property}[ {track}]"],
              slots: {
                property: { type: "choice", options: ["mute", "solo"] },
                track: { type: "track", default: "selected_track" },
              },
              target: "track",
              implicit_target: true,
              toggle: { from: "property", pairs: { mute: { on: "mute", off: "unmute" } } },
            },
          ],
        },
      ],
    });
    const tracks = [{ name: "Keys", mute: true }, { name: "Bass" }];
    assert.deepEqual(core.match("toggle mute Keys", { ...context, tracks }), {
      outcome: "intent",
      intent: { domain: "structure", intent: { action: "unmute", target: { track_name: "Keys" } } },
    });
    assert.deepEqual(core.match("toggle mute Bass", { ...context, tracks }), { outcome: "unrecognised" });
    assert.deepEqual(core.match("toggle solo Keys", { ...context, tracks }), { outcome: "unrecognised" });
  });

  it("does not take a pronoun or another object's phrase as a track", () => {
    const core = createCore({
      files: [
        {
          domain: "structure",
          actions: [
            { action: "mute", templates: ["mute {track}"], slots: { track: { type: "track" } }, target: "track" },
          ],
        },
      ],
    });
    assert.deepEqual(core.match("mute it", context), { outcome: "unrecognised" });
    assert.deepEqual(core.match("mute clip Loop on Bass", context), { outcome: "unrecognised" });
  });


  it("asks for clarification when two different actions match", () => {
    const core = createCore({
      files: [
        {
          domain: "a",
          actions: [{ action: "first", templates: ["go"] }],
        },
        {
          domain: "b",
          actions: [{ action: "second", templates: ["go"] }],
        },
      ],
    });
    assert.deepEqual(core.match("go", context), {
      outcome: "clarify",
      candidates: ["a.first", "b.second"],
    });
  });

  it("rejects a choice value that is not one of its options", () => {
    const core = createCore({
      files: [
        {
          domain: "structure",
          actions: [
            {
              action: "create_track",
              templates: ["create a {type} track"],
              slots: { type: { type: "choice", options: ["audio", "midi"] } },
            },
          ],
        },
      ],
    });
    assert.deepEqual(core.match("create a banjo track", context), { outcome: "unrecognised" });
    assert.deepEqual(core.match("create a MIDI track", context), {
      outcome: "intent",
      intent: { domain: "structure", intent: { action: "create_track", type: "midi" } },
    });
  });

  it("rejects a device that is not in the session", () => {
    const core = createCore({
      files: [
        {
          domain: "structure",
          actions: [
            {
              action: "select_device",
              templates: ["select {device} on {track}"],
              slots: { device: { type: "device" }, track: { type: "track" } },
              target: "track",
            },
          ],
        },
      ],
    });
    assert.deepEqual(core.match("select operator on bass", context), { outcome: "unrecognised" });
  });

  it("targets the selected track only when the phrase names none", () => {
    const core = createCore({
      files: [
        {
          domain: "structure",
          actions: [
            { action: "mute", templates: ["mute {track}"], slots: { track: { type: "track" } }, target: "track" },
            { action: "mute", templates: ["mute it"], implicit_target: true },
          ],
        },
      ],
    });
    const selected = { ...context, selected_track: "Lead Vocal" };
    assert.deepEqual(core.match("mute it", selected), {
      outcome: "intent",
      intent: { domain: "structure", intent: { action: "mute", target: { track_name: "Lead Vocal" } } },
    });
    assert.deepEqual(core.match("mute it", context), { outcome: "unrecognised" });
    assert.deepEqual(core.match("mute bass", selected), {
      outcome: "intent",
      intent: { domain: "structure", intent: { action: "mute", target: { track_name: "Bass" } } },
    });
  });

  it("rejects a device that is on a different track from the one named", () => {
    const pairing: MatchContext = {
      tracks: [
        { name: "Bass", type: "midi", devices: ["Operator"] },
        { name: "Lead Vocal", type: "audio", devices: ["Eq Eight"] },
      ],
    };
    const core = createCore({
      files: [
        {
          domain: "structure",
          actions: [
            {
              action: "select_device",
              templates: ["select {device_name} on {track}"],
              slots: { device_name: { type: "device", on: "track" }, track: { type: "track" } },
              target: "track",
            },
          ],
        },
      ],
    });
    assert.deepEqual(core.match("select eq eight on bass", pairing), { outcome: "unrecognised" });
    assert.deepEqual(core.match("select operator on bass", pairing), {
      outcome: "intent",
      intent: { domain: "structure", intent: { action: "select_device", target: { track_name: "Bass" }, device_name: "Operator" } },
    });
  });
});
