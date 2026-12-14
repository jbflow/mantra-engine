import { type Clause } from "./support/clauses.js";
import { type ParseContext } from "./parseTypes.js";
import { findContextDevice, matchContextTrack, parseTrackReference, resolveContextTrack, targetForSelectedTrack } from "./support/targets.js";

export const clarificationFor = (clause: Clause, context: ParseContext): string | undefined => {
  const text = clause.normalized;
  if (/^(?:create|add|new)\s+(?:(?:a|an)\s+)?track$/.test(text)) {
    return "Should I create an Audio, MIDI, or Return track?";
  }
  if (/^rename\s+(?:the\s+)?track\s+to\b/.test(text) && !context.selectedTrack) {
    return "Which track should I rename?";
  }
  if (/^(?:mute|unmute|un-mute|solo|unsolo|un-solo|arm|disarm|select|remove|delete|duplicate)$/.test(text)) {
    return "Which track should I use?";
  }
  const toggle = text.match(/^(?:toggle|flip)\s+(mute|solo|arm)(?:\s+(.+))?$/);
  if (toggle && !toggle[2]) return "Which track should I toggle?";
  const toggleTarget = toggle?.[2] ? parseTrackReference(toggle[2], context) : undefined;
  const toggleTrack = resolveContextTrack(toggleTarget, context);
  if (toggle && toggleTrack?.[toggle[1] as "mute" | "solo" | "arm"] === undefined) {
    return "I need the current session state to toggle that track safely.";
  }
  if (/^(?:load|add|insert)\s+.+$/i.test(text) && !/\b(?:on|onto|in|into|to)\b/.test(text)) {
    return "Which track should I load that device onto?";
  }
  const loadTarget = text.match(/^(?:load|add|insert)\s+.+?\s+(?:on|onto|in|into|to)\s+(.+)$/i);
  if (loadTarget && matchContextTrack(loadTarget[1], context).ambiguous) {
    return "Which track should I load that device onto?";
  }
  if (/^(?:increase|decrease|raise|lower|reduce|set|turn up|turn down)\b/.test(text) &&
      !/\b(?:by|to)\s+-?\d+(?:\.\d+)?/.test(text)) {
    return "What amount should I use? Include a value and unit, such as 'by 2 dB'.";
  }
  const parameterChange = text.match(
    /^(?:increase|decrease|raise|lower|reduce|set|turn up|turn down)\s+(?:the\s+)?(.+?)\s+(?:by|to)\s+-?\d+(?:\.\d+)?(?:\s*(?:db|d\s?b|decibels?|hz|hertz|ms|msecs?|milliseconds?|%|percent(?:age)?))?$/i
  );
  if (parameterChange) {
    const parts = parameterChange[1].split(/\s+(?:on|in|with|of)\s+/i).map((part) => part.trim());
    const parameter = parts[0].replace(/^the\s+/i, "").replace(/\s+parameter$/i, "").trim();
    if (!/^(?:volume|pan|panning|send(?:\s+\d+)?)$/i.test(parameter) && parts.length < 3) {
      const target = parts.length === 2
        ? parseTrackReference(parts[1], context) ?? targetForSelectedTrack(context)
        : targetForSelectedTrack(context);
      if (!target) return "Which track should I adjust? Include the device and parameter, such as 'Compressor attack'.";
      if (!findContextDevice(undefined, target, context)) {
        return "Which device should I adjust? Name it, for example 'Compressor'.";
      }
    }
  }
  if (/^(?:set\s+)?(?:tempo|bpm)$/.test(text)) {
    return "What tempo should I set?";
  }
  if (/^(?:trigger|launch|fire)\s+scene$/.test(text)) {
    return "Which scene should I trigger?";
  }
  if (/^(?:trigger|launch|fire)\s+clip$/.test(text)) {
    return "Which clip and track should I trigger?";
  }
  if (/^(?:trigger|launch|fire)\s+clip\s+.+$/i.test(text) && !/\b(?:on|in)\b/.test(text)) {
    return "Which track contains that clip?";
  }
  if (/^(?:search|find)(?:\s+(?:the\s+)?browser)?\s+(?:for\s*)?$/.test(text)) {
    return "What should I search for in the Live browser?";
  }
  if (/^(?:load|insert|add)\s+(?:the\s+)?(?:selected|current)\s+browser\s+item$/.test(text) &&
      !context.selectedTrack) {
    return "Which track should I load the browser item onto?";
  }
  if (/^(?:move|route)\b/.test(text)) {
    return "Specify the source and destination, for example 'move bass below drums'.";
  }
  return undefined;
};
