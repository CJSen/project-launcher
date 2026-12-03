import { createProject, type Project } from "../core/project";
import { EDITORS, globalStorageDirectory, type EditorId } from "./editor-config";
import { readRecentEntries } from "./recent-entries";

/**
 * Turns the on-disk history of an editor into projects. Editors that are not
 * installed simply have no storage directory and yield an empty list.
 */
export async function getEditorProjects(editorId: EditorId): Promise<Project[]> {
  const entries = await readRecentEntries(globalStorageDirectory(EDITORS[editorId]));

  return entries.map((entry) =>
    createProject({
      path: entry.path,
      kind: entry.kind,
      source: editorId,
      rank: entry.rank,
      remote: entry.remote,
    }),
  );
}
