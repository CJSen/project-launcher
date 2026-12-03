# Project Launcher

One search bar for every project on your machine. Project Launcher merges the recently opened projects of **VS Code**, **Cursor**, **Windsurf**, **VSCodium** and **Winc** with the folders you choose to index, ranks them by frecency, and opens them wherever you want.

## Features

- **One unified list.** The same folder opened in three editors shows up once, with all three sources as badges — each badge is the editor's own logo, bundled in `assets/` so it does not depend on the editor being installed.
- **Single files count.** A script, notebook or note sitting loose in an indexed directory is a project too — it opens in the editor like any folder. Hidden files are skipped.
- **Remote workspaces included.** SSH, WSL and dev-container projects are listed next to local ones and reopened through the editor's URL scheme.
- **Only what you enable.** Every editor has its own checkbox in the extension preferences; directory scanning runs whenever at least one directory is configured. Disabled sources are never read.
- **Frecency ranking.** Recent openings and frequent openings both count, the same way Quick Open Project ranks folders.
- **Fuzzy search over names and paths.** `winc` finds `~/dev/winc-vscode-project`; `dev/winc` finds it too, with a lower score.
- **Pinned projects** always on top, in a separate section.
- **Editor, alternate editor, terminal, Finder** — plus _Open With_, copy path and copy name.
- **Deleted projects are reported**, not silently failing: opening a folder that no longer exists shows a toast instead of doing nothing.

## Data sources

| Source        | Read from                                                                  |
| ------------- | -------------------------------------------------------------------------- |
| VS Code       | `~/Library/Application Support/Code/User/globalStorage`                    |
| Cursor        | `~/Library/Application Support/Cursor/User/globalStorage`                  |
| Windsurf      | `~/Library/Application Support/Windsurf/User/globalStorage`                |
| VSCodium      | `~/Library/Application Support/VSCodium/User/globalStorage`                |
| Scan          | Direct children of the directories you configure: folders **and** files    |

On Windows the same paths live under `%APPDATA%\<editor>\User\globalStorage`, on Linux under `~/.config/<editor>/User/globalStorage`.

### How the recent list is actually read

The editors store the same information in two different places, depending on the build:

1. **`globalStorage/state.vscdb`** — table `ItemTable`, keys `recently.opened` (current builds) or `history.recentlyOpenedPathsList` (older builds). Entries are ordered, most recent first. Read through `node:sqlite`, with a `sqlite3` CLI fallback.
2. **`globalStorage/storage.json`** — used when the database has no such key (this is what VS Code 1.9x does). The list is implied by `profileAssociations.workspaces` (appended in opening order, so the last key is the most recent) and by `backupWorkspaces` (windows that are currently open).

`file://` URIs are converted to absolute paths. `vscode-remote://` URIs become remote projects: the authority is decoded (`ssh-remote+7b2268…` hex payloads turn into `ssh://user@host`) and the entry is reopened through `<scheme>://vscode-remote/<authority>/<path>`, where `<scheme>` is the URL scheme of the editor you open it with, falling back to the editor it was discovered in.

Sources only expose **ordering**, not timestamps. That is why the list is ranked with a rank-based recency bonus, while the real timestamps come from your own usage history: every project you open through Project Launcher is recorded locally.

## Ranking

```
score = frecency(own openings) + 120 / (1 + rank / 3)
```

`frecency` sums the weight of every recorded opening — 100 within the hour, 70 within a day, 50 within a week, 30 within a month, 10 within a year — plus a small bonus for the total number of openings. During a search, the match score dominates and frecency acts as a tie-breaker, so a well-matching project you use every day still beats an equally matching project you never open.

## Shortcuts

| Action                             | Shortcut |
| ---------------------------------- | -------- |
| Open in editor                     | `⌘ E`    |
| Open in alternate editor           | `⌘ ⇧ E`  |
| Open in terminal                   | `⌘ T`    |
| Open in editor and terminal        | `⌘ ⇧ O`  |
| Show in Finder                     | `⌘ F`    |
| Open With…                         | `⌘ O`    |
| Copy path                          | `⌘ ⇧ C`  |
| Copy name                          | `⌘ ⇧ .`  |
| Copy remote URI (remote projects)  | `⌘ ⇧ U`  |
| Pin / unpin                        | `⌘ ⇧ P`  |
| Refresh                            | `⌘ R`    |

The shortcuts follow Quick Open Project, so muscle memory carries over.

## Preferences

- **Data sources**: VS Code, Cursor, Windsurf, VSCodium, Winc — one checkbox each. The first four read their `state.vscdb` / `storage.json` history; Winc reads `recent` from `~/Library/Application Support/winc/state.json`.
- **Directories to scan**: comma separated, `~` is expanded. Scanning is always on; it takes part in discovery as soon as this field is filled. A directory is indexed one level deep, folders and loose files alike; folders containing `.git`, `package.json`, `Cargo.toml`, `go.mod`, `pyproject.toml` and friends are tagged with their stack. For a single file, the terminal and _Open in editor + terminal_ actions work in the containing folder.
- **Default editor** (`⌘E`), **Alternate editor** (`⌘⇧E`), **Terminal** (`⌘T`): any application. Picking `Visual Studio Code`, `Cursor`, … decides what "Open in editor" launches, independently of where the project was discovered.

## Project layout

```
src/
├── search-projects.tsx      # the command: list, sections, action panel
├── core/
│   ├── project.ts           # unified Project model, path identity
│   ├── discovery.ts         # runs every enabled source in parallel
│   ├── deduplication.ts     # merges projects sharing a path
│   ├── ranking.ts           # frecency, fuzzy scoring, ordering
│   └── usage.ts             # local opening history + pins
├── sources/
│   ├── index.ts             # the registry — SOURCES decides what exists
│   ├── types.ts             # the SourceDefinition contract
│   ├── vscode-family.ts     # history → projects, shared by the VS Code forks
│   ├── vscode.ts
│   ├── cursor.ts
│   ├── windsurf.ts
│   ├── vscodium.ts
│   ├── winc.ts              # state.json reader (not a VS Code fork)
│   └── filesystem.ts        # directory scanning + stack detection
├── actions/
│   ├── open-editor.ts
│   ├── open-terminal.ts
│   └── reveal-finder.ts
└── lib/
    ├── editor-paths.ts      # globalStorage locations, remote URI schemes
    ├── recent-entries.ts    # state.vscdb + storage.json readers
    ├── scan-directories.ts  # parsing of the "Directories to Scan" field
    └── preferences.ts       # typed access to the preferences
```

### Adding a source

A source carries its own identity, badge, preference key and loader, so adding
one touches two places:

1. a new file in `sources/`;
2. one line in the `SOURCES` array in `sources/index.ts`.

Badge order, `SourceId`, labels, colours and preference wiring are derived from
that array — no other file has to change. A VS Code fork is only its identity:

```ts
export const traeSource = vscodeFamilySource({
  id: "trae",
  label: "Trae",
  color: Color.Amber,
  preferenceKey: "sourceTrae",
  storageFolder: "Trae",
  bundleId: "com.trae.app",
  urlScheme: "trae",
});
```

Editors with a different storage format (Zed's SQLite database, JetBrains' XML,
Sublime's session file) export a plain `SourceDefinition` instead and do their
own parsing in `load()`.

One thing cannot be derived: `package.json` is the Raycast manifest, so a new
source still needs its `checkbox` entry there. Without it the toggle never
appears and the source stays off.


## Limitations

- Remote workspaces have no local directory, so terminal, Finder and _Open With_ are hidden for them; they are reopened in the editor instead.
- The recent list of an editor is only read; entries are never modified.
- Projects are de-duplicated by path, so two different checkouts of the same repository stay two entries.

## Development

```bash
npm install
npm run dev        # ray develop
npm run build      # ray build -e dist
npm run lint       # ray lint --relaxed (local development)
npm run typecheck  # tsc --noEmit
```

> `author` is a required manifest field and `ray lint` validates it against Raycast's user API. Replace `cjsen` in `package.json` if you publish under a different handle.
