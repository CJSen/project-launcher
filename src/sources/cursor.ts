import type { Project } from "../core/project";
import { getEditorProjects } from "../lib/editor-projects";

export function getCursorProjects(): Promise<Project[]> {
  return getEditorProjects("cursor");
}
