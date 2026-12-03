import type { Project } from "./project";
import { mergeProjects, type SourceResult } from "./deduplication";
import { loadUsage, type UsageStore } from "./usage";
import type { EditorId, SourceId } from "../lib/editor-config";
import { getVSCodeProjects } from "../sources/vscode";
import { getCursorProjects } from "../sources/cursor";
import { getWindsurfProjects } from "../sources/windsurf";
import { getVSCodiumProjects } from "../sources/vscodium";
import { getFilesystemProjects } from "../sources/filesystem";

export interface DiscoveryOptions {
  editors: EditorId[];
  scanDirectories: string[];
}

export interface DiscoveryResult {
  /** Merged and de-duplicated projects, without ranking information applied. */
  projects: Project[];
  usage: UsageStore;
  /** Recoverable problems, such as an unreadable scan directory. */
  warnings: string[];
}

const EDITOR_LOADERS: Record<EditorId, () => Promise<Project[]>> = {
  vscode: getVSCodeProjects,
  cursor: getCursorProjects,
  windsurf: getWindsurfProjects,
  vscodium: getVSCodiumProjects,
};

/**
 * Collects projects from every enabled source in parallel, merges them and
 * loads the local usage history. Sources that fail are reported as warnings
 * instead of failing the whole search.
 */
export async function discoverProjects(options: DiscoveryOptions): Promise<DiscoveryResult> {
  const warnings: string[] = [];
  const results: SourceResult[] = [];

  const tasks: { source: SourceId; load: () => Promise<Project[]> }[] = options.editors.map((editor) => ({
    source: editor,
    load: EDITOR_LOADERS[editor],
  }));

  if (options.scanDirectories.length > 0) {
    tasks.push({
      source: "filesystem",
      load: async () => {
        const scanned = await getFilesystemProjects(options.scanDirectories);
        warnings.push(...scanned.warnings);
        return scanned.projects;
      },
    });
  }

  const settled = await Promise.all(
    tasks.map(async (task) => {
      try {
        return { source: task.source, projects: await task.load() };
      } catch (error) {
        warnings.push(`${task.source}: ${error instanceof Error ? error.message : String(error)}`);
        return { source: task.source, projects: [] as Project[] };
      }
    }),
  );

  for (const result of settled) {
    results.push(result);
  }

  return {
    projects: mergeProjects(results),
    usage: await loadUsage(),
    warnings,
  };
}
