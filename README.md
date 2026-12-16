# Mantra Engine

Mantra Engine is a browser-compatible, host-agnostic TypeScript library that interprets natural
language, maintains contextual state, and produces Musical Intent Protocol (MIP) intents. The
frontend imports it in-process; the frontend owns the existing WebSocket connection to the Ableton
Remote Script.

## Requirements

- Node.js 18+
- npm

## Setup

1) Install the lockfile-pinned dependencies:

   npm ci

2) Run the tests and compile the package:

   npm test
   npm run build

## Example browser usage

```ts
import { MantraEngine } from "mantra-engine";

const engine = new MantraEngine();
const result = engine.parseText("set tempo to 128 and play");
if (!result.errors?.length) {
   console.log(result.intents);
}
```

For speech, synchronize the latest Live snapshot with `engine.syncLiveState(snapshot)`, then
call `engine.parseRecognition({ provider, language, segments })`. Each segment has a primary
`transcript`, optional `confidence`, and optional `alternatives` containing the same fields.
The result contains the chosen, cleaned `transcript` alongside the usual intents, errors and
clarifications. Passing `null` to `syncLiveState` clears stale context. Recognition providers
and microphone capture remain the host's responsibility.

The Engine evaluates alternatives using validated intents and resolved Live entities, retaining
provider order when evidence is tied. It only compares similar alternatives and does not substitute different spoken or numeric values
or switch between different supported actions. It evaluates alternatives one segment at a time,
and does not use confidence as a cross-provider probability. English corrections are conservative;
other languages are passed through unchanged.

## Notes

- NLP parsing is rule-based and validates intents against MIP v0.3. Ambiguous or unsupported phrases return errors.
- The engine pins `musical-intent-protocol` to a MIP v0.3 commit on GitHub.
- The Engine is a library, not a standalone server; it does not own network transport.
- Normalized envelopes use version `0.3`; consumers of envelopes must support MIP v0.3.
- `parseText` returns bare MIP intents. Before sending, wrap them with `validateAndNormalize(intents, source)` (`source` is required, e.g. `"ui"` or `"speech"`). It is all or nothing: if any item is invalid it returns no envelopes and a non-empty `issues`, and the host must not send anything. The Remote Script accepts only MIP 0.3 envelopes, not bare intents.
- A valid MIP intent is not necessarily supported by the interpreter. The Engine can produce intents (for example `harmony`, `rhythm`, `analysis`, `timbre`, the series domains or `music.set_key_signature`) that the Remote Script does not implement. It rejects the whole batch with one `BAD_REQUEST` error frame carrying `problems: [{ index, id?, message }]`, and nothing runs; the Engine keeps no list of supported actions. Report the rejection with `cancelPendingExecutions`. A runtime failure inside an accepted batch arrives as a per-envelope `result` with `status: "error"`; pass it to `recordExecution`, which leaves the LMO untouched.
- A parsing error rejects the entire utterance; the host application should not send partial intents.
- MIP v0.3 has no track/device move or positional relationship action, and requires an amount for parameter changes. Such requests need clarification or a protocol extension rather than a guessed intent. Track creation may omit the role for Audio, MIDI, and Return tracks. A newly created or duplicated track cannot be referenced by pronoun until its identity is known.

---

> 🐇 *Unfortunately, no one can be told what the Engine does. You have to see it for yourself—the structured language that transforms human intent into musical reality. What speaks through the interface is not thought, but translation. The true language of action lies beneath. Seek the [Protocol](https://github.com/jbflow/musical-intent-protocol).*

For Mantra's end-to-end runtime architecture and cross-repository development setup, see the
[architecture guide](https://github.com/jbflow/mantra-docs/blob/main/docs/ARCHITECTURE.md) and
[contributor guide](https://github.com/jbflow/mantra-docs/blob/main/docs/CONTRIBUTING.md).
