import type { Project } from "../core/project";
import { getEditorProjects } from "../lib/editor-projects";

export function getVSCodiumProjects(): Promise<Project[]> {
  return getEditorProjects("vscodium");
}
