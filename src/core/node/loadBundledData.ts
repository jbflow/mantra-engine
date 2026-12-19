import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { CoreData } from "../index.js";
import type { DomainFile, Lexicon } from "../types.js";

const here = dirname(fileURLToPath(import.meta.url));
const dataDir = join(here, "..", "data");

/** Reads the shipped phrase templates and lexicon from src/core/data. Node only. */
export function loadBundledData(): CoreData {
  const actionsDir = join(dataDir, "actions");
  const files = readdirSync(actionsDir)
    .filter((name) => name.endsWith(".json"))
    .sort()
    .map((name) => JSON.parse(readFileSync(join(actionsDir, name), "utf-8")) as DomainFile);
  const lexicon = JSON.parse(readFileSync(join(dataDir, "lexicon.json"), "utf-8")) as Lexicon;
  return { files, lexicon };
}
