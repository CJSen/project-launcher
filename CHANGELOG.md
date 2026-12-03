# Project Launcher Changelog

## [Bundled source icons] - 2026-12-04

- Source badges show the editor's own logo instead of a text tag
- Icons ship in `assets/` (128×128 PNG) and are declared by each source, so no
  lookup of installed applications happens at runtime
- Directory scanning keeps its coloured tag, as it has no app of its own

## [Winc support] - 2026-12-04

- Added Winc as a data source, reading the `recent` list from
  `~/Library/Application Support/winc/state.json`
- New `sourceWinc` preference, enabled by default

## [Source registry] - 2026-12-04

- Data sources are a registry: each source owns its id, label, badge colour,
  preference key, editor identity and loader in `src/sources`
- Adding an editor is now one file plus one line in `sources/index.ts`; badge
  order, `SourceId`, labels, colours and preference wiring are derived
- Removed the central `lib/editor-config.ts` and `lib/editor-projects.ts` tables
- Fixed a reversed dependency: preference parsing no longer imports from `sources/`

## [Initial Version] - 2026-12-03

- Unified search across the recent projects of VS Code, Cursor, Windsurf and VSCodium
- Optional directory scanning with stack detection (`.git`, `package.json`, `Cargo.toml`, …)
- Frecency ranking with fuzzy search over project names and paths
- Open in editor, alternate editor, terminal, Finder, or any app via _Open With_
- Pin projects, copy path, copy name, refresh
