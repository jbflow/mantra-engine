import { commandStart, numberWords } from "./vocabulary.js";

export type Clause = { raw: string; normalized: string };

export const parseNumberWords = (raw: string): number | undefined => {
  const words = raw.toLowerCase().replace(/-/g, " ").split(/\s+/).filter((word) => word !== "and");
  if (!words.length) return undefined;
  let total = 0;
  let current = 0;
  for (const word of words) {
    if (word === "hundred") {
      current = (current || 1) * 100;
    } else if (word === "thousand") {
      total += (current || 1) * 1000;
      current = 0;
    } else if (word in numberWords) {
      current += numberWords[word];
    } else {
      return undefined;
    }
  }
  return total + current;
};

const normalizeSpokenNumbers = (text: string): string => {
  const numberWord = Object.keys(numberWords).join("|");
  const sequence = `(?:${numberWord})(?:[\\s-]+(?:and\\s+)?(?:${numberWord}|hundred|thousand))*`;
  const cue = "(track|tempo|bpm|bars?|beats?|beat|clip|scene|by|to|for|strength|amount|velocity|start|length)";
  const pattern = new RegExp(`\\b${cue}\\s+(${sequence})\\b`, "gi");
  return text.replace(pattern, (_match, prefix: string, number: string) =>
    `${prefix} ${parseNumberWords(number) ?? number}`
  );
};

export const normalizeClause = (raw: string): Clause => {
  let normalized = normalizeSpokenNumbers(raw.trim());
  const replacements: Array<[RegExp, string]> = [
    [/^(?:start|begin|resume)\s+(?:the\s+)?(?:playback|playing)\s*$/i, "play"],
    [/^(?:pause|halt)(?:\s+(?:the\s+)?(?:playback|playing))?\s*$/i, "stop"],
    [/^(?:start|begin)\s+(?:the\s+)?recording\s*$/i, "record"],
    [/^(?:change|set)\s+(?:the\s+)?tempo\s+(?:at|to)\s+/i, "set tempo to "],
    [/^(?:change|set)\s+(?:the\s+)?bpm\s+(?:at|to)\s+/i, "set tempo to "],
    [/^(?:go to|switch to|focus on|choose)\s+(?:the\s+)?track\s+/i, "select track "],
    [/^launch\s+(?:the\s+)?(scene|clip)\b/i, "trigger $1"],
    [/^fire\s+(?:the\s+)?(scene|clip)\b/i, "trigger $1"],
    [/^plug\s+in\s+(?:a\s+)?/i, "load "],
    [/^silence\s+/i, "mute "],
    [/^unsilence\s+/i, "unmute "],
    [/^take\s+(.+?)\s+(?:out\s+of|off)\s+solo$/i, "unsolo $1"],
    [/^take\s+(.+?)\s+out\s+of\s+mute$/i, "unmute $1"]
  ];
  for (const [pattern, replacement] of replacements) {
    normalized = normalized.replace(pattern, replacement);
  }
  normalized = normalized.replace(/^((?:set\s+)?(?:tempo|bpm)\b.+?)\s+bpm$/i, "$1");
  const turnedParameter = normalized.match(
    /^turn\s+(?:the\s+)?(.+?)\s+(up|down)(\s+(?:on|in|with|of)\s+.+?)?\s+(by|to)\s+(.+)$/i
  );
  if (turnedParameter) {
    normalized = `turn ${turnedParameter[2].toLowerCase()} ${turnedParameter[1]}${turnedParameter[3] ?? ""} ${turnedParameter[4]} ${turnedParameter[5]}`;
  }
  return { raw: normalized, normalized: normalized.toLowerCase() };
};

export const splitClauses = (text: string): Clause[] => {
  const clauses: Clause[] = [];
  let start = 0;
  let quoted = false;
  const push = (end: number) => {
    const raw = text.slice(start, end).trim().replace(/,\s*$/, "");
    if (raw && !/^(?:and|then)$/i.test(raw)) {
      clauses.push({ raw, normalized: raw.toLowerCase() });
    }
  };
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '"') quoted = !quoted;
    if (quoted) continue;
    const punctuation = /[;!?\n]/.test(text[i]) ||
      (text[i] === "," &&
        commandStart.test(text.slice(i + 1).trimStart().replace(/^(?:and|then|also)\s+/i, ""))) ||
      (text[i] === "." && !(i > 0 && /\d/.test(text[i - 1]) && /\d/.test(text[i + 1] ?? "")));
    if (punctuation) {
      push(i);
      start = i + 1;
      continue;
    }
    if (i > 0 && /\w/.test(text[i - 1])) continue;
    const separator = text.slice(i).match(/^(?:and\s+then|and\s+also|then|also|and)\b\s*/i);
    if (!separator) continue;
    const remainder = text.slice(i + separator[0].length);
    if (/^(?:then|also)/i.test(separator[0]) || /(?:then|also)/i.test(separator[0]) ||
        commandStart.test(remainder) || !remainder.trim()) {
      push(i);
      i += separator[0].length - 1;
      start = i + 1;
    }
  }
  push(text.length);
  return clauses;
};
