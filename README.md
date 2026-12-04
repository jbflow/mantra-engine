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

## Notes

- NLP parsing is rule-based and validates intents against MIP v0.3. Ambiguous or unsupported phrases return errors.
- The engine pins `musical-intent-protocol` to a MIP v0.3 commit on GitHub.
- The Engine is a library, not a standalone server; it does not own network transport.
- Normalized envelopes use version `0.3`; consumers of envelopes must support MIP v0.3.
- A parsing error rejects the entire utterance; the host application should not send partial intents.
- MIP v0.3 has no track/device move or positional relationship action, requires a role when creating a track, and requires an amount for parameter changes. Such requests need clarification or a protocol extension rather than a guessed intent. A newly created or duplicated track cannot be referenced by pronoun until its identity is known.
