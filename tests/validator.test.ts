import assert from "node:assert/strict";
import test from "node:test";
import { makeEnvelope } from "musical-intent-protocol";
import { validateAndNormalize } from "../src/validation/validator.js";

test("normalizes valid intents into MIP envelopes", () => {
  const result = validateAndNormalize(
    { domain: "transport", intent: { action: "play" } },
    "ui"
  );

  assert.equal(result.issues, undefined);
  assert.equal(result.envelopes.length, 1);
  assert.equal(result.envelopes[0].version, "0.3");
  assert.equal(result.envelopes[0].source, "ui");
  assert.equal(result.envelopes[0].domain, "transport");
  assert.deepEqual(result.envelopes[0].intent, { action: "play" });
});

test("validates and normalizes MIP 0.3 parameter intents", () => {
  const result = validateAndNormalize({
    domain: "parameters",
    intent: {
      action: "set",
      target: { role: "vocal", parameter_name: "volume" },
      amount: -6,
      unit: "db"
    }
  }, "api");
  assert.equal(result.issues, undefined);
  assert.equal(result.envelopes[0].version, "0.3");
  assert.equal(result.envelopes[0].domain, "parameters");
});

test("stamps the required source on every envelope, in input order, and accepts empty batches", () => {
  const result = validateAndNormalize([
    { domain: "transport", intent: { action: "play" } },
    { domain: "transport", intent: { action: "stop" } }
  ], "speech");
  const empty = validateAndNormalize([], "speech");

  assert.deepEqual(result.envelopes.map((envelope) => envelope.source), ["speech", "speech"]);
  assert.deepEqual(result.envelopes.map((envelope) => envelope.intent.action), ["play", "stop"]);
  assert.equal(new Set(result.envelopes.map((envelope) => envelope.id)).size, 2);
  assert.equal(result.issues, undefined);
  assert.deepEqual(empty.envelopes, []);
  assert.equal(empty.issues, undefined);
});

test("keeps conforming envelopes untouched", () => {
  const envelope = makeEnvelope({
    id: "11111111-1111-4111-8111-111111111111",
    timestamp: 1,
    source: "api",
    domain: "transport",
    intent: { action: "stop" }
  });
  const result = validateAndNormalize([envelope], "ui");

  assert.deepEqual(result.envelopes, [envelope]);
  assert.equal(result.issues, undefined);
});

test("is all-or-nothing: any invalid item yields no envelopes", () => {
  const valid = makeEnvelope({
    id: "11111111-1111-4111-8111-111111111111",
    timestamp: 1,
    source: "api",
    domain: "transport",
    intent: { action: "stop" }
  });
  const result = validateAndNormalize([
    valid,
    { domain: "transport", intent: { action: "play" } },
    { domain: "transport", intent: { action: "launch" } } as never
  ], "ui");

  assert.deepEqual(result.envelopes, []);
  assert.equal(result.issues?.length, 1);
});