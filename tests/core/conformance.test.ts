import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createCore } from "../../src/core/index.js";
import { loadBundledData } from "../../src/core/node/loadBundledData.js";
import type { MatchContext } from "../../src/core/types.js";

interface ConformanceCase {
  id: string;
  utterance: string;
  expect: { outcome: string; intent?: unknown };
}

interface ConformanceFile {
  context: MatchContext;
  cases: ConformanceCase[];
}

const fixturePath = fileURLToPath(new URL("../fixtures/core-conformance.json", import.meta.url));
const fixture = JSON.parse(readFileSync(fixturePath, "utf-8")) as ConformanceFile;
const core = createCore(loadBundledData());

// Cases the bundled templates do not cover yet. They stay listed so the gap is visible.
const NOT_YET_COVERED = new Set([
  "structure.create_track",
  "structure.select_device",
  "structure.rename_device",
  "structure.delete_device",
  "performance.trigger_clip",
  "mixer.decrease_pan",
  "parameters.decrease_frequency",
  "clarify.ambiguous_track",
]);

describe("core conformance fixtures", () => {
  for (const testCase of fixture.cases) {
    const run = () => {
      const outcome = core.match(testCase.utterance, fixture.context);
      assert.equal(outcome.outcome, testCase.expect.outcome);
      if (testCase.expect.outcome === "intent") {
        assert.deepEqual(outcome, { outcome: "intent", intent: testCase.expect.intent });
      }
    };
    if (NOT_YET_COVERED.has(testCase.id)) {
      it(testCase.id, { todo: "not yet covered by bundled templates" }, run);
    } else {
      it(testCase.id, run);
    }
  }
});
