import type { DocHandle } from "@automerge/automerge-repo/slim";
import {
  ModuleWatcher,
  PackageDatabase,
  type AccountDoc,
} from "@inkandswitch/patchwork-filesystem";
import type { Repo } from "@automerge/automerge-repo/slim";
import { afterEach, describe, expect, it, vi } from "vitest";
import { wireModuleSettings } from "../src/module-settings.js";

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => (resolve = done));
  return { promise, resolve };
}

function setup(url?: AccountDoc["moduleSettingsUrl"]) {
  const site = deferred();
  const accountList = deferred();
  let change: (() => void) | undefined;
  const account = {
    doc: () => ({ moduleSettingsUrl: url }),
    on: (_event: string, listener: () => void) => (change = listener),
    off: () => (change = undefined),
  } as unknown as DocHandle<AccountDoc>;
  const watcher = {
    doneLoading: site.promise,
    addUrl: vi.fn(() => accountList.promise),
    database: { ready: Promise.resolve() },
  } as unknown as ModuleWatcher;
  const onLoaded = vi.fn();
  return {
    site,
    accountList,
    watcher,
    onLoaded,
    start: () => wireModuleSettings(account, watcher, onLoaded),
    setUrl: (next: AccountDoc["moduleSettingsUrl"]) => {
      url = next;
      change?.();
    },
  };
}

describe("wireModuleSettings", () => {
  it("prunes after the site lists load when the account has no list", async () => {
    const { site, onLoaded, start } = setup();
    await start();
    expect(onLoaded).not.toHaveBeenCalled();
    site.resolve();
    await site.promise;
    await vi.waitFor(() => expect(onLoaded).toHaveBeenCalledOnce());
  });

  it("waits for the account list when it exists", async () => {
    const { site, accountList, watcher, onLoaded, start } =
      setup("automerge:settings");
    const loaded = start();
    site.resolve();
    await site.promise;
    expect(onLoaded).not.toHaveBeenCalled();
    expect(watcher.addUrl).toHaveBeenCalledWith("user", "automerge:settings");
    accountList.resolve();
    await loaded;
    expect(onLoaded).toHaveBeenCalledOnce();
  });

  it("waits for a list added while the site lists are loading", async () => {
    const { site, accountList, onLoaded, start, setUrl } = setup();
    await start();
    setUrl("automerge:settings");
    site.resolve();
    await site.promise;
    expect(onLoaded).not.toHaveBeenCalled();
    accountList.resolve();
    await accountList.promise;
    expect(onLoaded).toHaveBeenCalledOnce();
  });

  it("waits for a list added while saved packages are hydrating", async () => {
    const { site, accountList, watcher, onLoaded, start, setUrl } = setup();
    const hydration = deferred();
    watcher.database!.ready = hydration.promise;
    await start();
    site.resolve();
    await site.promise;
    setUrl("automerge:settings");
    hydration.resolve();
    await hydration.promise;
    expect(onLoaded).not.toHaveBeenCalled();
    accountList.resolve();
    await accountList.promise;
    expect(onLoaded).toHaveBeenCalledOnce();
  });

  it("removes hydrated unlisted packages only after the site list is read", async () => {
    const site = deferred();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        await site.promise;
        return { ok: true, json: async () => ({ modules: [] }) };
      })
    );
    const watcher = new ModuleWatcher(
      {} as Repo,
      { system: "http://example.test/modules.json" },
      () => {}
    );
    const database = new PackageDatabase();
    watcher.database = database;
    const hydration = deferred();
    database.ready = hydration.promise;
    const add = (key: string) =>
      database.add({
        key,
        version: "v1",
        importUrl: key,
        plugins: [],
        addedBy: { by: "package-list", entry: key },
      });
    const account = {
      doc: () => ({}),
      on: () => {},
      off: () => {},
    } as unknown as DocHandle<AccountDoc>;
    try {
      await wireModuleSettings(account, watcher, () => {
        void watcher.forgetUnlisted();
      });
      add("http://example.test/removed");
      hydration.resolve();
      await hydration.promise;
      expect(database.get("http://example.test/removed")).toBeDefined();
      site.resolve();
      await watcher.doneLoading;
      await vi.waitFor(() =>
        expect(database.get("http://example.test/removed")).toBeUndefined()
      );
    } finally {
      watcher.dispose();
    }
  });
});

afterEach(() => vi.unstubAllGlobals());
