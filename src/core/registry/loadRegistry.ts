import { DERIVE_RULES } from "../derive/rules.js";
import { SLOT_PARSERS, type SlotParser } from "../slots/parsers.js";
import type { ActionDefinition, DomainFile } from "../types.js";

/** A template with its slots and a compiled regular expression. */
export interface CompiledTemplate {
  domain: string;
  action: string;
  template: string;
  pattern: RegExp;
  slotNames: string[];
  definition: ActionDefinition;
}

export class RegistryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RegistryError";
  }
}

const PLACEHOLDER = /\{([a-z_][a-z0-9_]*)\}/g;

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Checks every action in the domain files and compiles its templates.
 * Problems such as an unknown slot type or a placeholder with no slot are
 * reported here, when the registry loads, not when someone speaks the phrase.
 */
export function loadRegistry(
  files: DomainFile[],
  parsers: Record<string, SlotParser> = SLOT_PARSERS
): CompiledTemplate[] {
  const compiled: CompiledTemplate[] = [];

  for (const file of files) {
    for (const definition of file.actions) {
      const where = `${file.domain}.${definition.action}`;
      const slots = definition.slots ?? {};

      if (definition.templates.length === 0) {
        throw new RegistryError(`${where}: no templates`);
      }
      for (const [name, slot] of Object.entries(slots)) {
        if (!parsers[slot.type]) {
          throw new RegistryError(`${where}: slot "${name}" has unknown type "${slot.type}"`);
        }
      }
      const targets = definition.target === undefined
        ? []
        : Array.isArray(definition.target) ? definition.target : [definition.target];
      for (const name of targets) {
        if (!slots[name]) {
          throw new RegistryError(`${where}: target "${name}" is not a declared slot`);
        }
      }
      for (const [field, { from, rule }] of Object.entries(definition.derive ?? {})) {
        if (!slots[from]) {
          throw new RegistryError(`${where}: derived field "${field}" reads undeclared slot "${from}"`);
        }
        if (!DERIVE_RULES[rule]) {
          throw new RegistryError(`${where}: derived field "${field}" uses unknown rule "${rule}"`);
        }
      }
      if (definition.implicit_target && targets.length > 0) {
        throw new RegistryError(`${where}: implicit_target cannot be combined with a slot target`);
      }

      const used = new Set<string>();
      for (const template of definition.templates) {
        const slotNames: string[] = [];
        let pattern = "";
        let last = 0;
        for (const match of template.matchAll(PLACEHOLDER)) {
          const name = match[1];
          if (!slots[name]) {
            throw new RegistryError(`${where}: template "${template}" uses undeclared slot "${name}"`);
          }
          pattern += escapeRegExp(template.slice(last, match.index));
          pattern += "(.+?)";
          slotNames.push(name);
          used.add(name);
          last = (match.index ?? 0) + match[0].length;
        }
        pattern += escapeRegExp(template.slice(last));

        compiled.push({
          domain: file.domain,
          action: definition.action,
          template,
          pattern: new RegExp(`^${pattern}$`, "i"),
          slotNames,
          definition,
        });
      }

      for (const name of Object.keys(slots)) {
        if (!used.has(name)) {
          throw new RegistryError(`${where}: slot "${name}" is declared but no template uses it`);
        }
      }
    }
  }

  return compiled;
}
