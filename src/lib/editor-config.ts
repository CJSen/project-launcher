import { homedir } from "os";
import path from "path";

/** Editors whose "recently opened" list can be read from disk. */
export type EditorId = "vscode" | "cursor" | "windsurf" | "vscodium";

/** Everything that can contribute projects to the unified list. */
export type SourceId = EditorId | "filesystem";

export interface EditorDefinition {
  id: EditorId;
  /** Human readable name, also used for the source badge. */
  name: string;
  /**
   * Directory name used by the editor under `Application Support` (macOS) or
   * `%APPDATA%` (Windows). This is the value of `product.nameShort` in the
   * editor's `product.json`, e.g. "Code" for VS Code and "VSCodium" for VSCodium.
   */
  storageFolder: string;
  /** macOS bundle identifier, used to detect a locally installed build. */
  bundleId: string;
  /** URL scheme the editor registers, used to open remote workspaces. */
  urlScheme: string;
}

export const EDITORS: Record<EditorId, EditorDefinition> = {
  vscode: {
    id: "vscode",
    name: "VS Code",
    storageFolder: "Code",
    bundleId: "com.microsoft.VSCode",
    urlScheme: "vscode",
  },
  cursor: {
    id: "cursor",
    name: "Cursor",
    storageFolder: "Cursor",
    bundleId: "com.todesktop.230313mzl4w4u92",
    urlScheme: "cursor",
  },
  windsurf: {
    id: "windsurf",
    name: "Windsurf",
    storageFolder: "Windsurf",
    bundleId: "com.exafunction.windsurf",
    urlScheme: "windsurf",
  },
  vscodium: {
    id: "vscodium",
    name: "VSCodium",
    storageFolder: "VSCodium",
    bundleId: "com.vscodium",
    urlScheme: "vscodium",
  },
};

export const EDITOR_IDS: EditorId[] = ["vscode", "cursor", "windsurf", "vscodium"];

export const SOURCE_LABELS: Record<SourceId, string> = {
  vscode: EDITORS.vscode.name,
  cursor: EDITORS.cursor.name,
  windsurf: EDITORS.windsurf.name,
  vscodium: EDITORS.vscodium.name,
  filesystem: "Scan",
};

/** Order used when a project comes from more than one source. */
export const SOURCE_ORDER: SourceId[] = [...EDITOR_IDS, "filesystem"];

/**
 * Editor an application belongs to. Remote workspaces can only be reopened
 * through the URL scheme of the editor that knows the remote host, so the
 * action target has to be mapped back to a known build.
 */
export function editorForApplication(application?: { bundleId?: string; name?: string; path?: string }) {
  if (!application) {
    return undefined;
  }

  const byBundleId = EDITOR_IDS.map((id) => EDITORS[id]).find((editor) => editor.bundleId === application.bundleId);
  if (byBundleId) {
    return byBundleId;
  }

  const haystack = `${application.name ?? ""} ${application.path ?? ""}`.toLowerCase();
  return EDITOR_IDS.map((id) => EDITORS[id]).find((editor) => haystack.includes(editor.name.toLowerCase()));
}

/** Rewrites a `vscode-remote://` URI into the URL scheme the editor registers. */
export function remoteUriForScheme(remoteUri: string, scheme: string): string {
  return remoteUri.replace(/^vscode-remote:\/\//, `${scheme}://vscode-remote/`);
}

/**
 * `globalStorage` directory of an editor. Raycast extensions run with the user's
 * home directory available, so the layout mirrors what the editors use:
 * - macOS:   ~/Library/Application Support/<folder>/User/globalStorage
 * - Windows: %APPDATA%/<folder>/User/globalStorage
 * - Linux:   ~/.config/<folder>/User/globalStorage
 */
export function globalStorageDirectory(editor: EditorDefinition): string {
  if (process.platform === "win32") {
    const appData = process.env.APPDATA ?? path.join(homedir(), "AppData", "Roaming");
    return path.join(appData, editor.storageFolder, "User", "globalStorage");
  }

  if (process.platform === "darwin") {
    return path.join(homedir(), "Library", "Application Support", editor.storageFolder, "User", "globalStorage");
  }

  return path.join(homedir(), ".config", editor.storageFolder, "User", "globalStorage");
}
