# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.2.0-beta.1] - 2026-12-21

### Added
- Routing and cue point matching from Sprint 3 (`6917d57`).
- Cue point and mixer routing intents, validated via MIP 0.3.1.

### Changed
- Pins `musical-intent-protocol` to tag `v0.3.1` (was `2028316`, MIP 0.3.0).
- Narrows MIP intent types at zod boundaries.

## [0.1.0-alpha.1]

### Added
- Initial in-process engine: transcript parsing and MIP intent validation.
