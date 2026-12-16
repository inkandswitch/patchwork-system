import type { DocHandle, Repo } from "@automerge/automerge-repo/slim";
import {
  getType,
  packages,
  type HasPatchworkMetadata,
  type PatchworkHive,
  type PackageEntry,
  type PluginView,
} from "@inkandswitch/patchwork-filesystem";

export type ToolElement = HTMLElement & {
  repo: Repo;
  /** Keyhive, as it answers for this device, when the site has one. */
  hive?: PatchworkHive;
};

export type ToolRender<T = unknown> = (
  handle: DocHandle<T>,
  element: ToolElement
) => () => void;

/** A `patchwork:tool` in the package database, with the package it's from. */
export type ToolView = PluginView & {
  name: string;
  supportedDatatypes: "*" | string[];
  tags?: string[];
  unlisted?: boolean;
  forTitleBar?: boolean;
  module?: ToolRender;
};

const TOOL = "patchwork:tool";

/** The tool `id`, from the package added most recently that has one. */
export function tool(id: string): ToolView | undefined {
  return packages.plugin(TOOL, id) as ToolView | undefined;
}

/** Every tool in every package, oldest package first. */
export function tools(): ToolView[] {
  return packages.plugins(TOOL) as ToolView[];
}

/** The tools that open `type`, made for it or for anything. */
export function toolsForType(type: string): ToolView[] {
  type = type.toLowerCase();
  return tools().filter((tool) =>
    [tool.supportedDatatypes]
      .flat()
      .some(
        (id) =>
          typeof id === "string" && (id === "*" || id.toLowerCase() === type)
      )
  );
}

/**
 * The tool to open `doc` with when nothing asks for one: one made for its
 * type ahead of one for anything, then by id. Only from packages a package
 * list added, so some JS registering a tool doesn't take over a datatype.
 */
export function defaultTool(
  doc: HasPatchworkMetadata | undefined
): ToolView | undefined {
  // a sub-handle's path may not exist (yet): then there's no doc to open
  const type = getType(doc ?? {})?.toLowerCase();
  if (!type) return undefined;
  const score = (tool: ToolView) => {
    const supported = [tool.supportedDatatypes]
      .flat()
      .map((id) => (typeof id === "string" ? id.toLowerCase() : id));
    return (
      (supported.includes(type) ? 0 : 2) + (supported.includes("*") ? 1 : 0)
    );
  };
  return (
    toolsForType(type)
      .filter(
        (tool) =>
          !tool.unlisted &&
          tool.package.addedBy.some((added) => added.by === "package-list")
      )
      // newest first, so of two with one id the newer one wins
      .reverse()
      .sort((a, b) => score(a) - score(b) || a.id.localeCompare(b.id))[0]
  );
}

/**
 * Calls `cb` with each tool a package brings when it's added or replaced
 * (`registered`), with each tool once its code has loaded (`loaded`), and with
 * each tool a removed package took away (`removed`).
 */
export function onToolsChange(
  cb: (event: "registered" | "loaded" | "removed", view: ToolView) => void
): () => void {
  const each =
    (event: "registered" | "removed") => (entry: PackageEntry) => {
      for (const view of packages.pluginsOf(entry, TOOL)) {
        cb(event, view as ToolView);
      }
    };
  const offs = [
    packages.on("added", each("registered")),
    packages.on("replaced", each("registered")),
    packages.on("loaded", (view) => {
      if (view.type === TOOL) cb("loaded", view as ToolView);
    }),
    packages.on("removed", each("removed")),
  ];
  return () => offs.forEach((off) => off());
}
