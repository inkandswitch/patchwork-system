# @inkandswitch/patchwork-plugins

## 1.2.10

### Patch Changes

- 150e6bf: Expose database-backed plugins as loadable through the legacy registry so existing consumers can load their implementations.
- 150e6bf: Normalize plugin IDs to lowercase during discovery, registration, and saved-package hydration, and accept existing mixed-case IDs in lookups and tool selection.

  When a package has IDs that differ only by case within the same plugin type, the first is used and the others are ignored. Rename the conflicting IDs to keep them distinct.

- 150e6bf: Normalize plugin types to lowercase when packages are discovered, registered, or restored, and match entry-point plugins regardless of type casing.
- 150e6bf: `@inkandswitch/patchwork-filesystem` has a package database, `packages`. It is saved to IndexedDB by account, and only the packages a package list added are saved. `<patchwork-view>`, the router and the themes read from it.

  `packages.open(name)` loads the saved packages and saves changes from then on.

  `@inkandswitch/patchwork-filesystem` newly exports `importModule`, `pluginRecords`, `readPackageJson`, `importPackageWithJson`, and the `PackageJsonAt` and `ImportedPackage` types. `ImportedPackage.plugins` is optional. Account, `isKeyhiveDoc` and `createDocOfDatatype2` are exported from filesystem too.

  `ModuleWatcher` gains `database`, `forgetUnlisted()` and `recheck()`. Its `importAutomergePackage` is typed `ImportedPackage`.

  `@inkandswitch/patchwork-bootloader`'s `importAutomergePackageViaWorker` returns an `ImportedPackage`, with its `package`.

  `@inkandswitch/patchwork-elements` newly exports `tool`, `tools`, `toolsForType`, `defaultTool`, `onToolsChange`, `ToolElement`, `ToolRender`, `ToolView` and the themes.

  `ComponentDescription`, `LoadedComponent` and `Component` no longer extend `PluginDescription`. They have no `importUrl` or `icon`.

  `@inkandswitch/patchwork-plugins` is deprecated. It sits over the database, and now lives in `packages/plugins`. `registerPlugins` and `getRegistry` still work. It has a new peer dependency on `@inkandswitch/patchwork-elements`.

  `Patchwork.plugins` and the `PluginsApi` type are gone. Import `packages` from `@inkandswitch/patchwork-filesystem` instead, and the tools from `@inkandswitch/patchwork-elements`.

  `setup().create(type)` waits for the datatype while packages load. Once they have loaded and the datatype hasn't arrived, it rejects with `no datatype "<type>"`. Before, it threw at once.

  A listed module url with no `package.json` isn't supported. It is warned about and skipped.

  Patchwork boots from the packages saved on the last visit. If no frame tool is known yet, it waits for the current visit's tools before opening the router.

- 150e6bf: Update the package URL and version when a plugin is re-registered from newer heads, preserving its origins without retaining metadata from the old version.

## 1.2.9

### Patch Changes

- b1aceaf: A plugin in a `package.json` manifest no longer needs an `export`. One without it is listed as before, and its `load()` now does nothing instead of throwing, so a plugin that is all description, like a theme whose `style` is the whole of it, needs no module. A plugin's `export` is resolved through the package's `exports` when the manifest is read, using the same resolver and conditions `load()` imports with, so string `exports`, condition objects and subpath patterns all work. If it matches nothing, `pluginsFromManifest` throws, naming the plugin and the export.

  A theme's relative `style` is resolved against the package that registered it, whether that's a folder doc or an http package root, so a manifest can say `"style": "./theme.css"`. `@inkandswitch/patchwork-plugins` exports `themeStylesheetUrl(theme)`, which takes a theme id or a `ThemeDescription` and returns its stylesheet as an absolute URL. It returns `undefined` for a theme that isn't registered or has no `style`.

## 1.2.8

### Patch Changes

- cfa22a0: Theming is part of the host now, not something a package has to provide. `setup()` loads the stylesheet of every registered `patchwork:theme` plugin. It sets the active theme as the `theme` attribute on `<html>` and keeps it in step with the computer's light and dark mode. It also answers `patchwork:current-theme` with the active theme id, so isolated views can follow it.

  The active theme is the account's choice for the current mode: the `light` and `dark` of the doc at `accountDoc.toolStorage["theme-preferences"]`. Without one, it's the site's default from `<html data-theme-light="…" data-theme-dark="…">`, and failing that `lychee` or `gloom`. The host reads that doc and never writes or creates it. The tools that let you pick a theme still write `light` and `dark` into it, as before.

  `@inkandswitch/patchwork-plugins` exports:

  - `ThemeDescription` and `Theme`, the `patchwork:theme` plugin type, now in `RegistryTypeMap`
  - `getActiveTheme()` and `onActiveThemeChange(listener)`, for the active theme and each mode's theme
  - `themeDefaults()`, `currentThemeMode()` and `resolveTheme(preferences, mode, defaults)`, for how the choice is made
  - `followCurrentTheme(element)`, for a view that can't see the host's `<html>`: it applies the theme from `patchwork:current-theme`
  - `startThemes()`, `followThemePreferences(repo, account)`, `loadThemeStylesheets()` and `serveCurrentTheme(root)`, which `setup()` calls
  - `CURRENT_THEME_SELECTOR` and `THEME_PREFERENCES_TOOL_ID`

  `AccountDoc` gains `toolStorage?: Record<string, AutomergeUrl>`. `@inkandswitch/patchwork-plugins` now depends on `@inkandswitch/patchwork-providers`.

## 1.2.7

### Patch Changes

- 8ee14a5: `loadWhenReady` no longer hangs. When the plugin was re-registered while it loaded (a package reload), `load` gave up on the old description and `loadWhenReady` waited for a registration that had already happened; a registration landing during its first load was missed the same way. It now loads again while the id is registered, and waits only when it isn't.
- 9f5930b: Removing a package from settings now removes its tools and datatypes. They were registered under the heads-pinned url they were loaded from and unregistered by the bare settings entry, so nothing matched until a reload. `unregisterPlugins` now removes everything from the same package at any heads, and `registerPlugins` first removes whatever an earlier version of the same package registered that the new one no longer provides (a renamed or dropped id); ids the new version still provides are replaced in place, so a mounted view reloads once.

  `ModuleWatcher`'s `onUnload` is now called with `(moduleKey, importUrl)`: the settings entry, and the url the module was last loaded from. A package published as a branches doc loads from its default branch, a different document, so unregister by `importUrl`. When the default branch moves to another document, the old branch's plugins are unloaded before the new ones register.

  A package whose first lookup failed (the service worker or automerge worker still booting) is now looked up again on the import retry schedule; it used to stay unloaded until the package changed twice. And a module listed as a service-worker url for a file inside a package (`…/automerge%3A<id>/path/entry.js`) now reloads that same file at the new heads; since September 2025 a reload had imported the package's root entry point instead.

## 1.2.6

### Patch Changes

- 32ed577: `@automerge/automerge-repo-keyhive` is loaded only where keyhive is in use: `createRepo` and the automerge protocol handler worker `import()` it inside their keyhive branch, and `patchwork-elements` and `patchwork-plugins` no longer import it at runtime. Its entry module carries the keyhive wasm as a 3 MB base64 string, so the static imports put a 3.1 MB chunk in every tab's modulepreload list and in the worker whether or not the site enabled keyhive, at 7 to 10 MB of memory per tab, and 8 MB in the protocol-handler worker. The chunk is still emitted under `/packages/` and listed in the import map for tool code. Type imports are unchanged.

  `isKeyhiveDoc` in `patchwork-plugins`, and the keyhive access gates in `patchwork-elements`, decide from the document id's bytes: an id shorter than 32 bytes, or one whose bytes 16 through 31 are all zero, is a legacy document. They used to construct a keyhive `DocumentId` and take a throw as legacy, but that constructor is an ed25519 point decode and accepts about half of legacy padded ids, so about half of legacy documents went through `bestAccessForDoc`. This is the check behind ARK's `isUnprotectedDoc`, which it recommends over the deprecated `docIdFromAutomergeUrl`.

  When keyhive access to a document changes, `patchwork-elements` looks up the document's handle by its automerge document id before retrying. It used the keyhive `DocumentId` string, which is hex and never matched a handle, so an unavailable handle was never dropped before the retry.

  The vite plugin gives the worker chunks an empty module-preload dependency list. Vite wraps a dynamic import in a preload helper that touches `document` when it has dependencies to preload, and a worker has no `document`.

- 1d22480: Every tab and worker now runs one automerge wasm instance, streamed from `/automerge.wasm`.

  The bare `@automerge/automerge`, `@automerge/automerge-repo`, `@automerge/automerge-subduction` and `@keyhive/keyhive` specifiers resolve to their `/slim` builds everywhere: in the vite plugin's bundle, in the importmap a tool sees at runtime, and in the dev server's worker bundles. The fullfat entries embed and instantiate their own copy of the wasm on import, so a single value import of the bare name (there were four in our own packages) used to cost each tab a second automerge instance and a second, byte-identical `automerge.wasm` download. The `/packages/@automerge/automerge.js` chunk is no longer emitted; the bare name points at `/packages/@automerge/automerge/slim.js`.

  `initWasm` in the host and the protocol-handler worker hand the wasm-bindgen init a `Request` instead of buffering the bytes first, so both automerge and subduction go through `WebAssembly.instantiateStreaming`: no 5 MB transient copy, and the compiled module is eligible for Chrome's code cache.

  `@inkandswitch/patchwork-bootloader/externals` and `/externals-list` export the alias table as `slim`.

  `pnpm lint` (scripts/lint-slim-imports.mts, run in CI) fails on any import of a bare name in the table, type-only ones included, so the fullfat entries stay out of every bundle.

## 1.2.5

### Patch Changes

- 26d50c0: Only call `addSyncServerRelayToDoc` for documents whose URL is a keyhive document id. Legacy padded-zero documents are skipped instead of throwing when created with a hive present.

  Adds `isKeyhiveDoc(url)`, exported from the package root.

## 1.2.4

### Patch Changes

- 47bc4cf: `@automerge/automerge` goes to `3.4.1`, and `@automerge/automerge-repo-network-broadcastchannel` joins the automerge-repo family at `2.6.0-subduction.48`.

## 1.2.3

### Patch Changes

- ebca53b: Move the automerge-repo subduction fork to 2.6.0-subduction.48, `@automerge/automerge-repo-keyhive` to 0.5.0-alpha.7, and `@keyhive/keyhive` to 0.1.0-alpha.8. These three are bumped together because the keyhive package pins its automerge-repo version exactly.

  keyhive 0.5 renames the two hive flavours. The network-adapter hive is now `LegacyAutomergeRepoKeyhive`, built by `initializeLegacyAutomergeRepoKeyhive`; the subduction hive keeps the name `AutomergeRepoKeyhive` and is built by `initializeAutomergeRepoKeyhive`. Both extend `AutomergeRepoKeyhiveBase`, which is what Patchwork's `hive` fields are typed as, so a tool that only reads membership works against either.

  `createKeyhiveNetworkAdapter` takes an options object instead of positional arguments, and `onlyShareWithHardcodedServerPeerId` is now `onlyShareWithSyncServer`.

## 1.2.2

### Patch Changes

- 3e67841: Omit `suggestedImportUrl` and `frozenImportUrl` from a new doc's `@patchwork` metadata when there is no value for them, instead of writing `undefined`.
- 3e67841: Split the datatype's import URL when creating a doc: `@patchwork.suggestedImportUrl` now holds the URL with the heads stripped, and `@patchwork.frozenImportUrl` holds the full URL including heads. `getFrozenImportUrl` reads the latter. URLs without heads are unchanged and set no `frozenImportUrl`.

## 1.2.1

### Patch Changes

- a96f250: Store the datatype's import URL without heads in `@patchwork.suggestedImportUrl`, and record the heads separately in `@patchwork.suggestedImportUrlHeads`. A doc created from a package pinned to specific heads now suggests the package itself, with the pin kept alongside it.

## 1.2.0

### Minor Changes

- 776b9bb: Boot no longer waits on datatypes it doesn't own. `resolveAccountHandle` writes
  the account doc directly instead of blocking on `loadWhenReady("account")`, and
  `createDefaultAccount` builds the root folder, module-settings and anonymous
  contact subdocs itself rather than waiting for the `folder`,
  `patchwork:module-settings` and `contact` datatypes. A package bundle that never
  registers those no longer hangs setup until its timeout.

  `AccountDoc.frameToolId` is now optional. `createDefaultAccount` still writes
  `"threepane"`, and the router falls back to the first registered `frame-tool`
  when an account has none.

## 1.1.0

### Minor Changes

- 9e6e0e0: Add a `createAccount` setup option, create required account subdocuments before exposing a fresh account, and stop exposing the account handle as `window.accountDocHandle`.

## 1.0.3

### Patch Changes

- f00dcb8: Add `repository` metadata pointing at inkandswitch/patchwork-system, so npm links each package to its source directory and can attest provenance when published from CI.
- Updated dependencies [f00dcb8]
  - @inkandswitch/patchwork-filesystem@0.2.5

## 1.0.2

### Patch Changes

- 5f70c14: Add `repository` metadata pointing at inkandswitch/patchwork-next, so npm links each package to its source directory and can attest provenance when published from CI.
- Updated dependencies [5f70c14]
  - @inkandswitch/patchwork-filesystem@0.2.4

## 1.0.1

### Patch Changes

- bd9cd3d: Reliability and boot-speed fixes:

  - The service worker no longer blocks responses on cache writes (they move to
    `waitUntil`), page caching writes its three entries in parallel, non-GET
    requests bypass the worker entirely, cache-write failures (e.g. quota) are
    always logged, the cache is capped at 2000 entries with oldest-first
    trimming, and boot requests persistent storage so cache growth can't trip
    origin-wide eviction of user data.
  - `automerge.wasm` is fetched under one URL from both the tab and the
    automerge worker (the `?main`/`?worker` tracing query strings defeated the
    HTTP cache, the SW cache, and the sites' preload — the ~3MB body downloaded
    twice).
  - Tabs now recover when the automerge SharedWorker dies or its connection is
    stranded. Previously death was only logged and tabs silently stopped syncing
    until reload. Silence alone never tears anything down (a slow-booting or
    busy worker delivers everything queued once it catches up): a silent port
    first starts a non-destructive probe — a second connection to the same
    instance — and only when the probe gets a `hello` while the original port
    stays silent (proving a live instance with a stranded port) is the worker
    handle recreated, with sync-state subscriptions replayed and every
    subscriber's repo re-wired onto a fresh port. This rescues boots whose
    initial SharedWorker port comes up deaf (~6s), including in hidden
    background tabs; a port `close` event still recovers immediately.
  - The worker no longer rescans every doc handle on every
    `subduction-remote-heads` event (quadratic during sync bursts); it tracks
    just the reported doc.
  - `ModuleWatcher` announces are generation-tracked, so a stale retry of an
    older module version can no longer land after a newer version and roll the
    registry back.
  - `resolveAccountHandle` never overwrites a valid stored account pointer when
    `repo.find` fails: it retries briefly and then throws, instead of silently
    creating a fresh account and orphaning the user's workspace.
  - `OverlayRepo` no longer memoizes rejected resolutions: a `find` that failed
    because the doc (or its keyhive access) hadn't synced yet used to pin every
    later `find` of that url to the same cached rejection, so the views' "retry
    once access syncs" recovery could never reach the base repo. Rejections now
    evict and the next `find` re-resolves. `findWithProgress().subscribe` also
    no longer leaks its inner subscription (or fires the callback) when
    unsubscribed before the resolution settles.

- Updated dependencies [bd9cd3d]
  - @inkandswitch/patchwork-filesystem@0.2.1

## 1.0.0

### Minor Changes

- 82bee46: A doc's `suggestedImportUrl` may now be an `automerge:` folder-doc URL as well
  as an `http(s):` module bundle. When a view finds no built-in tool for a doc, it
  loads the suggested module either way. Adds `importPackage` (which dispatches on
  the URL scheme) and `isImportableSuggestedUrl` to `patchwork-filesystem`, and
  `getSuggestedImportUrl` now honors automerge URLs.

  The package-importing helpers are renamed from `module` to `package`, since they
  resolve a `package.json` entry point: `importModuleFromFolderDocUrl` →
  `importPackageFromFolderDocUrl`, `importModuleFromHttpUrl` →
  `importPackageFromHttpUrl`, and the `ModuleWatcher` `importAutomergeModule` hook
  (with bootloader's `importAutomergeModuleViaWorker`) → `importAutomergePackage`.

### Patch Changes

- Updated dependencies [82bee46]
  - @inkandswitch/patchwork-filesystem@0.2.0

## 0.0.11

### Patch Changes

- 0101e42: sync versions
- Updated dependencies [0101e42]
  - @inkandswitch/patchwork-filesystem@0.0.8

## 0.0.8

### Patch Changes

- e6afa48: Add `@inkandswitch/patchwork-bootloader/site` entry point exporting
  `bootPatchworkSite(config)`, a full browser-app boot sequence that constructs
  the Repo, wires the service-worker port, loads plugins via the ModuleWatcher,
  resolves the user's account, and installs URL-hash routing + dev globals. This
  lets per-site `main.ts` collapse to a ~10-line config object and keeps two
  sibling sites from drifting apart.

  Also removes the unused `@inkandswitch/patchwork-bootloader` devDependency from
  `@inkandswitch/patchwork-plugins`, which eliminated a cyclic workspace edge.

- a847c4f: release
- Updated dependencies [a847c4f]
  - @inkandswitch/patchwork-filesystem@0.0.6

## 0.0.5

### Patch Changes

- 435e9fe: add doc datatype to setTitle signature

## 0.0.4

### Patch Changes

- fd3dcdb: Make the Tool type generic

  so that the DocHandle has a natural type of the T of Tool<T>

## 0.0.3

### Patch Changes

- Updated dependencies [e3f41ee]
  - @inkandswitch/patchwork-filesystem@0.0.3

## 0.0.2

### Patch Changes

- 1d6e833: rename DataType to Datatype everywhere to be consistent with the id string and the crdt paper
- 1d6e833: warn when plugins are exporting legacy shapes
- 1d6e833: Make the ts interface for the plugins array have the simple names Tool and Datatype

## 0.0.1

### Patch Changes

- 33681ef: initial release

  making the packages available for the first time on npm

- Updated dependencies [33681ef]
  - @inkandswitch/patchwork-filesystem@0.0.1
