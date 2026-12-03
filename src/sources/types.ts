import type { Color } from "@raycast/api";
import type { Project } from "../core/project";
import type { ExtensionPreferences } from "../lib/preferences";

/** Everything a source may need from the environment while loading. */
export interface SourceContext {
  scanDirectories: string[];
}

export interface SourceLoadResult {
  projects: Project[];
  /** Non-fatal problems, surfaced to the user instead of failing the search. */
  warnings?: string[];
}

/**
 * A self-contained data source: identity, presentation and loader in one place.
 *
 * Adding an editor means dropping one file in `src/sources` and listing it in
 * `SOURCES` (`src/sources/index.ts`). No lookup table elsewhere has to change.
 */
export interface SourceDefinition<Id extends string = string> {
  /** Stable id, used in `Project.sources` and for badge order. */
  id: Id;
  /** Badge label. */
  label: string;
  /** Badge colour, also the fallback when the source has no bundled icon. */
  color: Color;
  /**
   * Bundled badge icon, referenced by file name from `assets/` — "vscode.png"
   * for `assets/vscode.png`. Shipped with the extension, so it does not depend
   * on the editor being installed locally.
   */
  icon?: string;
  /** Preference checkbox that switches this source on; omit to always run it. */
  preferenceKey?: string;
  /** Custom enabled check, for sources that depend on another preference. */
  isEnabled?(preferences: ExtensionPreferences): boolean;
  /** Editor identity, used to reopen remote workspaces in the right build. */
  app?: { name: string; bundleId?: string; urlScheme: string };
  load(context: SourceContext): Promise<SourceLoadResult>;
}
