import { Color } from "@raycast/api";
import { vscodeFamilySource } from "./vscode-family";

export const vscodeSource = vscodeFamilySource({
  id: "vscode",
  label: "VS Code",
  color: Color.Blue,
  preferenceKey: "sourceVSCode",
  storageFolder: "Code",
  bundleId: "com.microsoft.VSCode",
  urlScheme: "vscode",
});
