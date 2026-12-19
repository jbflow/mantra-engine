# Core phrase data

The core turns a spoken or typed phrase into a structured intent. It is driven by data in
`data/`, so adding a phrase usually means editing a JSON file, not code.

## Layout

```
src/core/
  data/
    actions/*.json   one file per domain: the phrases and what they mean
    lexicon.json     synonyms that are swapped before matching
  types.ts           the shapes of the data files
  slots/             how each kind of blank ({track}, {bpm}...) is read
  registry/          checks the data when it loads and compiles the phrases
  matcher/           finds the one phrase that matches
  lexicon/           applies the synonyms
  node/              reads data/ from disk (Node only; hosts can supply their own data)
```

## Adding a phrase

Open the domain file in `data/actions/` and add an entry to `actions`:

```json
{
  "action": "rename_track",
  "templates": ["rename track {track} to {name}"],
  "slots": {
    "track": { "type": "track" },
    "name": { "type": "text" }
  },
  "target": "track"
}
```

- `action` is the name of the intent the phrase produces.
- `templates` are the phrases. Each `{name}` is a blank, and each blank must be declared in `slots`.
- `slots` says what kind of value each blank holds. See the list below.
- `fixed` adds values that never change for this phrase, for example `{"control": "volume"}`.
- `target` names the slot whose value becomes the intent's `target`. A list of slot names builds one
  target object instead, for example `["track", "device_name", "parameter_name"]`. Leave it out if no
  slot is a target.
- `implicit_target: true` targets the track in `selected_track` from the context, for phrases such as
  "mute it" or "mute the track". The core never clarifies for these. If no track is selected, the
  phrase is unrecognised.

If you add a new domain, create a new file in `data/actions/`. Every `.json` file there is loaded.

Run the tests after any change:

```sh
npm test
```

The registry rejects mistakes when it loads, with a message that names the action. For example, a
blank with no declared slot, or a slot no template uses.

## Slot types

| Type     | Reads                                  | Options                    |
|----------|----------------------------------------|----------------------------|
| `number` | `12`, `2.5`, `minus 6`                 | `min`, `max`               |
| `text`   | any words                              |                            |
| `track`  | the name of a track in the session     | matched ignoring case      |
| `scene`  | the name of a scene in the session     | matched ignoring case      |
| `device` | the name of a device on any track      | matched ignoring case      |
| `choice` | one of a fixed list of words           | `options`                  |
| `parameter` | the name of a parameter on any device | matched ignoring case      |

A `track`, `scene` or `device` blank only matches names that exist in the session context. This
means the core never guesses at a name. A `device` blank is not yet checked against the track
named in the same phrase, so a device on another track can still match.

## Synonyms

`data/lexicon.json` maps a canonical term to the alternatives people say:

```json
{
  "bass drum": ["kick", "kick drum"]
}
```

Synonyms are replaced longest first, on whole words, before any template is tried.

## Outcomes

- **intent**: exactly one action matched.
- **clarify**: two or more different actions matched. The core does not pick one.
- **unrecognised**: nothing matched.
