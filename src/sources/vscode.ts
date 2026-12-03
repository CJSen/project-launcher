import type { Project } from "../core/project";
import { getEditorProjects } from "../lib/editor-projects";

export function getVSCodeProjects(): Promise<Project[]> {
  return getEditorProjects("vscode");
}
