import type { Project } from "./project";
import { mergeProjects, type SourceResult } from "./deduplication";
import { loadUsage, type UsageStore } from "./usage";
import { SOURCES, type SourceId } from "../sources";
import type { SourceContext } from "../sources/types";

export interface DiscoveryOptions {
  /** Sources the user left enabled. */
  sources: SourceId[];
  scanDirectories: string[];
}

export interface DiscoveryResult {
  /** Merged and de-duplicated projects, without ranking information applied. */
  projects: Project[];
  usage: UsageStore;
  /** Recoverable problems, such as an unreadable scan directory. */
  warnings: string[];
}

/**
 * Collects projects from every enabled source in parallel, merges them and
 * loads the local usage history. Sources that fail are reported as warnings
 * instead of failing the whole search.
 */
export async function discoverProjects(options: DiscoveryOptions): Promise<DiscoveryResult> {
  const warnings: string[] = [];
  const context: SourceContext = { scanDirectories: options.scanDirectories };
  const selected = SOURCES.filter((source) => options.sources.includes(source.id));

  const settled = await Promise.all(
    selected.map(async (source): Promise<SourceResult> => {
      try {
        const loaded = await source.load(context);
        if (loaded.warnings?.length) {
          warnings.push(...loaded.warnings);
        }

        return { source: source.id, projects: loaded.projects };
      } catch (error) {
        warnings.push(`${source.label}: ${error instanceof Error ? error.message : String(error)}`);
        return { source: source.id, projects: [] };
      }
    }),
  );

  return {
    projects: mergeProjects(settled),
    usage: await loadUsage(),
    warnings,
  };
}
