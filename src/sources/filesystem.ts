import type { Dirent } from "fs";
import { readdir } from "fs/promises";
import { homedir } from "os";
import path from "path";
import { createProject, type Project } from "../core/project";

/** Files that identify the stack of a project, in priority order. */
const TECHNOLOGY_MARKERS: [string, string][] = [
  ["Cargo.toml", "Rust"],
  ["go.mod", "Go"],
  ["pyproject.toml", "Python"],
  ["requirements.txt", "Python"],
  ["package.json", "Node"],
  ["deno.json", "Deno"],
  ["bun.lockb", "Bun"],
  ["pom.xml", "Java"],
  ["build.gradle", "Java"],
  ["build.gradle.kts", "Java"],
  ["composer.json", "PHP"],
  ["Gemfile", "Ruby"],
  ["CMakeLists.txt", "C/C++"],
  ["pubspec.yaml", "Flutter"],
  ["mix.exs", "Elixir"],
  ["Package.swift", "Swift"],
];

/** Directories that are never projects on their own. */
const IGNORED_NAMES = new Set(["node_modules", ".git", ".DS_Store"]);

/** Upper bound of projects contributed per scanned directory. */
const MAX_PROJECTS_PER_DIRECTORY = 500;

/** Parallel directory reads; keeps scanning fast without exhausting file handles. */
const SCAN_CONCURRENCY = 16;

export interface ScanResult {
  projects: Project[];
  /** Non-fatal problems, e.g. a directory that no longer exists. */
  warnings: string[];
}

/**
 * Indexes the direct children of the configured directories: folders are
 * projects, single files are indexed as well (so a lone script or notebook in
 * the root shows up), and `.code-workspace` files become workspace projects.
 * Each directory is read once, plus one shallow read per folder to detect its
 * stack.
 */
export async function getFilesystemProjects(directories: string[]): Promise<ScanResult> {
  const projects = new Map<string, Project>();
  const warnings: string[] = [];

  for (const directory of directories) {
    const absoluteDirectory = expandHome(directory);

    let entries: Dirent[];
    try {
      entries = await readdir(absoluteDirectory, { withFileTypes: true });
    } catch (error) {
      warnings.push(`Cannot read ${absoluteDirectory}: ${errorMessage(error)}`);
      continue;
    }

    const candidates = entries
      .filter((entry) => !IGNORED_NAMES.has(entry.name))
      .filter((entry) => entry.isDirectory() || isIndexableFile(entry))
      .slice(0, MAX_PROJECTS_PER_DIRECTORY);

    const scanned = await mapWithConcurrency(candidates, SCAN_CONCURRENCY, async (entry) => {
      const projectPath = path.join(absoluteDirectory, entry.name);

      // Single files have no stack of their own: the folder around them does.
      if (entry.isFile()) {
        return createProject({ path: projectPath, kind: kindOfFile(entry.name), source: "filesystem" });
      }

      return createProject({
        path: projectPath,
        kind: "folder",
        source: "filesystem",
        technology: await detectTechnology(projectPath),
      });
    });

    for (const project of scanned) {
      if (!projects.has(project.id)) {
        projects.set(project.id, project);
      }
    }
  }

  return { projects: [...projects.values()], warnings };
}

/**
 * Regular files are indexed so that single-file projects (a script, a notebook,
 * a markdown note) are reachable from the launcher. Hidden files are skipped:
 * they are configuration, not projects, and `.DS_Store` alone would pollute
 * every list.
 */
function isIndexableFile(entry: Dirent): boolean {
  return entry.isFile() && !entry.name.startsWith(".");
}

function kindOfFile(name: string): Project["kind"] {
  return name.endsWith(".code-workspace") ? "workspace" : "file";
}

export function parseScanDirectories(value: string | undefined): string[] {
  if (!value) {
    return [];
  }

  return [
    ...new Set(
      value
        .split(",")
        .map((directory) => directory.trim())
        .filter(Boolean),
    ),
  ];
}

async function detectTechnology(projectPath: string): Promise<string | undefined> {
  let names: string[];
  try {
    names = await readdir(projectPath);
  } catch {
    return undefined;
  }

  const marker = TECHNOLOGY_MARKERS.find(([file]) => names.includes(file));
  if (marker) {
    return marker[1];
  }

  return names.includes(".git") ? "Git" : undefined;
}

async function mapWithConcurrency<T, R>(items: T[], limit: number, task: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;

  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      results[index] = await task(items[index]);
    }
  });

  await Promise.all(workers);
  return results;
}

function expandHome(directory: string): string {
  if (directory === "~") {
    return homedir();
  }

  if (directory.startsWith("~/") || directory.startsWith("~\\")) {
    return path.join(homedir(), directory.slice(2));
  }

  return path.resolve(directory);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
