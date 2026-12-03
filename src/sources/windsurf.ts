import type { Project } from "../core/project";
import { getEditorProjects } from "../lib/editor-projects";

export function getWindsurfProjects(): Promise<Project[]> {
  return getEditorProjects("windsurf");
}
