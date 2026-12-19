import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { loadRegistry, RegistryError } from "../../src/core/registry/loadRegistry.js";
import type { DomainFile } from "../../src/core/types.js";

function file(action: Record<string, unknown>): DomainFile {
  return { domain: "test", actions: [{ action: "do_it", ...action }] as DomainFile["actions"] };
}

describe("loadRegistry", () => {
  it("rejects an unknown slot type", () => {
    assert.throws(
      () => loadRegistry([file({ templates: ["go {x}"], slots: { x: { type: "bogus" } } })]),
      RegistryError
    );
  });

  it("rejects a placeholder with no declared slot", () => {
    assert.throws(
      () => loadRegistry([file({ templates: ["go {x}"], slots: {} })]),
      /undeclared slot "x"/
    );
  });

  it("rejects a declared slot that no template uses", () => {
    assert.throws(
      () => loadRegistry([file({ templates: ["go"], slots: { x: { type: "number" } } })]),
      /declared but no template uses it/
    );
  });

  it("rejects a target that is not a declared slot", () => {
    assert.throws(
      () =>
        loadRegistry([
          file({ templates: ["go {x}"], slots: { x: { type: "number" } }, target: "track" }),
        ]),
      /target "track" is not a declared slot/
    );
  });

  it("rejects an action with no templates", () => {
    assert.throws(() => loadRegistry([file({ templates: [] })]), /no templates/);
  });
});
