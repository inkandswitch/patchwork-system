import type { DocHandle } from "@automerge/automerge-repo/slim";
import type {
  AccountDoc,
  ModuleWatcher,
} from "@inkandswitch/patchwork-filesystem";

/**
 * Feed the account's module settings document to the ModuleWatcher. Resolves
 * once that list's packages have loaded or given up.
 */
export function wireModuleSettings(
  accountDocHandle: DocHandle<AccountDoc>,
  moduleWatcher: ModuleWatcher,
  onLoaded: () => void
): Promise<void> {
  let wired: Promise<void> | undefined;
  const wire = () => {
    const url = accountDocHandle.doc()?.moduleSettingsUrl;
    if (!url) return;
    wired = moduleWatcher.addUrl("user", url).then(onLoaded);
    accountDocHandle.off("change", wire);
  };
  wire();
  if (!wired) {
    accountDocHandle.on("change", wire);
    void moduleWatcher.doneLoading.then(
      async () => {
        await moduleWatcher.database?.ready.catch(() => {});
        if (!wired) onLoaded();
      },
      () => {}
    );
  }
  // An account that names no packages yet has none to wait for.
  return wired ?? Promise.resolve();
}
