import { type Intent, type TargetRef } from "musical-intent-protocol";
import { type Clause } from "./support/clauses.js";
import { parseAnalysis } from "../domains/analysis.js";
import { parseBrowser } from "../domains/browser.js";
import { parseHarmony } from "../domains/harmony.js";
import { parseMusic } from "../domains/music.js";
import { parseParameterSeries } from "../domains/parameterSeries.js";
import { parseParameters } from "../domains/parameters.js";
import { parsePerformance } from "../domains/performance.js";
import { parseRhythm } from "../domains/rhythm.js";
import { parseStructure } from "../domains/structure.js";
import { parseTimbre } from "../domains/timbre.js";
import { parseTransport } from "../domains/transport.js";
import { type ParseContext } from "./parseTypes.js";

export const parseClause = (
  clause: Clause,
  context: ParseContext,
  previousTarget?: TargetRef
): Intent | null => {
  const unquoted = clause.normalized.replace(/"[^"]*"/g, "");
  if (!/^(?:query|describe|summarize)\b/.test(unquoted) &&
      /\b(?:across|between)\b/.test(unquoted)) return null;
  const browser = parseBrowser(clause, context, previousTarget);
  if (browser) return browser;
  const parameter = parseParameters(clause, context, previousTarget);
  if (parameter) return parameter;
  if (/^(?:increase|decrease|raise|lower|reduce|turn up|turn down)\b/i.test(clause.normalized)) return null;
  const music = parseMusic(clause, context, previousTarget);
  if (music) return music;
  const structure = parseStructure(clause, context, previousTarget);
  if (structure) return structure;
  if (/^(?:move|route|copy)\b/i.test(clause.normalized)) return null;
  const transport = parseTransport(clause);
  if (transport) return transport;
  if (/^(?:create|add|new|select|arm|disarm|mute|unmute|un-mute|solo|unsolo|un-solo|rename|name|delete|remove|duplicate|load|insert)\b/i.test(clause.normalized)) return null;
  return parseHarmony(clause, context, previousTarget) ||
  parseParameterSeries(clause, "pitch", context, previousTarget) ||
  parseParameterSeries(clause, "duration", context, previousTarget) ||
  parseParameterSeries(clause, "dynamics", context, previousTarget) ||
  parseParameterSeries(clause, "articulation", context, previousTarget) ||
  parseParameterSeries(clause, "instrumentation", context, previousTarget) ||
  parseParameterSeries(clause, "time_point", context, previousTarget) ||
  parseRhythm(clause, context, previousTarget) ||
  parsePerformance(clause, context, previousTarget) ||
  parseAnalysis(clause, context) ||
  parseTimbre(clause, context, previousTarget);
};
