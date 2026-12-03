import { homedir } from "os";
import path from "path";

/**
 * `globalStorage` directory of an editor, mirroring the layout the editors use:
 * - macOS:   ~/Library/Application Support/<folder>/User/globalStorage
 * - Windows: %APPDATA%/<folder>/User/globalStorage
 * - Linux:   ~/.config/<folder>/User/globalStorage
 *
 * `<folder>` is `product.nameShort` of the build, i.e. "Code" for VS Code and
 * "VSCodium" for VSCodium.
 */
export function globalStorageDirectory(storageFolder: string): string {
  if (process.platform === "win32") {
    const appData = process.env.APPDATA ?? path.join(homedir(), "AppData", "Roaming");
    return path.join(appData, storageFolder, "User", "globalStorage");
  }

  if (process.platform === "darwin") {
    return path.join(homedir(), "Library", "Application Support", storageFolder, "User", "globalStorage");
  }

  return path.join(homedir(), ".config", storageFolder, "User", "globalStorage");
}

/** Rewrites a `vscode-remote://` URI into the URL scheme the editor registers. */
export function remoteUriForScheme(remoteUri: string, scheme: string): string {
  return remoteUri.replace(/^vscode-remote:\/\//, `${scheme}://vscode-remote/`);
}
