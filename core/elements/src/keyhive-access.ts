import type { AutomergeUrl } from "@automerge/automerge-repo/slim";
import type { PatchworkHive } from "@inkandswitch/patchwork-plugins";

/** Whether `hive` says this device may open `docUrl`. */
export function hasActiveAccess(
  hive: PatchworkHive,
  docUrl: AutomergeUrl
): Promise<boolean> {
  return hive.canRead(docUrl);
}
