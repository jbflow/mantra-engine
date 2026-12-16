# Mantra Engine Architecture

## Overview

**Mantra Engine** is a host-agnostic TypeScript library that interprets natural language, maintains contextual state and generates **Musical Intent Protocol (MIP)** intents. It has no speech recognition or Ableton API dependency. Its Last Musical Object (LMO) stores authoritative Live object references and relationships, not a second copy of the Live object catalogue.

```
Mantra Frontend (NextJS)
  - Speech, text input and presentation
  - Imports Mantra Engine for interpretation and context
  - DawSocket currently owns the Remote Script WebSocket connection
       ↓ Live snapshot / MIP intent
Mantra Engine (TypeScript)
  - Natural-language interpretation and contextual resolution
  - Session snapshot synchronization and LMO lifecycle
  - Successful-result handling and command orchestration state
  - MIP intent validation and normalization
       ↓
Mantra Remote Script (Python)
  - Collects Live state and executes intents in Ableton Live
```

The engine currently runs as a library in the frontend process; a standalone Engine service is deferred. The frontend still sends intents directly to the Remote Script, so process-level separation is not provided by this deployment.

## Design Principles

- **Host-agnostic**: No DAW-specific logic (Ableton integration is in separate repo)
- **Browser and Node.js compatible**: Engine logic runs without browser or Ableton APIs
- **Schema-driven**: All parsing validated against MIP v0.3 schema
- **Minimal dependencies**: Only `musical-intent-protocol`

## Project Structure

```
src/
├── client/
│   └── engine.ts              # Interpretation, contextual state and orchestration facade
├── context/
│   ├── lastMusicalObject.ts   # LMO identity, relationships and lifecycle
│   └── contextualCommands.ts  # Contextual parameter and launch resolution
├── nlp/
│   ├── parser/
│   │   ├── intentParser.ts    # Parse orchestration (clause loop, session projection)
│   │   ├── clauseParser.ts    # Dispatches one clause to the domain parsers
│   │   ├── clarifications.ts  # Clarification questions for incomplete commands
│   │   ├── parseTypes.ts      # ParseContext / ParseResult types
│   │   └── support/           # Clause splitting, target resolution, parser vocabulary
│   ├── domains/               # One parser per protocol domain
│   └── recognition/           # Speech alternatives, musical normalization and vocabulary
├── validation/
│   └── validator.ts           # Schema validation & envelope normalization
├── types/
│   └── protocol.ts            # MIDI action payload type
└── index.ts                   # Public exports
```

## Public API

### Core Functions

```typescript
// Parse natural language → Intent[]
parseTextToIntents(text: string): ParseResult
  ├─ intents: Intent[]
  ├─ errors: ParseError[]
  └─ analysis: AnalysisResult

// Validate and normalize → MIP 0.3 envelopes (all or nothing)
validateAndNormalize(
  payload: Intent | Intent[] | Envelope | Envelope[],
  source: Source            // required: "ui" | "speech" | "api" | "midi" | "osc" | "test"
): { envelopes: Envelope[]; issues?: unknown[] }
  ├─ envelopes: Envelope[]  // input order; [] whenever issues is present
  └─ issues?: unknown[]     // present only when at least one item is invalid

// Get list of supported domains
supportedDomains(): string[]
```

`validateAndNormalize` is the single path from intents to the envelopes the host sends. Items that already
are valid envelopes are kept untouched; bare intents are wrapped with `makeEnvelope` (`version` `"0.3"`,
a unique `id`, a `timestamp` and the given `source`). The batch is validated as a whole: if any item is
invalid, no envelope is returned and `issues` explains why, so a partial batch is never sent. A host must
treat a non-empty `issues` as a failure. `ParseResult.intents` stays bare `Intent[]`; envelopes exist only
at the boundary.

### Parsing Facade

```typescript
const engine = new MantraEngine();
engine.syncLiveState(snapshot);
const result = engine.parseText("solo it");
const contextRevision = engine.beginExecution(result.intents);
// After the Remote Script reports each execution result:
engine.recordExecution(result.intents[0], "ok", details, contextRevision);
```

`syncLiveState` applies authoritative snapshots, follows selection and renames by Live identity, and invalidates references whose objects or relationships are no longer valid. `parseText` accepts an optional explicit target override. `beginExecution` and `recordExecution` keep contextual commands from using stale in-flight state; successful operations update the LMO, while failed operations do not.

Compound commands are parsed and validated as a complete ordered batch before they are sent. Existing track references and selection can be shared between clauses, and track flag changes are projected locally for subsequent toggles. If a clause fails or needs clarification, no intents are returned. The current MIP contract cannot refer to an unnamed newly created or duplicated object within the same batch, and the Remote Script continues the batch after an action fails. Dependent commands that cannot be identified safely must therefore be issued after Live synchronizes. A role-named new track can be referenced in the same batch only when session tracks are available and do not already match that role.

The LMO reference includes the Live session and entity identity, type and parent, with ancestor identities for nested objects. It records whether the context came from Live selection or successful execution. Newly created objects are resolved against a subsequent snapshot before becoming the LMO.

## Supported Domains

MIP v0.3 domains:
- `transport` - Play, stop, record, tempo, navigation
- `structure` - Tracks, clips, devices
- `music` - Notes, quantization, transposition
- `performance` - Scene/clip triggering
- `analysis` - Queries and introspection
- `parameters` - Explicit device parameter changes
- Plus 10+ more specialized domains

## Example Usage

```typescript
import { MantraEngine, parseTextToIntents } from "mantra-engine";

// 1. Parse text
const result = parseTextToIntents("play at 120 bpm");
console.log(result.intents);
// [
//   { domain: "transport", intent: { action: "play" } },
//   { domain: "transport", intent: { action: "set_tempo", tempo: 120 } }
// ]

// 2. Wrap the intents in MIP envelopes; any invalid item means nothing is sent
const { envelopes, issues } = validateAndNormalize(result.intents, "ui");
if (issues) throw new Error("Invalid intents");

// 3. The host application sends the envelopes through its transport.
```

## Message Protocol

Mantra Engine does not own a network transport protocol. The frontend's `DawSocket`
currently sends `intent` requests to the Remote Script, which responds with `ack`, `result`,
`error`, `pong`, or `state` messages. The acknowledgement contains the IDs assigned to the
accepted intents; each result uses the matching ID for correlation. The Remote Script sends a
`state` snapshot on connect and after each batch, and checks for independent Live changes on
the main thread every 250 ms. Only changed snapshots are sent. Disconnects invalidate the
frontend snapshot; a reconnect sends a fresh one. Commands are rejected with a retry message
until a valid snapshot is applied. A `state` message with `state: null` or malformed state
blocks commands and reports a synchronization error.

The snapshot retains the existing track and scene fields for parsing. `session_id` and the
`entities` array describe tracks (including returns and master), devices, rack chains,
parameters, clip slots, session and arrangement clips, take lanes, scenes, cue points and
browser items. Each entity has an `id`, `type`, `name`, `parent_id` and zero-based `index`.
Tracks identify group membership, slots reference their scene, clips and slots report playback
and trigger state, and cue points report their beat position. `visible_track_ids` preserves
Live's visible track order for target reconciliation. Selected track, device, scene and detail
clip IDs are null unless the corresponding entity is present. The scene and clip IDs are
optional when consuming snapshots from older Remote Scripts. Browser items include their URI
and loadability.

Entity IDs are scoped to the running remote script, not persistent Live Set IDs. Their stability
depends on Live object identity, including whether Live reuses object pointers between polls;
browser items with a URI use their URI and parent. A referenced track or device is retained
across unrelated changes and renamed by ID; missing or ambiguous references cannot fall back
to the current selection.

Browser traversal is cached until Live reports a browser full refresh or the client reconnects.
The rest of the session is polled; changes that happen entirely between polls can be missed.
Socket writes run on a worker with a bounded queue; a slow client is disconnected rather than
blocking Live's main thread. Full snapshot construction and JSON serialization still run on
the main thread. Real-Live API behavior, browser refresh notifications and performance have not
yet been validated. Parameter and volume values that are not finite are represented as strings
such as `"-inf"`.

**Client → Server**: `payload` is one MIP 0.3 envelope or an array of them (built with
`validateAndNormalize`). Bare intents are not accepted.
```json
{
  "type": "intent",
  "payload": [{
    "version": "0.3", "id": "…", "timestamp": 1739579325000, "source": "ui",
    "domain": "transport", "intent": {"action": "play"}
  }]
}
```

The Remote Script checks the whole batch before it runs anything. An envelope whose `version` is not
`"0.3"`, a malformed or duplicate `id`, or a domain/action the interpreter has no handler for (for example
`harmony.set_key`, `timbre.adjust` or `analysis.list`: valid MIP, but not supported by this interpreter) is
rejected explicitly. The Engine keeps no list of what the interpreter supports and still produces such
intents; the interpreter's rejection is the signal. A rejected batch is answered with one error frame and
nothing is executed or acknowledged:
```json
{
  "type": "error",
  "code": "BAD_REQUEST",
  "message": "1 problem(s); nothing was executed",
  "problems": [{"index": 1, "id": "…", "message": "unsupported action: harmony.set_key"}]
}
```
An accepted batch gets an `ack` and then one `result` per envelope, in order; a failure inside one
envelope (target not found, bad value) is a `result` with `status: "error"` and `details.message`, and does
not stop the later ones. Hosts report a rejected batch with `cancelPendingExecutions` and each result with
`recordExecution`; only `"ok"` results update the LMO.

**Server → Client** (the state entity list below is abbreviated):
```json
{
  "type": "ack",
  "ids": ["..."],
  "status": "accepted"
}
{
  "type": "result",
  "id": "...",
  "status": "ok",
  "details": {}
}
{
  "type": "error",
  "code": "BAD_REQUEST",
  "message": "...",
  "problems": [{"index": 0, "message": "..."}]
}
{
  "type": "state",
  "state": {
    "session_id": "session-id",
    "visible_track_ids": ["track-id"],
    "entities": [
      {"id": "track-id", "type": "track", "name": "Bass", "parent_id": "session-id",
       "index": 0, "kind": "midi"},
      {"id": "device-id", "type": "device", "name": "Compressor", "parent_id": "track-id",
       "index": 0, "kind": "Compressor"}
    ],
    "tracks": [{"index": 0, "name": "Bass", "mute": false, "solo": false, "arm": false,
                "volume": 0.0, "devices": ["Compressor"], "clips": ["Verse", null]}],
    "return_tracks": [{"index": 0, "name": "Reverb"}],
    "master": {"volume": 0.0},
    "scenes": [{"index": 0, "name": "Intro"}],
    "selected_track": "Bass",
    "selected_device": "Compressor",
    "selected_track_id": "track-id",
    "selected_device_id": "device-id",
    "tempo": 120.0,
    "time_signature": "4/4",
    "is_playing": false,
    "record_mode": false,
    "loop": false
  }
}
```

## Testing

```bash
npm test                # Run all tests
npm run test:coverage   # With coverage
```

Tests focus on:
- Intent parsing correctness
- Domain coverage
- Error handling
- Validation logic

## Out of Scope

- DAW integration (see `mantra-remote-script`)
- Speech recognition
- Wake word detection
- Persistent state/learning
- UI/command builder

## See Also

- [mantra-remote-script](../mantra-remote-script/) - Ableton Live integration
- [mantra-fe](../mantra-fe/) - Frontend application
- [musical-intent-protocol](https://github.com/jbflow/musical-intent-protocol) - MIP schema
