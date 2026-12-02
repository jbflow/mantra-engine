# Mantra Engine Architecture

## Overview

**Mantra Engine** is a pure intent parsing library that converts natural language into **Musical Intent Protocol (MIP)** JSON intents. It has no server infrastructure, no DAW integration, and no speech recognition.

```
Mantra Frontend (NextJS)
  - AppController coordinates interpretation and requests
  - DawSocket owns the Ableton WebSocket connection
       ↓ parseTextToIntents / MIP intent
Mantra Engine (TypeScript)
  - parseTextToIntents() → Intent[]
  - validateAndNormalize() → Envelope[]
       ↓
Mantra Remote Script (Python)
  - Executes intents in Ableton Live
```

## Design Principles

- **Host-agnostic**: No DAW-specific logic (Ableton integration is in separate repo)
- **Browser-first**: Core engine runs in browsers and Node.js
- **Schema-driven**: All parsing validated against MIP v0.3 schema
- **Minimal dependencies**: Only `musical-intent-protocol` and `zod`

## Project Structure

```
src/
├── client/
│   └── engine.ts              # Host-agnostic parsing facade
├── nlp/
│   ├── intentParser.ts        # Main NLP parser
│   └── domains/               # Domain-specific parsers
├── core/
│   ├── validator.ts           # Zod validation & normalization
│   ├── router.ts              # Intent routing
│   ├── state.ts               # Session state scaffolding
│   └── logger.ts              # Structured logging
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

// Validate and normalize → Envelope[]
validateAndNormalize(intents: Intent | Intent[]): Result
  ├─ valid: Envelope[]
  └─ invalid: ValidationIssue[]

// Get list of supported domains
supportedDomains(): string[]

// Validate a single intent
validateAndNormalize(intent: Intent): Envelope | ValidationError
```

### Parsing Facade

```typescript
const engine = new MantraEngine();
const result = engine.parseText("play");
```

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

// 2. Validate intents
const { valid } = validateAndNormalize(result.intents);

// 3. The host application sends validated intents through its transport.
```

## Message Protocol

Mantra Engine does not own or define a transport protocol. The frontend's `DawSocket`
sends `intent` requests to the Remote Script, which responds with `ack`, `result`,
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
Live's visible track order for target reconciliation. Selected IDs are null unless the
corresponding entity is present. Browser items include their URI and loadability.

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

**Client → Server**:
```json
{
  "type": "intent",
  "payload": {"domain": "transport", "intent": {"action": "play"}},
  "source": "ui"
}
```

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
  "message": "..."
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
