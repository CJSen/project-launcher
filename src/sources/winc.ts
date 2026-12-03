import { Color } from "@raycast/api";
import { readFile } from "fs/promises";
import { homedir } from "os";
import path from "path";
import { createProject } from "../core/project";
import type { SourceDefinition } from "./types";

/** Guards against pathological histories; plenty for a launcher. */
const MAX_ENTRIES = 200;

/**
 * Winc is not a VS Code fork: it keeps its state in a single `state.json`, whose
 * `recent` array holds the opened folders, most recent first.
 */
export const wincSource: SourceDefinition<"winc"> = {
  id: "winc",
  label: "Winc",
  icon: "winc.png",
  color: Color.Magenta,
  preferenceKey: "sourceWinc",
  app: { name: "Winc", bundleId: "com.deeix.winc", urlScheme: "winc" },
  async load() {
    const recent = await readRecentProjects();

    return {
      projects: recent.map((projectPath, rank) =>
        createProject({
          path: projectPath,
          source: "winc",
          rank,
        }),
      ),
    };
  },
};

/** Data directory of Winc, mirroring the layout of the app itself. */
function stateDirectory(): string {
  if (process.platform === "win32") {
    const appData = process.env.APPDATA ?? path.join(homedir(), "AppData", "Roaming");
    return path.join(appData, "winc");
  }

  if (process.platform === "darwin") {
    return path.join(homedir(), "Library", "Application Support", "winc");
  }

  return path.join(homedir(), ".config", "winc");
}

/**
 * Reads `recent` from `state.json`. The file is only ever read: Winc rewrites it
 * itself, and a missing or half-written file simply yields no projects.
 */
async function readRecentProjects(): Promise<string[]> {
  let raw: string;
  try {
    raw = await readFile(path.join(stateDirectory(), "state.json"), "utf8");
  } catch {
    return [];
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }

  const recent = isRecord(parsed) ? parsed.recent : undefined;
  if (!Array.isArray(recent)) {
    return [];
  }

  const seen = new Set<string>();
  const projects: string[] = [];

  for (const entry of recent) {
    if (projects.length >= MAX_ENTRIES) {
      break;
    }

    if (typeof entry !== "string" || !entry || seen.has(entry)) {
      continue;
    }

    seen.add(entry);
    projects.push(entry);
  }

  return projects;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
