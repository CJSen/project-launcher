import {
  Action,
  ActionPanel,
  Color,
  Icon,
  Keyboard,
  List,
  Toast,
  getPreferenceValues,
  openExtensionPreferences,
  showToast,
  type Application,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect, useMemo, useState } from "react";
import { openProjectInEditor, openProjectInEditorAndTerminal } from "./actions/open-editor";
import { openProjectInTerminal } from "./actions/open-terminal";
import { revealProjectInFinder } from "./actions/reveal-finder";
import { discoverProjects } from "./core/discovery";
import type { Project } from "./core/project";
import { applyUsage, rankProjects } from "./core/ranking";
import { setProjectPinned, type UsageStore } from "./core/usage";
import { SOURCE_COLORS, SOURCE_ICONS, SOURCE_LABELS, sourceById } from "./sources";
import type { RemoveOutcome, SourceDefinition } from "./sources/types";
import { enabledSources, hasEnabledSource, scanDirectories, type ExtensionPreferences } from "./lib/preferences";

const EMPTY_USAGE: UsageStore = { records: {} };

export default function SearchProjects() {
  const preferences = getPreferenceValues<ExtensionPreferences>();

  const { data, isLoading, revalidate, error } = usePromise(async () => {
    const current = getPreferenceValues<ExtensionPreferences>();
    if (!hasEnabledSource(current)) {
      return undefined;
    }

    return discoverProjects({
      sources: enabledSources(current),
      scanDirectories: scanDirectories(current),
    });
  }, []);

  const [usage, setUsage] = useState<UsageStore>(EMPTY_USAGE);
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (data) {
      setUsage(data.usage);
    }
  }, [data]);

  const baseProjects = useMemo(() => (data ? applyUsage(data.projects, usage) : []), [data, usage]);
  const projects = useMemo(() => rankProjects(baseProjects, query, usage), [baseProjects, query, usage]);

  const pinnedProjects = projects.filter((project) => project.pinnedAt !== undefined);
  const recentProjects = projects.filter((project) => project.pinnedAt === undefined);
  const sourcesEnabled = hasEnabledSource(preferences);

  return (
    <List
      isLoading={isLoading}
      filtering={false}
      throttle
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Search projects by name or path"
      navigationTitle="Search Projects"
    >
      {pinnedProjects.length > 0 && (
        <List.Section title="Pinned">
          {pinnedProjects.map((project) => (
            <ProjectItem
              key={project.id}
              project={project}
              preferences={preferences}
              onUsageChange={setUsage}
              onRefresh={revalidate}
            />
          ))}
        </List.Section>
      )}

      <List.Section title="Projects" subtitle={query ? undefined : `${recentProjects.length} projects`}>
        {recentProjects.map((project) => (
          <ProjectItem
            key={project.id}
            project={project}
            preferences={preferences}
            onUsageChange={setUsage}
            onRefresh={revalidate}
          />
        ))}
      </List.Section>

      <List.EmptyView
        icon={sourcesEnabled ? Icon.MagnifyingGlass : Icon.CheckCircle}
        title={emptyTitle({ sourcesEnabled, error, query, warnings: data?.warnings })}
        description={emptyDescription({ sourcesEnabled, query, warnings: data?.warnings })}
        actions={
          <ActionPanel>
            <Action title="Configure Sources" icon={Icon.Gear} onAction={openExtensionPreferences} />
          </ActionPanel>
        }
      />
    </List>
  );
}

interface ProjectItemProps {
  project: Project;
  preferences: ExtensionPreferences;
  onUsageChange: (usage: UsageStore) => void;
  onRefresh: () => void;
}

function ProjectItem({ project, preferences, onUsageChange, onRefresh }: ProjectItemProps) {
  const editor = preferences.defaultEditor;
  const alternateEditor = preferences.alternateEditor;
  const terminal = preferences.terminalApp;
  const isPinned = project.pinnedAt !== undefined;

  // Only sources that can write their history offer a removal; scan results
  // and backup-derived entries have nothing to delete.
  const removableSources = project.sources
    .map((source) => sourceById(source))
    .filter((source): source is SourceDefinition => source !== undefined && source.remove !== undefined);

  const run = async (action: () => Promise<UsageStore | undefined>) => {
    const next = await action();
    if (next) {
      onUsageChange(next);
    }
  };

  const togglePin = async () => {
    const next = await setProjectPinned(project.id, !isPinned);
    onUsageChange(next);
    await showToast({ title: isPinned ? "Unpinned project" : "Pinned project" });
  };

  const removeFromSource = async (source: SourceDefinition) => {
    let outcome: RemoveOutcome | undefined;
    try {
      outcome = await source.remove?.(project);
    } catch (error) {
      // A locked database or a read-only file: report it instead of crashing.
      await showToast({
        style: Toast.Style.Failure,
        title: `Failed to remove from ${source.label}`,
        message: error instanceof Error ? error.message : String(error),
      });
      return;
    }

    if (outcome === "removed") {
      // The row survives while another source still knows the project: say so
      // instead of letting the user think the removal failed.
      const others = project.sources.filter((id) => id !== source.id).map((id) => SOURCE_LABELS[id]);
      await showToast({
        style: Toast.Style.Success,
        title: `Removed from ${source.label}`,
        message:
          others.length > 0 ? `Still listed by ${others.join(", ")}.` : "Restart the editor to sync its own list.",
      });
      onRefresh();
      return;
    }

    await showToast({
      style: Toast.Style.Failure,
      title: outcome === "unsupported" ? `Cannot remove from ${source.label}` : `Not listed in ${source.label}`,
      message:
        outcome === "unsupported"
          ? "This entry comes from the editor's backup state, not its recent list."
          : "The editor no longer lists this project.",
    });
  };

  // The editor's own app icon; a coloured tag when the app is not installed.
  const accessories: List.Item.Accessory[] = project.sources.map((source) => {
    const tooltip = `Found in ${SOURCE_LABELS[source]}`;
    const icon = SOURCE_ICONS[source];

    return icon ? { icon, tooltip } : { tag: { value: SOURCE_LABELS[source], color: SOURCE_COLORS[source] }, tooltip };
  });

  if (project.remote) {
    accessories.push({ tag: { value: "Remote", color: Color.Purple }, tooltip: "Opened over SSH, WSL or a container" });
  }

  if (project.technology) {
    accessories.push({ text: project.technology, tooltip: "Detected stack" });
  }

  if (project.lastOpenedAt) {
    accessories.push({
      text: formatRelativeTime(project.lastOpenedAt),
      tooltip: "Last opened with Project Launcher",
    });
  }

  if (project.frequency > 1) {
    accessories.push({ text: `${project.frequency}×`, tooltip: "Times opened with Project Launcher" });
  }

  return (
    <List.Item
      id={project.id}
      title={project.name}
      subtitle={project.displayPath}
      icon={projectIcon(project)}
      keywords={project.path.split(/[\\/]/).filter(Boolean)}
      accessories={accessories}
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            <Action
              title={`Open in ${appName(editor, "Editor")}`}
              icon={editor ? { fileIcon: editor.path } : Icon.AppWindow}
              shortcut={{ modifiers: ["cmd"], key: "e" }}
              onAction={() => run(() => openProjectInEditor(project, editor))}
            />
            {alternateEditor && (
              <Action
                title={`Open in ${alternateEditor.name}`}
                icon={{ fileIcon: alternateEditor.path }}
                shortcut={{ modifiers: ["cmd", "shift"], key: "e" }}
                onAction={() => run(() => openProjectInEditor(project, alternateEditor))}
              />
            )}
            {!project.remote && (
              <Action
                title={`Open in ${appName(terminal, "Terminal")}`}
                icon={terminal ? { fileIcon: terminal.path } : Icon.Terminal}
                shortcut={{ modifiers: ["cmd"], key: "t" }}
                onAction={() => run(() => openProjectInTerminal(project, terminal))}
              />
            )}
            {!project.remote && (
              <Action
                title={`Open in ${appName(editor, "Editor")} and ${appName(terminal, "Terminal")}`}
                icon={Icon.AppWindowSidebarLeft}
                shortcut={{ modifiers: ["cmd", "shift"], key: "o" }}
                onAction={() => run(() => openProjectInEditorAndTerminal(project, editor, terminal))}
              />
            )}
          </ActionPanel.Section>

          <ActionPanel.Section>
            {!project.remote && (
              <Action
                title="Show in Finder"
                icon={Icon.Finder}
                shortcut={{ modifiers: ["cmd"], key: "f" }}
                onAction={() => revealProjectInFinder(project)}
              />
            )}
            {!project.remote && <Action.OpenWith path={project.path} shortcut={{ modifiers: ["cmd"], key: "o" }} />}
            <Action.CopyToClipboard
              title="Copy Path"
              content={project.path}
              shortcut={{ modifiers: ["cmd", "shift"], key: "c" }}
            />
            {project.remote && (
              <Action.CopyToClipboard
                title="Copy Remote URI"
                content={project.remote.uri}
                shortcut={{ modifiers: ["cmd", "shift"], key: "u" }}
              />
            )}
            <Action.CopyToClipboard
              title="Copy Name"
              content={project.name}
              shortcut={{ modifiers: ["cmd", "shift"], key: "." }}
            />
          </ActionPanel.Section>

          <ActionPanel.Section>
            <Action
              title={isPinned ? "Unpin Project" : "Pin Project"}
              icon={isPinned ? Icon.PinDisabled : Icon.Pin}
              shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
              onAction={togglePin}
            />
            <Action
              title="Refresh"
              icon={Icon.ArrowClockwise}
              shortcut={{ modifiers: ["cmd"], key: "r" }}
              onAction={onRefresh}
            />
            <Action title="Configure Sources" icon={Icon.Gear} onAction={openExtensionPreferences} />
          </ActionPanel.Section>

          {removableSources.length > 0 && (
            <ActionPanel.Section title="Remove from Recent Projects">
              {removableSources.map((source) => (
                <Action
                  key={source.id}
                  title={`Remove from ${source.label}`}
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  shortcut={removableSources.length === 1 ? Keyboard.Shortcut.Common.Remove : undefined}
                  onAction={() => removeFromSource(source)}
                />
              ))}
            </ActionPanel.Section>
          )}
        </ActionPanel>
      }
    />
  );
}

function appName(application: Application | undefined, fallback: string): string {
  return application?.name ?? fallback;
}

function projectIcon(project: Project) {
  if (project.remote) {
    return Icon.Globe;
  }

  return project.kind === "workspace" ? Icon.Code : { fileIcon: project.path };
}

function emptyTitle({
  sourcesEnabled,
  error,
  query,
  warnings,
}: {
  sourcesEnabled: boolean;
  error?: Error;
  query: string;
  warnings?: string[];
}): string {
  if (!sourcesEnabled) {
    return "No Data Sources Enabled";
  }
  if (error) {
    return "Failed to Load Projects";
  }
  if (warnings && warnings.length > 0) {
    return "Nothing Found";
  }
  return query ? "No Matching Project" : "No Projects Found";
}

function emptyDescription({
  sourcesEnabled,
  query,
  warnings,
}: {
  sourcesEnabled: boolean;
  query: string;
  warnings?: string[];
}): string {
  if (!sourcesEnabled) {
    return "Enable VS Code, Cursor, Windsurf, VSCodium or a scan directory in the extension preferences.";
  }
  if (warnings && warnings.length > 0) {
    return warnings.slice(0, 3).join("\n");
  }
  return query
    ? "Try a different name or part of the path."
    : "Open a project in your editor or add a directory to scan, then refresh.";
}

function formatRelativeTime(timestamp: number): string {
  const elapsed = Date.now() - timestamp;
  const minutes = Math.floor(elapsed / 60_000);

  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;

  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;

  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;

  return `${Math.floor(months / 12)}y ago`;
}
