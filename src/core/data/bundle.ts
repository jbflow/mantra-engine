import type { CoreData } from "../index.js";
import type { DomainFile, Lexicon } from "../types.js";
import lexicon from "./lexicon.json" with { type: "json" };
import mixer from "./actions/mixer.json" with { type: "json" };
import parameters from "./actions/parameters.json" with { type: "json" };
import performance from "./actions/performance.json" with { type: "json" };
import structure from "./actions/structure.json" with { type: "json" };
import transport from "./actions/transport.json" with { type: "json" };

/**
 * The shipped phrase templates and lexicon. Imported statically so it works in the browser.
 * Add a new domain file here when you add one under actions/.
 */
export const bundledCoreData: CoreData = {
  files: [mixer, parameters, performance, structure, transport] as DomainFile[],
  lexicon: lexicon as Lexicon,
};
