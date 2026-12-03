import { execFile } from "child_process";
import { existsSync } from "fs";
import { readFile } from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import { promisify } from "util";
import type { ProjectKind, RemoteTarget } from "../core/project";

const execFileAsync = promisify(execFile);

/** A project path found in an editor's history, ordered by recency. */
export interface RecentEntry {
  /** Absolute local path, or the path on the remote machine. */
  path: string;
  kind: ProjectKind;
  /** 0 is the most recently opened entry of this source. */
  rank: number;
  /** Set when the entry is a remote workspace (SSH, WSL, container). */
  remote?: RemoteTarget;
}

/**
 * Keys used by VS Code and its forks. Newer builds write `recently.opened`,
 * older Electron-main builds wrote `history.recentlyOpenedPathsList`.
 */
const RECENT_STORAGE_KEYS = ["recently.opened", "history.recentlyOpenedPathsList"] as const;

/** Guards against pathological histories; plenty for a launcher. */
const MAX_ENTRIES = 200;

interface StoredEntry {
  folderUri?: string;
  fileUri?: string;
  workspace?: { configPath?: string };
}

interface StoredBackup {
  folders?: StoredEntry[];
  workspaces?: StoredEntry[];
}

interface StoredState {
  backupWorkspaces?: StoredBackup;
  profileAssociations?: { workspaces?: Record<string, string> };
}

interface DatabaseRow {
  key: string;
  value: string;
}

/**
 * Reads the recent projects of an editor.
 *
 * The list lives in one of two places depending on the editor version:
 * 1. the state database (`globalStorage/state.vscdb`, table `ItemTable`), or
 * 2. `globalStorage/storage.json`, where the list is implied by the order of
 *    `profileAssociations.workspaces` (most recently opened last) and by the
 *    windows that are currently open (`backupWorkspaces`).
 */
export async function readRecentEntries(storageDir: string): Promise<RecentEntry[]> {
  if (!existsSync(storageDir)) {
    return [];
  }

  const fromDatabase = await readFromStateDatabase(path.join(storageDir, "state.vscdb"));
  if (fromDatabase.length > 0) {
    return toRecentEntries(fromDatabase);
  }

  return toRecentEntries(await readFromStorageJson(path.join(storageDir, "storage.json")));
}

async function readFromStateDatabase(databasePath: string): Promise<StoredEntry[]> {
  if (!existsSync(databasePath)) {
    return [];
  }

  const placeholders = RECENT_STORAGE_KEYS.map((key) => `'${key}'`).join(", ");
  const rows = await queryDatabase(databasePath, `SELECT key, value FROM ItemTable WHERE key IN (${placeholders})`);

  // Prefer the modern key when both are present.
  for (const storageKey of RECENT_STORAGE_KEYS) {
    const row = rows.find((candidate) => candidate.key === storageKey);
    if (!row) {
      continue;
    }

    const entries = parseEntryArray(row.value);
    if (entries.length > 0) {
      return entries;
    }
  }

  return [];
}

async function queryDatabase(databasePath: string, query: string): Promise<DatabaseRow[]> {
  try {
    const { DatabaseSync } = (await import("node:sqlite")) as unknown as {
      DatabaseSync: new (
        file: string,
        options?: { readOnly?: boolean },
      ) => {
        prepare: (sql: string) => { all: () => unknown[] };
        close: () => void;
      };
    };

    const database = new DatabaseSync(databasePath, { readOnly: true });
    try {
      return database.prepare(query).all() as DatabaseRow[];
    } finally {
      database.close();
    }
  } catch {
    // `node:sqlite` is unavailable or the database is locked: fall back to the CLI.
  }

  try {
    const { stdout } = await execFileAsync("sqlite3", ["-json", databasePath, query]);
    const parsed: unknown = JSON.parse(stdout.trim() || "[]");
    return Array.isArray(parsed) ? (parsed as DatabaseRow[]) : [];
  } catch {
    return [];
  }
}

function parseEntryArray(value: string): StoredEntry[] {
  try {
    const parsed: unknown = JSON.parse(value);
    const entries = isRecord(parsed) ? parsed.entries : undefined;
    return Array.isArray(entries) ? (entries.filter(isStoredEntry) as StoredEntry[]) : [];
  } catch {
    return [];
  }
}

async function readFromStorageJson(storageJsonPath: string): Promise<StoredEntry[]> {
  if (!existsSync(storageJsonPath)) {
    return [];
  }

  let state: StoredState;
  try {
    state = JSON.parse(await readFile(storageJsonPath, "utf8")) as StoredState;
  } catch {
    return [];
  }

  const entries: StoredEntry[] = [];

  // Currently open windows are the most recent ones.
  const backup = state.backupWorkspaces;
  for (const entry of [...(backup?.workspaces ?? []), ...(backup?.folders ?? [])].reverse()) {
    if (isStoredEntry(entry)) {
      entries.push(entry);
    }
  }

  // The association map is appended in opening order, so the last key is the
  // most recently opened workspace.
  const associations = state.profileAssociations?.workspaces ?? {};
  for (const uri of Object.keys(associations).reverse()) {
    entries.push(uri.endsWith(".code-workspace") ? { workspace: { configPath: uri } } : { folderUri: uri });
  }

  return entries;
}

function toRecentEntries(entries: StoredEntry[]): RecentEntry[] {
  const seen = new Set<string>();
  const recent: RecentEntry[] = [];

  for (const entry of entries) {
    if (recent.length >= MAX_ENTRIES) {
      break;
    }

    const resolved = resolveEntry(entry);
    if (!resolved) {
      continue;
    }

    // Remote paths alone are ambiguous across hosts, so the URI identifies them.
    const key = resolved.remote?.uri ?? resolved.path;
    if (seen.has(key)) {
      continue;
    }

    seen.add(key);
    recent.push({ ...resolved, rank: recent.length });
  }

  return recent;
}

type ResolvedEntry = Pick<RecentEntry, "path" | "kind" | "remote">;

function resolveEntry(entry: StoredEntry): ResolvedEntry | undefined {
  const workspacePath = entry.workspace?.configPath;
  const uri = workspacePath ?? entry.folderUri ?? entry.fileUri;
  if (!uri) {
    return undefined;
  }

  // A lone `fileUri` is a file opened directly in the editor; folders and
  // workspace files come with their own key.
  const kind: ProjectKind = uri.endsWith(".code-workspace")
    ? "workspace"
    : entry.fileUri && !entry.folderUri && !workspacePath
      ? "file"
      : "folder";

  if (uri.startsWith("vscode-remote://")) {
    const remote = toRemoteTarget(uri);
    return remote ? { path: remote.path, kind, remote } : undefined;
  }

  const localPath = toLocalPath(uri);
  return localPath ? { path: localPath, kind } : undefined;
}

/**
 * Converts a `file://` URI into an absolute path. Other schemes are handled by
 * `toRemoteTarget`.
 */
function toLocalPath(uri: string): string | undefined {
  if (!uri.startsWith("file://")) {
    return undefined;
  }

  try {
    return fileURLToPath(uri);
  } catch {
    return undefined;
  }
}

/** `vscode-remote://ssh-remote%2Bhost/home/me/app` → authority + remote path. */
function toRemoteTarget(uri: string): RemoteTarget | undefined {
  try {
    const parsed = new URL(uri);
    const authority = decodeURIComponent(parsed.host);
    if (!authority) {
      return undefined;
    }

    const remotePath = decodeURIComponent(parsed.pathname);

    // A remote window opened by URI may carry window state in the query string.
    return { authority, uri: uri.split("?")[0], path: remotePath || "/" };
  } catch {
    return undefined;
  }
}

function isStoredEntry(value: unknown): value is StoredEntry {
  return isRecord(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
