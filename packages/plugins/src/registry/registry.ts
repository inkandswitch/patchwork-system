import EventEmitter from "eventemitter3";
import {
  packages,
  sourceOf,
  type LivePlugin,
  type PackageEntry,
  type PluginView,
} from "@inkandswitch/patchwork-filesystem";
import type {
  LoadedPlugin,
  PluginDescription,
  Plugin,
  PluginRegistryEvents,
  LoadablePlugin,
} from "./types";
import debug from "debug";
import type { DatatypeImplementation } from "../datatypes.js";

const log = debug("patchwork:plugins");

function isAsyncFunction(fn: unknown) {
  return (
    typeof fn == "function" &&
    Symbol.toStringTag in fn &&
    fn[Symbol.toStringTag] == "AsyncFunction"
  );
}

/**
 * The plugins of one type in the package database.
 *
 * @deprecated Use `packages` from `@inkandswitch/patchwork-filesystem`, or
 * the tools from `@inkandswitch/patchwork-elements` (`tool`, `tools`,
 * `toolsForType`, `defaultTool`, `onToolsChange`).
 */
export class PluginRegistry<D extends PluginDescription, I = any> {
  #events = new EventEmitter<PluginRegistryEvents<D, I>>();
  // A registry made without a type takes its first plugin's.
  #type: string | undefined;

  constructor(type?: string) {
    this.#type = type?.toLowerCase();
    packages.on("added", (entry) => this.#changed(entry));
    packages.on("replaced", (entry, previous) => this.#changed(entry, previous));
    packages.on("removed", (entry) => {
      const ids = this.#ids(entry);
      if (!ids.length) return;
      this.#dropped(ids);
      this.#events.emit("changed");
    });
    packages.on("loaded", (view) => {
      if (view.type !== this.#type) return;
      if (!this.#wins(view)) return;
      this.#events.emit("loaded", view as LoadedPlugin<D, I>);
      this.#events.emit("changed");
    });
  }

  #changed(entry: PackageEntry, previous?: PackageEntry) {
    const ids = this.#ids(entry);
    const dropped = previous
      ? this.#ids(previous).filter((id) => !ids.includes(id))
      : [];
    if (!ids.length && !dropped.length) return;
    for (const view of packages.plugins(this.#type!)) {
      if (view.package === entry && this.#wins(view)) {
        this.#events.emit("registered", this.#legacy(view));
      }
    }
    this.#dropped(dropped);
    this.#events.emit("changed");
  }

  // An id another package still provides is that package's now.
  #dropped(ids: string[]) {
    const views = this.#views();
    for (const id of ids) {
      const view = views.get(id);
      if (view) this.#events.emit("registered", this.#legacy(view));
      else this.#events.emit("removed", id);
    }
  }

  #ids(entry: PackageEntry): string[] {
    return entry.plugins
      .filter((plugin) => plugin.type === this.#type)
      .map((plugin) => plugin.id);
  }

  // One per id: the one the database's lookup gives.
  #views(): Map<string, PluginView> {
    const type = this.#type;
    if (type === undefined) return new Map();
    const ids = new Set(packages.plugins(type).map((view) => view.id));
    return new Map([...ids].map((id) => [id, packages.plugin(type, id)!]));
  }

  // A plugin another package's copy of its id shadows isn't this registry's.
  #wins(view: PluginView): boolean {
    return packages.plugin(this.#type!, view.id)?.package === view.package;
  }

  #legacy(view: PluginView): Plugin<D, I> {
    if (
      !("module" in view) &&
      typeof view.load !== "function" &&
      typeof view.import !== "string"
    ) {
      return {
        ...view,
        load: () => packages.load(view),
      } as unknown as Plugin<D, I>;
    }
    return view as unknown as Plugin<D, I>;
  }

  /**
   * Add or replace a plugin in the package `importUrl` is a version of,
   * keeping its other plugins and whoever added it.
   */
  register(plugin: LoadablePlugin<D, I>, importUrl: string) {
    const type = (this.#type ??= plugin.type.toLowerCase());
    const id = plugin.id.toLowerCase();
    const url = importUrl || plugin.importUrl || "";
    const key = sourceOf(url)!;
    const existing = this.#views().get(id);
    if (existing && sourceOf(existing.importUrl) !== key) {
      // The stack says who registered the newcomer: a package list, a
      // suggested import, or a tool importing a package itself.
      console.warn(
        `overriding "${plugin.id}" provided by "${existing.importUrl}" with new plugin provided by "${url}"`,
        new Error().stack
      );
    }
    const entry = packages.get(key);
    const others = (entry?.plugins ?? []).filter(
      (p) => !(p.type === type && p.id === id)
    );
    const sameVersion = entry?.importUrl === url;
    // The plugin is live, so this is never merged into the entry it replaces.
    packages.add({
      ...entry,
      key,
      version: sameVersion ? entry.version : url,
      importUrl: url,
      base: sameVersion ? entry.base : undefined,
      packageJson: sameVersion ? entry.packageJson : undefined,
      plugins: [
        ...others,
        { ...plugin, type, id, importUrl: url } as unknown as LivePlugin,
      ],
      addedBy: { by: "js", url, stack: new Error().stack ?? "" },
    });
  }

  get(id: string): Plugin<D, I> | undefined {
    const view = this.#views().get(id.toLowerCase());
    return view && this.#legacy(view);
  }

  all(): Plugin<D, I>[] {
    return [...this.#views().values()].map((view) => this.#legacy(view));
  }

  filter(filter: (plugin: Plugin<D, I>) => boolean): Plugin<D, I>[] {
    return this.all().filter(filter);
  }

  /**
   * Load a plugin by id, waiting for registration if the plugin has not been
   * registered yet. Useful when a consumer depends on a plugin that will be
   * registered by a later-loaded module bundle (e.g. the `account` datatype
   * which ships with the `patchwork-frame` bundle).
   */
  async loadWhenReady(id: string): Promise<LoadedPlugin<D, I>> {
    id = id.toLowerCase();
    for (;;) {
      const loaded = await this.load(id);
      if (loaded) return loaded;
      // `load` also gives up when the plugin was re-registered mid-load, and
      // that registration has already fired. The new one is loadable now.
      if (this.has(id)) continue;
      await this.#registered(id);
    }
  }

  /** Resolves on the next registration of `id`, and stops listening then. */
  #registered(id: string): Promise<void> {
    return new Promise((resolve) => {
      const off = this.on("registered", (plugin) => {
        if (plugin.id !== id) return;
        off();
        resolve();
      });
    });
  }

  async load(id: string): Promise<LoadedPlugin<D, I> | undefined> {
    id = id.toLowerCase();
    const view = this.#views().get(id);
    if (!view) {
      log(`Plugin not registered: ${id}`);
      return undefined;
    }
    if ("module" in view) return view as LoadedPlugin<D, I>;

    let module: unknown;
    try {
      module = await packages.load(view);
    } catch (error) {
      console.error(`Failed to load plugin implementation: ${id}`, error);
      throw error;
    }

    // If the plugin was removed or re-registered while loading, discard
    if (this.#views().get(id)?.package !== view.package) {
      log(`Plugin ${id} was replaced or removed during load, discarding`);
      return undefined;
    }

    // TODO: remove this
    if (view.type == "patchwork:datatype") {
      const impl = module as DatatypeImplementation | undefined;
      if (isAsyncFunction(impl?.getTitle)) {
        console.warn(
          view.id,
          view.importUrl,
          "getTitle should not be an async function"
        );
      }
      if (isAsyncFunction(impl?.setTitle)) {
        console.warn(
          view.id,
          view.importUrl,
          "setTitle should not be an async function"
        );
      }
    }

    return { ...view, module } as unknown as LoadedPlugin<D, I>;
  }

  async loadAll(plugins: Plugin<D, I>[]): Promise<LoadedPlugin<D, I>[]> {
    const loadPromises = plugins.map((plugin) => this.load(plugin.id));

    const results = await Promise.allSettled(loadPromises);
    return results.flatMap((result) =>
      result.status === "fulfilled" && result.value !== undefined
        ? [result.value]
        : []
    );
  }

  /**
   * Remove a plugin by ID: a new version of its package without it, or no
   * package if it was the only plugin. Emits "removed" and "changed" if the
   * plugin existed. Returns true if the plugin was found and removed, false
   * if it wasn't registered.
   */
  remove(id: string): boolean {
    id = id.toLowerCase();
    const entry = this.#views().get(id)?.package;
    if (!entry) return false;
    const plugins = entry.plugins.filter(
      (p) => !(p.type === this.#type && p.id === id)
    );
    if (!plugins.length) return packages.remove(entry.key);
    // A version of its own, so it isn't merged away, keeping who added it.
    packages.add({
      ...entry,
      version: `${entry.version}-${id}`,
      plugins,
      addedBy: entry.addedBy,
    });
    return true;
  }

  isLoading(id: string): boolean {
    const view = this.#views().get(id.toLowerCase());
    return view ? packages.isLoading(view) : false;
  }

  has(id: string): boolean {
    return this.#views().has(id.toLowerCase());
  }

  /** Subscribe to plugin events. Returns an unsubscribe function. */
  on(
    event: "registered",
    callback: (plugin: Plugin<D, I>) => void | Promise<void>
  ): () => void;
  on(
    event: "loaded",
    callback: (plugin: LoadedPlugin<D, I>) => void | Promise<void>
  ): () => void;
  on(
    event: "removed",
    callback: (id: string) => void | Promise<void>
  ): () => void;
  on(event: "changed", callback: () => void | Promise<void>): () => void;
  on(
    event: keyof PluginRegistryEvents<D, I>,
    callback: (...args: any[]) => void | Promise<void>
  ): () => void {
    if (!callback || typeof callback !== "function") {
      throw new Error(`Invalid callback provided for event: ${event}`);
    }
    this.#events.on(event, callback);
    return () => {
      this.#events.off(event, callback);
    };
  }
}
