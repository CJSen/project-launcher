import { getPreferenceValues, type Application } from "@raycast/api";
import { EDITOR_IDS, type EditorId } from "./editor-config";
import { parseScanDirectories } from "../sources/filesystem";

/** Mirrors the extension preferences declared in `package.json`. */
export interface ExtensionPreferences {
  sourceVSCode?: boolean;
  sourceCursor?: boolean;
  sourceWindsurf?: boolean;
  sourceVSCodium?: boolean;
  scanDirectories?: string;
  defaultEditor?: Application;
  alternateEditor?: Application;
  terminalApp?: Application;
}

const EDITOR_PREFERENCE_KEYS: Record<EditorId, keyof ExtensionPreferences> = {
  vscode: "sourceVSCode",
  cursor: "sourceCursor",
  windsurf: "sourceWindsurf",
  vscodium: "sourceVSCodium",
};

export function getPreferences(): ExtensionPreferences {
  return getPreferenceValues<ExtensionPreferences>();
}

/** Editors the user ticked in the preferences. */
export function enabledEditors(preferences: ExtensionPreferences): EditorId[] {
  return EDITOR_IDS.filter((editorId) => preferences[EDITOR_PREFERENCE_KEYS[editorId]] === true);
}

/**
 * Directory scanning is always available: as soon as at least one directory is
 * configured it takes part in discovery.
 */
export function isFilesystemEnabled(preferences: ExtensionPreferences): boolean {
  return scanDirectories(preferences).length > 0;
}

export function scanDirectories(preferences: ExtensionPreferences): string[] {
  return parseScanDirectories(preferences.scanDirectories);
}

export function hasEnabledSource(preferences: ExtensionPreferences): boolean {
  return enabledEditors(preferences).length > 0 || isFilesystemEnabled(preferences);
}
