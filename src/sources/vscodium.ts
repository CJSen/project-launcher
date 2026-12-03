import { Color } from "@raycast/api";
import { vscodeFamilySource } from "./vscode-family";

export const vscodiumSource = vscodeFamilySource({
  id: "vscodium",
  label: "VSCodium",
  color: Color.Orange,
  preferenceKey: "sourceVSCodium",
  storageFolder: "VSCodium",
  bundleId: "com.vscodium",
  urlScheme: "vscodium",
});
