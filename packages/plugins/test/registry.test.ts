import {
  encodeHeads,
  generateAutomergeUrl,
  parseAutomergeUrl,
  stringifyAutomergeUrl,
  type DocumentId,
  type UrlHeads,
} from "@automerge/automerge-repo/slim";
import { packages, sourceOf } from "@inkandswitch/patchwork-filesystem";
import { describe, expect, it } from "vitest";
import { PluginRegistry } from "../src/registry/registry.js";
import { getFallbackTool, getSupportedToolsForType } from "../src/tools.js";
import {
  getRegistry,
  registerPlugins,
  unregisterPlugins,
} from "../src/registry/index.js";
import { isLoadablePlugin, isLoadedPlugin } from "../src/registry/guards.js";

// repo 3 document ids, which are longer than repo 2's
const ID = parseAutomergeUrl(generateAutomergeUrl()).documentId;
const OTHER = parseAutomergeUrl(generateAutomergeUrl()).documentId;

// Heads of two versions, shaped as automerge's are, to pin urls of the
// documents above to.
const v1 = encodeHeads(["a1".repeat(32)] as never);
const v2 = encodeHeads(["b2".repeat(32)] as never);
const at = (id: string, heads: UrlHeads) =>
  stringifyAutomergeUrl({ documentId: id as DocumentId, heads });

const plugin = (type: string, id: string) =>
  ({ type, id, name: id, load: async () => ({}) }) as any;

describe("registerPlugins and unregisterPlugins", () => {
  it("legacy tool selection matches datatype IDs regardless of case", () => {
    const url = "https://example.test/legacy-case.js";
    registerPlugins([
      { ...plugin("patchwork:tool", "wild"), supportedDatatypes: "*" },
      { ...plugin("patchwork:tool", "specific"), supportedDatatypes: ["Mixed-Type", 1] },
    ], url);
    try {
      expect(getSupportedToolsForType("MIXED-TYPE").map((p) => p.id))
        .toEqual(expect.arrayContaining(["specific", "wild"]));
      expect(getFallbackTool({ "@patchwork": { type: "mixed-type" } })?.id).toBe("specific");
    } finally {
      packages.remove(sourceOf(url)!);
    }
  });

  it("normalizes IDs across registration, lookup, loading, and removal", async () => {
    const registry = getRegistry("test:mixed-id");
    const url = "https://example.test/mixed-id.js";
    registry.register(plugin("test:mixed-id", "Thing"), url);
    registry.register(plugin("test:mixed-id", "THING"), url);
    expect(packages.get(sourceOf(url)!)?.plugins.map((p) => p.id)).toEqual(["thing"]);
    expect(registry.get("ThInG")?.id).toBe("thing");
    expect((await registry.load("THING"))?.id).toBe("thing");
    expect(registry.remove("THING")).toBe(true);
    expect(registry.has("thing")).toBe(false);
  });

  it("wakes loadWhenReady for a mixed-case ID", async () => {
    const registry = getRegistry("test:wait-mixed-id");
    const pending = registry.loadWhenReady("THING");
    const url = "https://example.test/wait-mixed-id.js";
    registry.register(plugin("test:wait-mixed-id", "Thing"), url);
    expect((await pending).id).toBe("thing");
    packages.remove(sourceOf(url)!);
  });

  it("uses one registry for mixed-case types and replaces a matching plugin", () => {
    const url = "https://example.test/case.js";
    const registry = getRegistry("TEST:MixedCase");
    expect(registry).toBe(getRegistry("test:mixedcase"));
    registerPlugins([plugin("TEST:MixedCase", "A")], url);
    expect(registry.get("A")?.type).toBe("test:mixedcase");
    registry.register(plugin("Test:MixedCase", "A"), url);
    expect(packages.get(sourceOf(url)!)?.plugins).toHaveLength(1);
    unregisterPlugins(url);
  });

  it("normalizes the first plugin type in a registry without an explicit type", () => {
    const url = "https://example.test/first-case.js";
    const registry = new PluginRegistry();
    registry.register(plugin("Custom:First", "A"), url);
    expect(registry.get("A")?.type).toBe("custom:first");
    unregisterPlugins(url);
  });
  it("unregisters a package's plugins at any heads", () => {
    const type = "test:unregister-any-heads";
    const registry = getRegistry(type);
    registerPlugins([plugin(type, "a")], at(ID, v1));
    registerPlugins([plugin(type, "b")], at(OTHER, v2));

    unregisterPlugins(`automerge:${ID}`);

    expect(registry.has("a")).toBe(false);
    expect(registry.has("b")).toBe(true);
    unregisterPlugins(`automerge:${OTHER}`);
  });

  it("unregisters by a url at heads too", () => {
    const type = "test:unregister-with-heads";
    const registry = getRegistry(type);
    registerPlugins([plugin(type, "a")], at(ID, v1));

    unregisterPlugins(at(ID, v2));

    expect(registry.has("a")).toBe(false);
  });

  it("compares non-automerge urls exactly", () => {
    const type = "test:unregister-exact";
    const registry = getRegistry(type);
    registerPlugins([plugin(type, "a")], "https://example.test/a.js");

    unregisterPlugins("https://example.test/b.js");
    expect(registry.has("a")).toBe(true);

    unregisterPlugins("https://example.test/a.js");
    expect(registry.has("a")).toBe(false);
  });

  it("treats service worker urls at different heads as one package", () => {
    const type = "test:unregister-sw";
    const registry = getRegistry(type);
    registerPlugins(
      [plugin(type, "a")],
      `http://localhost/${encodeURIComponent(at(ID, v1))}/path/entry.js`
    );

    unregisterPlugins(`http://localhost/automerge%3A${ID}/path/entry.js`);

    expect(registry.has("a")).toBe(false);
  });

  it("doesn't take a plain url with the document's id in it for the package", () => {
    const type = "test:unregister-sw-plain";
    const registry = getRegistry(type);
    registerPlugins(
      [plugin(type, "a")],
      `http://localhost/${encodeURIComponent(at(ID, v1))}/path/entry.js`
    );

    unregisterPlugins(`http://localhost/${ID}/path/entry.js`);

    expect(registry.has("a")).toBe(true);
    unregisterPlugins(`http://localhost/automerge%3A${ID}/path/entry.js`);
  });

  it("drops a plugin the next version of the package no longer provides", () => {
    const type = "test:reload-drops";
    const registry = getRegistry(type);
    registerPlugins(
      [plugin(type, "kept"), plugin(type, "renamed-old")],
      at(ID, v1)
    );

    registerPlugins(
      [plugin(type, "kept"), plugin(type, "renamed-new")],
      at(ID, v2)
    );

    expect(registry.has("renamed-old")).toBe(false);
    expect(registry.has("renamed-new")).toBe(true);
    expect(registry.get("kept")?.importUrl).toBe(at(ID, v2));
    unregisterPlugins(`automerge:${ID}`);
  });

  it("replaces plugins the new version still provides without removing them", () => {
    const type = "test:reload-in-place";
    const registry = getRegistry(type);
    registerPlugins([plugin(type, "kept")], at(ID, v1));
    const removed: string[] = [];
    registry.on("removed", (id) => void removed.push(id));

    registerPlugins([plugin(type, "kept")], at(ID, v2));

    expect(removed).toEqual([]);
    unregisterPlugins(`automerge:${ID}`);
  });

  it("leaves a plugin another package has since overridden", () => {
    const type = "test:reload-overridden";
    const registry = getRegistry(type);
    registerPlugins([plugin(type, "shared")], at(ID, v1));
    registerPlugins([plugin(type, "shared")], at(OTHER, v1));

    registerPlugins([], at(ID, v2));

    expect(registry.get("shared")?.importUrl).toBe(at(OTHER, v1));
    unregisterPlugins(`automerge:${ID}`);
    unregisterPlugins(`automerge:${OTHER}`);
  });
});

describe("registerPlugins and the package database", () => {
  it("registerPlugins adds a js entry with a stack", () => {
    const url = "https://example.test/js-entry.js";
    registerPlugins([plugin("test:db-js", "a")], url);

    const entry = packages.get(sourceOf(url)!)!;
    expect(entry.importUrl).toBe(url);
    expect(entry.version).toBe(url);
    expect(entry.plugins.map((p) => p.id)).toEqual(["a"]);
    expect(entry.addedBy).toHaveLength(1);
    expect(entry.addedBy[0]).toMatchObject({ by: "js", url });
    expect((entry.addedBy[0] as { stack: string }).stack).toContain("Error");
    unregisterPlugins(url);
    packages.remove(sourceOf(url)!);
  });

  it("registerPlugins after the watcher's add at the same url leaves the entry alone", () => {
    const url = at(ID, v1);
    const key = sourceOf(url)!;
    const listed = packages.add({
      key,
      version: "a1",
      importUrl: url,
      plugins: [{ type: "test:db-listed", id: "a" }],
      addedBy: { by: "package-list", entry: `automerge:${ID}` },
    });

    registerPlugins([plugin("test:db-listed", "a")], url);

    const entry = packages.get(key)!;
    expect(entry).toBe(listed);
    expect(entry.addedBy).toEqual([
      { by: "package-list", entry: `automerge:${ID}` },
    ]);
    expect(entry.plugins[0].load).toBeUndefined();
    unregisterPlugins(url);
    packages.remove(key);
  });

  it("registerPlugins at a new url keeps the package-list adder", () => {
    const key = sourceOf(at(ID, v1))!;
    packages.add({
      key,
      version: "a1",
      importUrl: at(ID, v1),
      plugins: [{ type: "test:db-relisted", id: "a" }],
      addedBy: { by: "package-list", entry: `automerge:${ID}` },
    });

    registerPlugins([plugin("test:db-relisted", "a")], at(ID, v2));

    const entry = packages.get(key)!;
    expect(entry.importUrl).toBe(at(ID, v2));
    expect(entry.addedBy.map((a) => a.by)).toEqual(["package-list", "js"]);
    packages.remove(key);
  });

  it("registerPlugins twice from js at one url: the second wins", () => {
    const url = "https://example.test/twice.js";
    registerPlugins([plugin("test:db-twice", "first")], url);
    registerPlugins([plugin("test:db-twice", "second")], url);

    const entry = packages.get(sourceOf(url)!)!;
    expect(entry.plugins.map((p) => p.id)).toEqual(["second"]);
    expect(entry.addedBy).toHaveLength(1);
    expect(entry.addedBy[0]).toMatchObject({ by: "js", url });
    unregisterPlugins(url);
    packages.remove(sourceOf(url)!);
  });
});

describe("the registry over the package database", () => {
  it("register emits registered then changed before it returns", () => {
    const type = "test:view-register";
    const url = "https://example.test/view-register.js";
    const registry = getRegistry(type);
    const events: string[] = [];
    registry.on("registered", (p) => void events.push(`registered ${p.id}`));
    registry.on("changed", () => void events.push("changed"));

    registry.register(plugin(type, "a"), url);

    expect(events).toEqual(["registered a", "changed"]);
    packages.remove(sourceOf(url)!);
  });

  it("a package added to the database shows in getRegistry", () => {
    const type = "test:view-listed";
    const url = at(OTHER, v2);
    packages.add({
      key: sourceOf(url)!,
      version: "b2",
      importUrl: url,
      plugins: [{ type, id: "a", name: "a" }],
      addedBy: { by: "package-list", entry: `automerge:${OTHER}` },
    });

    expect(getRegistry(type).has("a")).toBe(true);
    expect(getRegistry(type).get("a")?.importUrl).toBe(url);
    packages.remove(sourceOf(url)!);
  });

  it("exposes database-backed plugins as loadable to legacy consumers", async () => {
    const type = "test:legacy-loadable";
    const url = `data:text/javascript,${encodeURIComponent(
      `export const plugins = ["a", "b"].map(id => ({ type: "${type}", id, load: async () => ({ value: 42 }) }))`
    )}`;
    const key = sourceOf(url)!;
    const registry = getRegistry(type);
    const registered: ReturnType<typeof registry.all> = [];
    const off = registry.on("registered", (view) => registered.push(view));
    try {
      packages.add({
        key,
        version: "1",
        importUrl: url,
        plugins: ["a", "b"].map((id) => ({ type, id, name: id })),
        addedBy: { by: "package-list", entry: url },
      });

      for (const view of [
        registered[0],
        registry.get("a"),
        registry.all()[0],
        registry.filter(() => true)[0],
      ]) {
        expect(isLoadablePlugin(view)).toBe(true);
      }
      expect((await registry.load("a"))?.module).toEqual({ value: 42 });
      expect(isLoadedPlugin(registry.get("a"))).toBe(true);

      const view = registry.get("b")!;
      if (!isLoadablePlugin(view) || !("load" in view)) {
        throw new Error("not loadable");
      }
      expect(await view.load()).toEqual({ value: 42 });
      expect(isLoadedPlugin(registry.get("b"))).toBe(true);
    } finally {
      off();
      packages.remove(key);
    }
  });

  it("remove takes one plugin out of a js package", () => {
    const type = "test:view-remove";
    const url = "https://example.test/view-remove.js";
    const registry = getRegistry(type);
    registerPlugins([plugin(type, "a"), plugin(type, "b")], url);
    const removed: string[] = [];
    registry.on("removed", (id) => void removed.push(id));

    expect(registry.remove("a")).toBe(true);

    expect(removed).toEqual(["a"]);
    expect(registry.has("a")).toBe(false);
    expect(registry.has("b")).toBe(true);
    expect(packages.get(sourceOf(url)!)!.plugins.map((p) => p.id)).toEqual([
      "b",
    ]);
    packages.remove(sourceOf(url)!);
  });
});

describe("the registry over a listed package", () => {
  const listed = (type: string, url: string, ids: string[]) =>
    packages.add({
      key: sourceOf(url)!,
      version: "c3",
      importUrl: url,
      plugins: ids.map((id) => ({ type, id, name: id })),
      addedBy: { by: "package-list", entry: `automerge:${ID}` },
    });

  it("registering newer heads updates the URL and discards stale package metadata", async () => {
    const type = "test:registered-new-heads";
    const oldUrl = at(ID, v1);
    const newUrl = at(ID, v2);
    const key = sourceOf(oldUrl)!;
    packages.remove(key);
    packages.add({
      key,
      version: "old-heads",
      importUrl: oldUrl,
      base: "https://example.test/old/",
      packageJson: { name: "old" },
      plugins: [
        { type, id: "a" },
        { type, id: "b" },
      ],
      addedBy: { by: "package-list", entry: `automerge:${ID}` },
    });
    const registry = getRegistry(type);
    const events: string[] = [];
    registry.on("registered", (view) => events.push(view.importUrl));
    try {
      registry.register(
        { ...plugin(type, "a"), importUrl: oldUrl, load: async () => "new" },
        newUrl
      );
      const entry = packages.get(key)!;
      expect(entry.importUrl).toBe(newUrl);
      expect(entry.version).toBe(newUrl);
      expect(entry.base).toBeUndefined();
      expect(entry.packageJson).toBeUndefined();
      expect(entry.addedBy.map((a) => a.by)).toEqual(["package-list", "js"]);
      expect(entry.plugins.map((p) => p.id)).toEqual(["b", "a"]);
      expect(entry.plugins.find((p) => p.id === "a")?.importUrl).toBe(newUrl);
      expect(events).toContain(newUrl);
      expect(registry.get("a")?.importUrl).toBe(newUrl);
      expect((await registry.load("a"))?.module).toBe("new");
    } finally {
      packages.remove(key);
    }
  });

  it("keeps the existing metadata when registering at the same URL", () => {
    const type = "test:registered-same-heads";
    const url = at(ID, v1);
    const key = sourceOf(url)!;
    packages.remove(key);
    const packageJson = { name: "same" };
    packages.add({
      key,
      version: "heads",
      importUrl: url,
      base: "https://example.test/same/",
      packageJson,
      plugins: [{ type, id: "a" }],
      addedBy: { by: "package-list", entry: key },
    });
    try {
      getRegistry(type).register(plugin(type, "a"), url);
      expect(packages.get(key)).toMatchObject({
        version: "heads",
        importUrl: url,
        base: "https://example.test/same/",
        packageJson,
      });
    } finally {
      packages.remove(key);
    }
  });

  it("register on a listed package keeps its other plugins and its package-list origin", () => {
    const type = "test:listed-register";
    const url = at(ID, v1);
    listed(type, url, ["a", "b"]);

    getRegistry(type).register(plugin(type, "extra"), url);

    const entry = packages.get(sourceOf(url)!)!;
    expect(entry.plugins.map((p) => p.id)).toEqual(["a", "b", "extra"]);
    expect(entry.addedBy.map((a) => a.by)).toEqual(["package-list", "js"]);
    expect(getRegistry(type).has("a")).toBe(true);
    packages.remove(sourceOf(url)!);
  });

  it("remove on a listed package keeps its package-list origin", () => {
    const type = "test:listed-remove";
    const url = at(ID, v1);
    listed(type, url, ["a", "b"]);

    expect(getRegistry(type).remove("a")).toBe(true);

    const entry = packages.get(sourceOf(url)!)!;
    expect(entry.plugins.map((p) => p.id)).toEqual(["b"]);
    expect(entry.addedBy).toEqual([
      { by: "package-list", entry: `automerge:${ID}` },
    ]);
    packages.remove(sourceOf(url)!);
  });

  it("an id another package still provides is registered again, not removed", () => {
    const type = "test:shadowed";
    const a = "https://example.test/shadow-a.js";
    const b = "https://example.test/shadow-b.js";
    const registry = getRegistry(type);
    registerPlugins([plugin(type, "shared")], a);
    registerPlugins([plugin(type, "shared"), plugin(type, "own")], b);
    const events: string[] = [];
    registry.on("registered", (p) => void events.push(`registered ${p.id} ${p.importUrl}`));
    registry.on("removed", (id) => void events.push(`removed ${id}`));

    registerPlugins([plugin(type, "own")], b);
    expect(events).toEqual([`registered own ${b}`, `registered shared ${a}`]);

    events.length = 0;
    registerPlugins([plugin(type, "shared")], b);
    events.length = 0;
    unregisterPlugins(b);
    expect(events).toEqual([`registered shared ${a}`]);
    unregisterPlugins(a);
  });

  it("a package-url copy of a listed id isn't registered over it", () => {
    const type = "test:preview";
    const listed = "https://example.test/listed.js";
    const preview = "https://example.test/preview.js";
    const registry = getRegistry(type);
    packages.add({
      key: sourceOf(listed)!,
      version: "1",
      importUrl: listed,
      plugins: [{ type, id: "shared" }],
      addedBy: { by: "package-list", entry: listed },
    });
    const events: string[] = [];
    registry.on("registered", (p) => void events.push(`registered ${p.id} ${p.importUrl}`));

    packages.add({
      key: sourceOf(preview)!,
      version: "1",
      importUrl: preview,
      plugins: [{ type, id: "shared" }],
      addedBy: { by: "package-url" },
    });
    expect(events).toEqual([]);
    expect(registry.get("shared")?.importUrl).toBe(listed);
    packages.remove(sourceOf(preview)!);
    packages.remove(sourceOf(listed)!);
  });
});

describe("PluginRegistry.loadWhenReady", () => {
  const description = (id: string, load: () => Promise<unknown>) =>
    ({ type: "test:when-ready", id, name: id, load }) as any;

  it("waits for a plugin that is not registered yet", async () => {
    const registry = new PluginRegistry<any>();
    const ready = registry.loadWhenReady("late");

    registry.register(
      description("late", async () => "impl"),
      "u"
    );

    expect((await ready).module).toBe("impl");
  });

  it("keeps trying when the plugin is re-registered while it loads", async () => {
    const registry = new PluginRegistry<any>();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    registry.register(
      description("swapped", async () => {
        await gate;
        return "v1";
      }),
      "u1"
    );

    const ready = registry.loadWhenReady("swapped");
    registry.register(
      description("swapped", async () => "v2"),
      "u2"
    );
    release();

    expect((await ready).module).toBe("v2");
  });

  it("waits for a registration when the plugin is removed while it loads", async () => {
    const registry = new PluginRegistry<any>();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    registry.register(
      description("gone", async () => {
        await gate;
        return "v1";
      }),
      "u1"
    );

    const ready = registry.loadWhenReady("gone");
    registry.remove("gone");
    release();
    await new Promise((resolve) => setTimeout(resolve, 10));
    registry.register(
      description("gone", async () => "v2"),
      "u2"
    );

    expect((await ready).module).toBe("v2");
  });
});
