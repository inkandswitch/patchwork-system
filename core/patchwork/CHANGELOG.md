# @inkandswitch/patchwork

## 0.12.0

### Minor Changes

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

### Patch Changes

- 150e6bf: `patchwork:open-document` can name the package to take its tool from. `OpenDocumentEventDetail` has a `packageUrl`, `openDocument()` takes it as a third argument, and `patchwork.open()` takes it as `package`. When several packages bring one tool id, this is how something asks for a particular package's copy. A frame passes it on to `<patchwork-view package-url>`. The router keeps it in the hash as `package=`, so a link opens the same copy.
- 150e6bf: Prune packages from previous visits after the site package lists load, even when the account has no package list.
- Updated dependencies [150e6bf]
- Updated dependencies [150e6bf]
- Updated dependencies [150e6bf]
- Updated dependencies [150e6bf]
- Updated dependencies [150e6bf]
- Updated dependencies [150e6bf]
- Updated dependencies [045febb]
- Updated dependencies [556caa2]
- Updated dependencies [1c006df]
- Updated dependencies [5554678]
  - @inkandswitch/patchwork-filesystem@0.2.24
  - @inkandswitch/patchwork-elements@6.3.0
  - @inkandswitch/patchwork-bootloader@0.9.11

## 0.11.2

### Patch Changes

- 331c4a7: The boot status box in the corner stays up after the first view mounts, while the rest of the packages are still loading, and says how many are in and which loaded last. It goes once every listed package has loaded, or 30s after the view mounted if one never does. Since boot started opening the first view before every package was in, the box went away while packages were still loading behind it. Once the view is up the box no longer counts towards being stuck, and drops its reload button.
- abf884f: Move the `@chee/automerge-repo` packages (repo, the broadcastchannel/messagechannel/websocket network adapters, indexeddb/nodefs storage, react-hooks and vanillajs) from `2.6.0-rabbit.1` to `2.6.0-rabbit.2`, which can load v3-shaped document urls. The `@automerge/automerge` (3.5.0) and `@automerge/automerge-subduction` (0.21.0) pins stay the same.
- 331c4a7: Once every package has loaded, the site's and the account's, boot finds the account's root folder and every folder under it in the background, so the sidebar has them to hand. It follows only links whose type is `folder`, never the files in them, a level at a time, skipping a folder it can't find. No package waits on the folders, and nothing in boot waits on them either.

  `BootProgress` gets `folders: { found, done }`, so a site drawing its own boot screen can say how many folders have been found so far. The built-in boot status box shows "Your folders: N loaded so far" while it's still up and they haven't all been found.

- 593c807: When the root view has no tool for its doc (an account whose frame tool isn't in any loaded package, say), boot shows its "no tool for this" card as soon as every package, the site's and the account's, has loaded or given up. Before, the card stayed hidden until the 12-second reveal timeout, and the corner box went on to say boot was stuck after 30 seconds, offering a reload that couldn't help.
- Updated dependencies [abf884f]
- Updated dependencies [1a806dd]
- Updated dependencies [6aa3aaf]
- Updated dependencies [8d00c62]
- Updated dependencies [30b6eb2]
  - @inkandswitch/patchwork-bootloader@0.9.10
  - @inkandswitch/patchwork-elements@6.2.4

## 0.11.1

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

- Updated dependencies [fef3890]
- Updated dependencies [cfa22a0]
  - @inkandswitch/patchwork-filesystem@0.2.21
  - @inkandswitch/patchwork-bootloader@0.9.9
  - @inkandswitch/patchwork-plugins@1.2.8

## 0.11.0

### Minor Changes

- 40f3819: The fallback theme lives here now. `@inkandswitch/patchwork/global.css` imports `theme.css` (also exported as `@inkandswitch/patchwork/theme.css`): every `--studio-*`, `--editor-*`, `--text-editor-*` and `--syntax-*` token, following the computer's light or dark mode, in `@layer patchwork` so any theme's `[theme="…"]` rules win over it. The generated `index.html` links `global.css` as a blocking stylesheet, so the tokens are there from the first frame, and the page no longer flashes white in dark mode between a theme setting the `theme` attribute and its stylesheet arriving. The `html:not([theme])` black backdrop in `global.css` is gone, since the theme's own background now covers it. It came from the theming package in pkg-base, which no longer ships it.

## 0.10.4

### Patch Changes

- 3b28106: The vite patches plugin no longer fails the build when it meets an `@automerge/automerge-repo` version it has no patch for. It patches the ARK 0.6 stack's exactly pinned copy and leaves every other copy alone, so a site that installs `@automerge/automerge-repo-keyhive@0.8`, which depends on its own `@automerge/automerge-repo@2.6.0-subduction.49`, builds without a local patch to the plugin.

## 0.10.3

### Patch Changes

- 3600173: The boot status box says "Finding account" during the identity stage, instead of "Opening your identity".
- 523fe25: The generated `index.html` declares `<meta name="color-scheme" content="light dark">`, so the browser's own canvas is dark in dark mode from the first frame. This covers the gap the dark loading backdrop leaves: once a theme sets the `theme` attribute on `<html>`, the backdrop rule stops matching, but the theme's stylesheet may not have loaded yet.
- 3600173: The loading pulse no longer flashes white in dark mode. Under `prefers-color-scheme: dark` the page is black until a theme sets the `theme` attribute on `<html>`, so the pulse's low-opacity frames no longer let the browser's white canvas through. The rule ships in `@inkandswitch/patchwork/global.css`, which the generated `index.html` links in `<head>`, so it holds from the first frame; the loading screen's own styles carry it too, for hosts that write their own HTML.
- Updated dependencies [e472651]
- Updated dependencies [0f3687e]
- Updated dependencies [afd6c93]
  - @inkandswitch/patchwork-bootloader@0.9.8
  - @inkandswitch/patchwork-filesystem@0.2.20

## 0.10.2

### Patch Changes

- 2710d80: `createRepo` formats the tab's subduction verifying key as hex by hand, not with `Uint8Array.prototype.toHex`. `toHex` arrived in Safari 18.2, so on Safari 18.1 and the iOS versions that ship with it, Patchwork failed to boot at that log line.
- Updated dependencies [b5e066f]
- Updated dependencies [e3be145]
  - @inkandswitch/patchwork-elements@6.2.3

## 0.10.1

### Patch Changes

- 5a3e423: The boot status box in the corner stays up after the first view mounts, while the rest of the packages are still loading, and says how many are in and which loaded last. It goes once every listed package has loaded, or 30s after the view mounted if one never does. Since boot started opening the first view before every package was in, the box went away while packages were still loading behind it. Once the view is up the box no longer counts towards being stuck, and drops its reload button.

## 0.10.0

### Minor Changes

- c39ed0e: Boot says what it's doing. A site that doesn't pass `onProgress` gets a small box in the corner, shown once boot has taken a second, naming the step boot is on, how many packages have loaded, and what the public reader is doing; it goes away when the root view mounts (or, with `routing: false`, when `setup()` resolves). A site that passes `onProgress` draws its own and gets no box.

  `timeout` no longer rejects `setup()`. A boot that passes it, counted from `setup()`, is reported as stuck instead — `BootProgress.stuck` is `true`, and the box says it's still not ready, under the step boot is on, with a reload button — and it carries on. If it gets there after all, the box goes away and `onProgress` hears `stuck: false`, rather than the site's error screen sitting over a working app. `setup()` still rejects for a boot that actually fails.

### Patch Changes

- a7bf755: Boot loads first the packages for what's about to be on screen. Each visit stores in localStorage (`patchwork:load-order:<accountKey>`) which tools and components every settings entry provided, and which ones the mounted `<patchwork-view>`s showed, by depth from the outermost. The next boot loads the packages behind the hash's `frame` and `tool` first, then the root view's, then the views inside it, and so on, one batch at a time, then everything else. It starts loading each of those tools as soon as it registers, and opens the root view once they've all registered, without waiting for the rest of the site's packages. If a package fails, comes back without a tool it was expected to provide, or a batch takes more than 3s, everything still held back loads at once, and the root view waits for all of the site's packages as before. With nothing stored, or a hash naming a tool no package provided last time, boot works as it did.

  `ModuleWatcher` gets `prioritize(batches)`, with the new `LoadBatch` and `PluginRef` types. Call it straight after constructing the watcher. While a plan is running, `addUrl` waits only for the constructor's sources to be read, not for their packages to load, since the plan may want the new source's packages first.

  The tab's title now names a document whose datatype registers after the document opened. Before, it stayed on the site's name.

- 9f5930b: Removing a package from settings now removes its tools and datatypes. They were registered under the heads-pinned url they were loaded from and unregistered by the bare settings entry, so nothing matched until a reload. `unregisterPlugins` now removes everything from the same package at any heads, and `registerPlugins` first removes whatever an earlier version of the same package registered that the new one no longer provides (a renamed or dropped id); ids the new version still provides are replaced in place, so a mounted view reloads once.

  `ModuleWatcher`'s `onUnload` is now called with `(moduleKey, importUrl)`: the settings entry, and the url the module was last loaded from. A package published as a branches doc loads from its default branch, a different document, so unregister by `importUrl`. When the default branch moves to another document, the old branch's plugins are unloaded before the new ones register.

  A package whose first lookup failed (the service worker or automerge worker still booting) is now looked up again on the import retry schedule; it used to stay unloaded until the package changed twice. And a module listed as a service-worker url for a file inside a package (`…/automerge%3A<id>/path/entry.js`) now reloads that same file at the new heads; since September 2025 a reload had imported the package's root entry point instead.

- f0851d4: The tab's title now follows the open document: it updates when the document is renamed, a slow lookup for a document you've already left can no longer overwrite the title of the one you're on, and the previous document's title isn't kept while the next one loads. Going Back to a hash with no document puts the site's title back, and going Back past a `frame=` link puts the home frame back. Older link shapes (`#automerge:<id>` and big-patchwork `<slug>--<id>`) are rewritten in place, so Back steps over them instead of landing on a link that rewrites itself forward again.
- Updated dependencies [a7bf755]
- Updated dependencies [c96c4f1]
- Updated dependencies [8ee14a5]
- Updated dependencies [9cf7799]
- Updated dependencies [e7de26b]
- Updated dependencies [d61277c]
- Updated dependencies [9f5930b]
- Updated dependencies [66b30ec]
- Updated dependencies [a2a7862]
- Updated dependencies [a8c7202]
- Updated dependencies [3f93b87]
- Updated dependencies [594d83b]
  - @inkandswitch/patchwork-filesystem@0.2.19
  - @inkandswitch/patchwork-bootloader@0.9.7
  - @inkandswitch/patchwork-plugins@1.2.7
  - @inkandswitch/patchwork-providers@0.5.5
  - @inkandswitch/patchwork-elements@6.2.1

## 0.9.7

### Patch Changes

- 65f27be: A doc made public ("anyone with the link") opens for someone it isn't shared with. On ARK 0.8 a public doc is granted to patchwork's public reader, not to whoever opens it, and their own keyhive never hears of it (the server only sends an identity the ops that concern it), so patchwork-view's access gate held it back and the pane stayed blank. The gate now asks the public reader, whose fetcher is one of every public doc's members, whether it can read the doc, and checks again each time the reader has read more of keyhive, so a doc made public after it was opened opens too. `setPublicAccess` and `publicAccessChanged` in patchwork-elements (and `hasActiveAccess`, the gate's own check, for anything that wants to say why a view is empty), and `publicReaderCanRead` in the bootloader, are how setup wires that up.
- Updated dependencies [65f27be]
  - @inkandswitch/patchwork-elements@6.2.0
  - @inkandswitch/patchwork-bootloader@0.9.6

## 0.9.6

### Patch Changes

- 07556dc: `setup()` takes an `onProgress` callback for a loading screen. It's told the boot stage (`workers`, `identity`, `package-list`, `packages`, `opening`), how far the public reader has got (whether this is a first visit, which has every keyhive event on the server to catch up on, and how many it has relayed), and how many of the listed packages have loaded. The bootloader exports `onPublicReaderStatus` for the reader's part on its own, and a `ModuleWatcher` reports the modules on its settings lists to `onModules`.
- 0553e44: The public reader's status, and so `setup()`'s `onProgress`, now says what the reader is doing on the way to a first-visit catch-up, which takes 10–20s and used to report nothing until it was over. `phase` is `waiting` until the first keyhive event arrives from the sync server, `fetching` while the fetcher takes them in (`received` counts them, reported every 250ms even while the fetcher's ingest holds the worker), `reading` while the reader ingests the batch, and `ready` once everything received has been read. `relayed` is as before. `BootProgress.publicReader` is now the bootloader's `PublicReaderStatus`.
- 321de7d: The public reader now runs in its own SharedWorker (`/public-reader-worker.js`), one per origin, instead of on each tab's main thread and again in the automerge worker. Catching up on the server's keyhive took two 5–9s blocks of wasm on the page, long enough that the service worker stopped asking the tab for its own `automerge:` requests and handed them to the automerge worker, which then had to catch up all over again; boot regularly ran past setup's 30s deadline. Tabs now connect their Repo to the reader with `connectPublicReader`, and pass the automerge worker a port to it.

  The reader's keyhive state is kept in IndexedDB (`<prefix>-public-reader-<ark>-<pair>`), so only the first visit replays it: a return visit boots in about a second.

- Updated dependencies [07556dc]
- Updated dependencies [d018e31]
- Updated dependencies [0553e44]
- Updated dependencies [321de7d]
- Updated dependencies [bbd12d2]
- Updated dependencies [a50027d]
- Updated dependencies [f564435]
- Updated dependencies [0e9f082]
  - @inkandswitch/patchwork-bootloader@0.9.5
  - @inkandswitch/patchwork-filesystem@0.2.18
  - @inkandswitch/patchwork-elements@6.1.0
  - @inkandswitch/patchwork-providers@0.5.4

## 0.9.5

### Patch Changes

- 817aba8: `setup()` takes an `onProgress` callback for a loading screen. It's told the boot stage (`workers`, `identity`, `package-list`, `packages`, `opening`), how far the public reader has got (whether this is a first visit, which has every keyhive event on the server to catch up on, and how many it has relayed), and how many of the listed packages have loaded. The bootloader exports `onPublicReaderStatus` for the reader's part on its own, and a `ModuleWatcher` reports the modules on its settings lists to `onModules`.
- 677a68c: The public reader now runs in its own SharedWorker (`/public-reader-worker.js`), one per origin, instead of on each tab's main thread and again in the automerge worker. Catching up on the server's keyhive took two 5–9s blocks of wasm on the page, long enough that the service worker stopped asking the tab for its own `automerge:` requests and handed them to the automerge worker, which then had to catch up all over again; boot regularly ran past setup's 30s deadline. Tabs now connect their Repo to the reader with `connectPublicReader`, and pass the automerge worker a port to it.

  The reader's keyhive state is kept in IndexedDB (`<prefix>-public-reader-<ark>-<pair>`), so only the first visit replays it: a return visit boots in about a second.

- Updated dependencies [817aba8]
- Updated dependencies [d7b2a03]
- Updated dependencies [677a68c]
- Updated dependencies [63dc3e8]
  - @inkandswitch/patchwork-bootloader@0.9.4
  - @inkandswitch/patchwork-filesystem@0.2.17

## 0.9.4

### Patch Changes

- 266434d: Dynamic imports in chunks the automerge worker shares with the page no longer throw "document is not defined". Vite's preload helper adds `<link>` tags to preload an import's dependencies, and the worker has no `document`, so the resolver's Repo failed to start on keyhive builds and package files served through it (such as `automerge:` system packages) didn't load. The helper now skips that preloading where there's no `document`.

## 0.9.3

### Patch Changes

- cd1ae46: A keyhive build on ARK 0.8 now reads documents made public to Patchwork, such as pushwork repos made with `--public-access read`. Keyhive 0.6 has no public user, so a repo is made public by granting read to Patchwork's public reader and relay to its public fetcher, two principals whose secrets ship with Patchwork. The tab's Repo and the automerge worker's Repo each get a second Repo as a peer. That Repo connects to the sync server as the fetcher, hands the keyhive events it syncs to a keyhive opened as the reader, and decrypts with it. The user's Repo offers it only docs the user's own keyhive doesn't know, so the user's documents never reach it, and it never writes. The new `@inkandswitch/patchwork-bootloader/public-pair` export has `attachPublicReader` and `PATCHWORK_PUBLIC_PAIR`.
- Updated dependencies [cd1ae46]
  - @inkandswitch/patchwork-bootloader@0.9.3

## 0.9.2

### Patch Changes

- 155a541: `@inkandswitch/patchwork` installs again. 0.9.1 depended on `@inkandswitch/patchwork-ark-0.6`, which was never published. The previous keyhive stack that package held is now in patchwork's own dependencies, as npm aliases under `@ark-0.6/` (`"@ark-0.6/automerge-repo": "npm:@automerge/automerge-repo@2.6.0-subduction.48"`, and so on), so it sits next to the current versions and nothing extra is published. `keyhive: { ark: "0.6" }` works as before.

  On `"0.6"`, the vite plugin now also points `@automerge/automerge` at patchwork's own copy. automerge-repo 2.6.0-subduction.48 pins automerge 3.3.2, and outside this repo that meant a second automerge wasm module whose docs the rest of the build couldn't read.

  `@inkandswitch/patchwork`: `arkAliases(mode)` no longer takes the stack's package.json; it reads patchwork's `@ark-0.6/*` dependencies. `arkStack(options)` now returns ARK 0.6's package.json, for resolving its wasm from.

- Updated dependencies [155a541]
  - @inkandswitch/patchwork-bootloader@0.9.2

## 0.9.1

### Patch Changes

- e70d1b7: A keyhive build can be made against the previous keyhive stack, for sync servers that haven't moved to ARK 0.8. `keyhive: { ark: "0.6" | "0.8" }` picks it. When it's left out, a build whose `syncServers.subduction` is on subduction.sync.inkandswitch.com gets `"0.6"`, since that server still runs it, and any other server gets `"0.8"`. So `keyhive: true` works against prod again, and pointing `syncServers.subduction` at staging.subduction.sync.inkandswitch.com gets 0.8.

  `"0.6"` swaps in the whole stack the old ARK was built with: `@automerge/automerge-repo-keyhive` 0.6.0-alpha.1, `@keyhive/keyhive` 0.3.0-alpha.1, `@automerge/automerge-repo` and its adapters and `@automerge/vanillajs` 2.6.0-subduction.48, and `@automerge/automerge-subduction` 0.16.1. These come from the new `@inkandswitch/patchwork-ark-0.6` package, which `@inkandswitch/patchwork` depends on, so a site doesn't install anything. The vite plugin aliases every import of those packages to that copy, in the build, the dev server's pre-bundling and the workers alike, and emits the matching keyhive and subduction wasm. Automerge itself stays at the current version. Builds without keyhive, and keyhive builds on `"0.8"`, are unchanged.

  On 0.6 the build reaches the server by the name ARK 0.6 ships for it rather than fetching its contact card, and keeps keyhive state in the `<prefix>-keyhive-0.6` database it used before the move to 0.8. Existing installs on prod get their old keyhive state back.

  `@inkandswitch/patchwork-bootloader`: new `keyhiveSyncServer(syncServer, storage)` and `ArkVersion` from `/keyhive-sync-server`, which pick the `syncServer` to hand `initializeAutomergeRepoKeyhive` for either ARK. `keyhiveStorageVersion` follows the build's ARK. `wasmAssets()` and `emitWasmAssets()` take an optional file to resolve keyhive's and subduction's binaries from.

  `@inkandswitch/patchwork`: the vite plugin also exports `ark`, `arkAliases` and `arkStack`, and the `ArkVersion` type. The source patch for automerge-repo is now chosen by the version being bundled, and `dist/patches` carries one for 2.6.0-subduction.48 as well as 2.6.0-subduction.49.

  `@inkandswitch/patchwork-elements`: the keyhive access gates use ARK 0.6's `bestAccessForDoc` when it's there, so public documents open again on 0.6. On 0.8 they use `accessForDoc` as before.

- Updated dependencies [e70d1b7]
  - @inkandswitch/patchwork-bootloader@0.9.1
  - @inkandswitch/patchwork-elements@6.0.5
  - @inkandswitch/patchwork-ark-0.6@0.0.1

## 0.9.0

### Minor Changes

- 1684121: Move to `@automerge/automerge-repo-keyhive` 0.8.0-alpha.1 and `@keyhive/keyhive` 0.6.0. The other exact pins move with them so the consumer's tree keeps a single copy of automerge-repo: `@automerge/automerge-repo` and its adapters, `@automerge/react` and `@automerge/vanillajs` to 2.6.0-subduction.49, and `@automerge/automerge-subduction` to 0.20.1. The shipped automerge-repo patch makes the same changes as before, rebased onto 2.6.0-subduction.49. A site applying the patch from `@inkandswitch/patchwork/dist/patches` should take the new one.

  ARK no longer ships named sync servers, so a keyhive build finds its server's identity at startup. The tab and the automerge protocol handler worker fetch the server's contact card from `/keyhive/contact-card` on the `syncServers.subduction` host, and keep the last card fetched so a start without a network can use it. The server has to serve that endpoint. `keyhive.syncServer` and the `PatchworkKeyhiveSyncServer` type are gone; point `syncServers.subduction` at the server instead. `keyhive: true` and `keyhive: { useIdFactory }` are unchanged.

  New in `@inkandswitch/patchwork-bootloader`: `loadSyncServerIdentity(url, storage)` from `@inkandswitch/patchwork-bootloader/keyhive-sync-server`, for a site that builds its own keyhive Repo.

  The new keyhive can't read state written by 0.3, so keyhive state moves to a new `<prefix>-keyhive-0.8` database and the old one is left untouched. Existing installs start with fresh keyhive state on upgrade.

  The keyhive access gates in `patchwork-elements` use ARK's `accessForDoc`, which replaces `bestAccessForDoc`. ARK no longer has public access, so a document opens only for its members.

### Patch Changes

- Updated dependencies [1684121]
  - @inkandswitch/patchwork-bootloader@0.9.0
  - @inkandswitch/patchwork-elements@6.0.4

## 0.8.9

### Patch Changes

- 7d4520f: A package that fails to import in the module-loader worker now reports why. Vite's preload helper, which wraps every dynamic `import()`, announced the failure with `window.dispatchEvent`, and in a worker that threw a ReferenceError in place of the import's own error. The `patchwork()` vite plugin now includes `preloadErrorInWorkers()`, which has the helper dispatch on `globalThis` instead, and fails the build if a vite version stops writing that line. The worker also sends the error's name and message along with its stack, since Safari's and Firefox's stacks leave them out; before, Safari logged only `handlePreloadError@…`.
- Updated dependencies [7d4520f]
  - @inkandswitch/patchwork-bootloader@0.8.8

## 0.8.8

### Patch Changes

- bedd49b: Classic automerge-repo sync connects from the tab's own Repo instead of the automerge worker, so a worker restart no longer drops it and tabs no longer ask the replacement to connect again.

  `connectClassicSync` in `@inkandswitch/patchwork-bootloader` now takes the Repo: `connectClassicSync(repo, server?)`. `setupServiceWorker()` no longer returns `connectClassicSync`. `patchwork.sw.connectClassicSync(server?)` works as before. The `ConnectClassicSyncMessage` type is gone.

- c9d2f39: Every tab is its own Subduction node again, with its own socket to the sync server. The sync node in the automerge worker is gone. When the worker restarts (to recycle its wasm memory, for a new build, or after a trap), it takes only its resolver Repo with it. Before, every restart threw away the node every tab synced through, and each tab had to reconnect and resubscribe. The worker's resolver Repo has its own socket too.

  The automerge worker still holds `AUTOMERGE_WORKER_LOCK` for as long as it lives. The lock now does one thing: it lets tabs and the service worker tell when the worker has died. A replacement no longer waits for it before it builds its Repo, answers handoffs or announces itself `online`. An instance that's restarting already stops taking handoffs and package-memory requests, so the two don't answer at once.

  Removed from `@inkandswitch/patchwork-bootloader`: `getSyncRemote`, `watchDocument`, `relayKeyhive` and the `PortSyncRemote` type. Pass `subductionWebsocketEndpoints: [syncServerUrl]` to the Repo instead of `subductionRemote: getSyncRemote()`. On keyhive sites, use `new Repo(config)` directly rather than wrapping it in `relayKeyhive`. `loadKeyhiveSigner` is gone from `@inkandswitch/patchwork-bootloader/signer`. `startWorkerControl` no longer returns `holding`.

  Tabs still follow package docs without loading them. `watchDocument(repo, url, onChange)`, now exported from `@inkandswitch/patchwork`, subscribes to the document through the tab's own Subduction connection and listens on the origin's heads channel. Every Repo relays the server's heads there, so the watcher hears both the server's pushes and other tabs' writes. `onChange(seen)` gets the same summary `ModuleWatcher` already compares, so a repeat costs no lookup. Subduction can't unsubscribe from a single document, so after `unwatch()` the server keeps pushing it to that tab until the connection drops.

- a12981b: A build emits every file the automerge worker and the page load under a content-hashed name in `/assets`, served `immutable`, instead of at a fixed path: the `/packages/…` chunks, `automerge.wasm`, `subduction.wasm`, `keyhive_wasm.wasm`, the worker's second stage (`automerge-protocol-handler.js`) and `module-loader-worker.js`. A fixed path could only be revalidated, which fails offline, or cached on a guess, which after a deploy could start the worker on one build's files and the rest of another's. Now a build only ever loads its own copies, and they start offline from the HTTP cache.

  Only `service-worker.js` and the automerge worker's script, `automerge-protocol-handler-worker.js`, keep their fixed paths, since the browser starts both by URL from one build to the next. The worker's script is served `max-age=0, stale-while-revalidate=31536000`, so the browser starts it from its copy when it can't check for a newer one. Everything that copy imports is hashed, so even a copy from an older build brings up one whole build. A worker that restarts because a newer tab connected fetches its script past the cache first, so the replacement starts on the newer build rather than the cached one, which would carry on serving the newer tab.

  The fixed paths still work: the generated `_redirects` sends each one to its hashed name with a 302, and `vite preview` does the same, whether or not the site writes Netlify files. But a module imported both by a fixed path and by its hashed name is two modules, so code should import the packages by bare specifier (the import map points at the hashed names) and load the rest by the URLs in `@inkandswitch/patchwork-bootloader/emitted`: `AUTOMERGE_WASM`, `SUBDUCTION_WASM`, `KEYHIVE_WASM`, `AUTOMERGE_PROTOCOL_HANDLER` and `MODULE_LOADER_WORKER`. In dev these are the fixed paths.

  API changes:

  - `emitWasmAssets` (`@inkandswitch/patchwork-bootloader/externals`) emits the wasm under hashed names and returns each one's reference id by file name.
  - `@inkandswitch/patchwork/vite` has a `hashed()` plugin, included in `patchwork()`, which swaps in the hashed names. `hashedFiles(config)` gives a build's table of them, also exported from `@inkandswitch/patchwork/vite/hashed`.
  - `workers` entries say whether a worker is `hashed`. The workers no longer import the packages from `/packages/…` URLs: they link to the build's chunks like the page does.
  - `buildHeaders(options, hashed?)` takes that table for the wasm preloads.
  - The new `buildRedirects(hashed?)` writes the redirects. `REVALIDATED_PATHS` and `REVALIDATED_CACHE_CONTROL` name the stale-while-revalidate files and their header.

  The e2e offline test waits for the wasm by the URLs the page preloads.

- bedd49b: The shipped automerge-repo patch no longer adds `subductionRemote`, the option that let a Repo sync through another node; nothing uses it since every tab became its own node again. The `SubductionRemote`, `SubductionRemoteHandlers` and `SubductionRemoteSyncResult` types are gone, as are the `SubductionStorageBridge`, `INTERCEPTOR_PREFIX` and `SubductionConnections` exports. `subductionSaveThrottle` stays. A site applying the patch from `@inkandswitch/patchwork/dist/patches` should take the new one.
- bedd49b: The service worker asks a tab to resolve `automerge:` requests before falling back to the automerge worker. Every tab is its own node with its own Repo, so the tab that made a request can usually answer it from documents it already holds.

  The service worker asks the tab that made the request first, then any other open tab (focused first, then visible). This covers requests from the module-loader worker and navigations, which have no window of their own. Only when no tab can answer does it broadcast to the automerge worker, which now handles just those requests.

  The tab replies `accepted` straight away, or `unavailable` if it has no Repo yet. A tab that says nothing within 250ms is passed over. That number is provisional: the service worker logs each tab's accept latency under `patchwork:serviceworker`, to measure from. A tab that has accepted holds a Web Lock for that one request until it has replied. If the lock is released with no reply, the tab has gone (closed, crashed, navigated away) and the next candidate is asked.

  New in `@inkandswitch/patchwork-bootloader`: `resolveHandoffsWith(repo)` makes this tab answer with `repo`. `@inkandswitch/patchwork` calls it with the Repo it creates; a site that passes its own Repo isn't asked and keeps resolving through the automerge worker. The resolving code the worker used is shared by both, in `resolver.ts`. The new messages are `ResolveRequestMessage`, `ResolveAcceptedMessage` and `ResolveUnavailableMessage`.

- Updated dependencies [bedd49b]
- Updated dependencies [bedd49b]
- Updated dependencies [c9d2f39]
- Updated dependencies [a12981b]
- Updated dependencies [bedd49b]
- Updated dependencies [a12981b]
- Updated dependencies [a12981b]
  - @inkandswitch/patchwork-bootloader@0.8.7
  - @inkandswitch/patchwork-filesystem@0.2.16

## 0.8.7

### Patch Changes

- 3d2d0b0: The service worker no longer mistakes a booting automerge worker for a missing one. The worker only asked for its lock once its whole import graph (most of a megabyte) had loaded, so asset requests made in that window found no lock and logged "no automerge worker; asking tabs to start one". Each tab then dropped its connection to the booting worker and reconnected sync. In a single tab that happened on every reload.

  The worker's script, `automerge-protocol-handler-worker.js`, is now a small module that takes the lock and holds on to connecting tabs before it imports the worker itself, now `@inkandswitch/patchwork-bootloader/automerge-protocol-handler`. The vite plugin emits that as a second file, `automerge-protocol-handler.js`, beside the first. As a backstop, the service worker waits three seconds before nudging, and only nudges if the request is still unanswered and there's still no lock. The nudge is throttled to once every five seconds, however many requests are waiting. Before, every request that raced the same cold start got past the throttle and logged its own nudge.

  The e2e suite gains `automerge-worker.spec.ts`, which checks that the worker holds its lock once a tab is up and that a request racing a cold worker boot isn't reported as a missing worker.

- Updated dependencies [3d2d0b0]
- Updated dependencies [3d2d0b0]
- Updated dependencies [3d2d0b0]
- Updated dependencies
  - @inkandswitch/patchwork-bootloader@0.8.5
  - @inkandswitch/patchwork-filesystem@0.2.14

## 0.8.6

### Patch Changes

- 347e4ad: Tabs hear ephemeral messages (presence, cursors) from other peers again. The sync node looked up which Repos to forward an inbound ephemeral message to by `id.toString()`, but Subduction's `onEphemeral` passes a `Topic`, and `Topic.toString()` returns an abbreviated hex code (`3449915b…`) rather than as the full sedimentree id the Repos subscribed under. No Repo ever matched, so only messages from other tabs on the same origin, which the node forwards itself, got through.
- Updated dependencies [7a82d45]
- Updated dependencies [347e4ad]
  - @inkandswitch/patchwork-filesystem@0.2.12
  - @inkandswitch/patchwork-bootloader@0.8.3

## 0.8.5

### Patch Changes

- 7ab0d68: A tab no longer keeps every package's doc in memory just to hear when a package changes. The ModuleWatcher used to hold each package's folder or directory doc in the tab's Repo for the life of the page, only to listen for new heads. It now finds a package's latest version by asking the service worker for its url without heads, which the automerge worker redirects to the url at the doc's latest heads (letting go of the doc 5s later, as it does for every request). It hears about new versions from the sync node, which keeps the doc subscribed with the server and says when something arrives for it, without the tab loading it.

  The sync node takes `watch`/`unwatch` for a sedimentree and answers `changed`, with no data, whenever it gets something for it from the server or from a tab's write, the writing tab's watchers included. A watch subscribes the doc with the server if the node hasn't since it started, and again after the connection drops. `PortSyncRemote` gets `watch(sid, onChange)`, which sends its watches again after a worker restart and calls every watcher once, since the doc may have moved while there was no node. `@inkandswitch/patchwork-bootloader` exports this as `watchDocument(url, onChange)`, which returns the function that stops it, and `getSedimentreeId(url)` for the sedimentree id of a document.

  `@inkandswitch/patchwork-filesystem` adds `PackageTracker`, how a ModuleWatcher finds a package's latest version (`findLatest`) and hears there may be a newer one (`watch`), as a new last argument to the `ModuleWatcher` constructor. The default, `trackPackagesInRepo(repo)`, holds the package docs in the Repo as before. `trackPackagesViaServiceWorker(watch)` is the browser one, and patchwork's `setup()` now passes it with `watchDocument`. `fetchLatestViaServiceWorker` and `getDefaultBranch` are exported too.

  A deprecated branches doc in the module settings is now followed to its default branch by the automerge worker, on any url without heads, rather than by the tab.

- 5faaf15: Restart the automerge shared worker, and offer stale tabs a reload, after a deploy.

  A SharedWorker is keyed by url and name, so a tab opened after a deploy used to attach to whichever instance the older tabs were keeping alive: a new page on an old worker, sharing IndexedDB with it. The vite plugin now compiles a `__BUILD_ID__` define (`Date.now()` at build time, or the new `buildId` option) into both the page and the worker. Every tab sends its build id when it connects, and a worker that hears from a newer build announces it is restarting, finishes the handoffs it has in flight, flushes its repo, and closes itself; the tabs respawn it on the new script. The service worker re-broadcasts any handoff that got caught in between.

  The service worker now carries the build id too, so every deploy installs a new one instead of only deploys that touched its code. When it takes control of an open tab, the tab asks it which build it is. A tab older than that build, or older than the one that triggered a worker restart, pops up a small box saying there's an updated patchwork system core, with a button to reload; it doesn't reload on its own, so nobody loses their place mid-edit. `setupServiceWorker({ onNewBuild })` replaces that with your own handling, say `() => location.reload()`. `restartAutomergeProtocolHandlerWorker()` is on `window` as a dev escape hatch, next to `bumpServiceWorkerCache()`.

  Builds with a lower id than the running worker are left alone, so a rollback is a rebuild, not a republish of an old build.

- 6030e24: Tabs now sync through one Subduction node in the automerge protocol handler SharedWorker instead of each opening its own socket to the sync server. The origin has one connection to the server, however many tabs are open.

  Each tab's Repo still reads and writes the origin's IndexedDB directly; it passes the node a `subductionRemote` (from the new `getSyncRemote()` export of `@inkandswitch/patchwork-bootloader`) in place of `subductionWebsocketEndpoints`. The node reads back the records a tab stored, pushes them, persists what the server sends, and forwards it to the tabs holding that document. The tab follows the node across worker restarts. The worker's own resolver Repo syncs through the node the same way.

  On keyhive sites the node signs as the keyhive identity and stores and forwards the encrypted documents without decrypting them. Each tab's keyhive keeps syncing with the server over the node's connection: `relayKeyhive(repo, remote)` (also new in `@inkandswitch/patchwork-bootloader`) points automerge-repo-keyhive at a relay for keyhive frames.

  The shipped automerge-repo patch adds the `subductionRemote` option to `Repo` (the `SubductionRemote` interface), and exports `SubductionStorageBridge`, `INTERCEPTOR_PREFIX` and `SubductionConnections`.

- a83f0f0: `createRepo()` now saves a tab's changes after 20ms instead of 100ms. A tab only tells the sync node about an edit once it has saved it, so the save throttle sat on the path from every edit to the other tabs and the sync server; with ten tabs open, edits now reach the other tabs in about 40ms instead of 100–400ms.

  The shipped automerge-repo patch adds a `subductionSaveThrottle` option to `Repo` (milliseconds, default 100) for this.

- Updated dependencies [f515e50]
- Updated dependencies [7ab0d68]
- Updated dependencies [5faaf15]
- Updated dependencies [a676dbb]
- Updated dependencies [dc36bdd]
- Updated dependencies [6030e24]
  - @inkandswitch/patchwork-bootloader@0.8.2
  - @inkandswitch/patchwork-filesystem@0.2.11

## 0.8.4

### Patch Changes

- d3b5e82: Move to `@automerge/automerge-repo-keyhive` 0.6.0-alpha.1 and `@keyhive/keyhive` 0.3.0-alpha.1. These are exact pins resolved from the workspace catalog at publish time, so both packages move together to keep a single copy of automerge-repo in the consumer's tree.

  The new keyhive can't read state written by 0.5, so the bootloader now stores keyhive state in a versioned database (`<prefix>-keyhive-0.6`) and leaves the old `<prefix>-keyhive` database untouched. Existing installs start with fresh keyhive state on upgrade.

  The bootloader also resolves the keyhive wasm asset via the package's `@keyhive/keyhive/wasm` export instead of the old `keyhive_wasm.wasm` file path.

- Updated dependencies [d3b5e82]
  - @inkandswitch/patchwork-bootloader@0.8.1

## 0.8.3

### Patch Changes

- 2558064: The vite plugin applies this repo's pnpm patch of `@automerge/automerge-repo` (`patches/@automerge__automerge-repo@<version>.patch`, shipped in the package as `dist/patches/`) to every copy of automerge-repo vite bundles for a site, in place of the two hand-written edits it carried before. A site installing from npm gets the same automerge-repo as this workspace: the real `detach` behind eviction, the `mesh` adapter role, and whatever else the patch holds.

  Covered: the page build's chunks, including the `/packages/@automerge/automerge-repo*.js` import-map chunks that patchwork's own protocol-handler worker imports from; the dev server's pre-bundled deps (an esbuild `onLoad` plugin in `optimizeDeps`); and module workers a site builds through vite (`new Worker(new URL("./x.ts", import.meta.url), { type: "module" })`), which vite bundles in a separate rollup pass with only `worker.plugins` — the `config()` plugin's worker config now sets `worker.plugins` to `[wasm(), patches({ complete: false })]`, so those bundles are patched too. A site that passes `worker: false` and writes its own `worker.plugins` has to add `patches({ complete: false })` to them itself.

  `patches()` fails the build if any file the patch edits never reached the bundler; `patches({ complete: false })` skips that check, for a worker bundle that may import none or only some of them. The patch is pinned to one automerge-repo version; a version bump fails the build until the patch is re-made against it.

- 1cafc5e: Every Repo on the origin — each tab's `createRepo()` and the automerge protocol handler worker's, in both the plain and the keyhive branch — passes `headsChannel`, named `<storagePrefix>-heads`. When a tab persists commits it authored, its Repo posts the document's new heads on that BroadcastChannel; a sibling with the document open reloads it from the shared IndexedDB into its handle, and ignores announcements for documents it does not have open or heads it already knows. The channel also carries what the sync server holds: every tab talks to that server as the same identity, so one tab's `onRemoteHeads` observation is a fact for all of them, and each keeps the newest one per peer rather than the last one to arrive. Only a real observation is announced, never a relay of a relay. Every node keeps the same signer and peer id, its own socket to the sync server and the shared database; what changes is how a write in one tab reaches the others.

  The siblings mesh is gone with it: `siblingAdapters()` and the `@inkandswitch/patchwork-bootloader/siblings` export are removed, and no Repo passes `subductionAdapters`. Under one peer id the Subduction core never pushes a commit back to the sending peer's other connections, so the mesh links only added sync rounds.

  The option lives in this workspace's pnpm patch of `@automerge/automerge-repo@2.6.0-subduction.48`, which also carries three fixes: a `find` resolves from local storage as soon as shared storage holds the document, before the first server round; a `heads-changed` that saved nothing new (a reload, for instance) opens no server round; a document still initializing hydrates from local storage when a sync round fails while disconnected. A reload whose storage read fails is retried a few times, then logged once and left until the next announcement.

  A reload updates the handle, not the Subduction node's resident tree, so a commit that reached a tab only over the channel is one that tab cannot push: its hash is in the set every push is filtered against, and it is not in the tree a round reads. A containment backstop watches for that. When an entry's handle holds heads no peer has been seen holding, and a settling delay passes without a sibling reporting that the server has them, the tab writes those commits to storage a second time — which is what puts them in its tree — and then opens a round that can carry them. Each commit costs at most one such duplicate write, and a tab that is offline still does the write, so the reconnect round finds the tree already correct. The write is owed to the commit, not to the round: the cap on heal rounds gates the rounds alone, and a commit stops counting as stranded only once it has been stored or some peer has been seen holding it. Where every tab is online and pushing its own edits, the sibling's report arrives inside the settling delay and none of this runs.

  Consumers installing from npm get the unpatched fork, where `headsChannel` is ignored and tabs meet only through the server, until the fork is republished with these changes and the catalog pin is bumped.

- f7d2e8c: IndexedDB is opened on the node's own thread: `createRepo` and the automerge protocol handler worker use `IndexedDBStorageAdapter` in place of `IndexedDBWorkerStorageAdapter`. Measured in `sites/bench`, the worker adapter bought no main-thread time (same boot, same cold load of 40 documents, 1ms flush latency either way) and cost a dedicated worker per tab, about 30 MB across three. The origin-wide signer is unchanged.
- 32ed577: `@automerge/automerge-repo-keyhive` is loaded only where keyhive is in use: `createRepo` and the automerge protocol handler worker `import()` it inside their keyhive branch, and `patchwork-elements` and `patchwork-plugins` no longer import it at runtime. Its entry module carries the keyhive wasm as a 3 MB base64 string, so the static imports put a 3.1 MB chunk in every tab's modulepreload list and in the worker whether or not the site enabled keyhive, at 7 to 10 MB of memory per tab, and 8 MB in the protocol-handler worker. The chunk is still emitted under `/packages/` and listed in the import map for tool code. Type imports are unchanged.

  `isKeyhiveDoc` in `patchwork-plugins`, and the keyhive access gates in `patchwork-elements`, decide from the document id's bytes: an id shorter than 32 bytes, or one whose bytes 16 through 31 are all zero, is a legacy document. They used to construct a keyhive `DocumentId` and take a throw as legacy, but that constructor is an ed25519 point decode and accepts about half of legacy padded ids, so about half of legacy documents went through `bestAccessForDoc`. This is the check behind ARK's `isUnprotectedDoc`, which it recommends over the deprecated `docIdFromAutomergeUrl`.

  When keyhive access to a document changes, `patchwork-elements` looks up the document's handle by its automerge document id before retrying. It used the keyhive `DocumentId` string, which is hex and never matched a handle, so an unavailable handle was never dropped before the retry.

  The vite plugin gives the worker chunks an empty module-preload dependency list. Vite wraps a dynamic import in a preload helper that touches `document` when it has dependencies to preload, and a worker has no `document`.

- 86d59d4: Add the `importModulesInWorker` setup option. It defaults to `true`, keeping plugin-descriptor discovery in the module-loader worker; `false` imports each Automerge package directly on the main thread instead.
- 1d22480: Every tab and worker now runs one automerge wasm instance, streamed from `/automerge.wasm`.

  The bare `@automerge/automerge`, `@automerge/automerge-repo`, `@automerge/automerge-subduction` and `@keyhive/keyhive` specifiers resolve to their `/slim` builds everywhere: in the vite plugin's bundle, in the importmap a tool sees at runtime, and in the dev server's worker bundles. The fullfat entries embed and instantiate their own copy of the wasm on import, so a single value import of the bare name (there were four in our own packages) used to cost each tab a second automerge instance and a second, byte-identical `automerge.wasm` download. The `/packages/@automerge/automerge.js` chunk is no longer emitted; the bare name points at `/packages/@automerge/automerge/slim.js`.

  `initWasm` in the host and the protocol-handler worker hand the wasm-bindgen init a `Request` instead of buffering the bytes first, so both automerge and subduction go through `WebAssembly.instantiateStreaming`: no 5 MB transient copy, and the compiled module is eligible for Chrome's code cache.

  `@inkandswitch/patchwork-bootloader/externals` and `/externals-list` export the alias table as `slim`.

  `pnpm lint` (scripts/lint-slim-imports.mts, run in CI) fails on any import of a bare name in the table, type-only ones included, so the fullfat entries stay out of every bundle.

- aa9af7e: The tab no longer heartbeats the automerge SharedWorker. The ping/pong, the second-connection probe, instance ids, and the recovery rate limit are gone: since every tab is its own Subduction node, the worker's control port carries only console forwarding, a debug toggle, and `connectClassicSync`, so a silent port strands nothing. The worker is respawned on the next `get()` if the browser terminates it (its control port fires `close`). `SharedWorkerHandle.onRecreated` is removed; it had no listeners. `@inkandswitch/patchwork` drops its page-lifecycle logging, which existed to line up against sync-socket reaps in a worker that no longer holds the tab's socket.
- Updated dependencies [7f54bd8]
- Updated dependencies [1cafc5e]
- Updated dependencies [f7d2e8c]
- Updated dependencies [32ed577]
- Updated dependencies [1d22480]
- Updated dependencies [aa9af7e]
- Updated dependencies [1d22480]
  - @inkandswitch/patchwork-bootloader@0.8.0
  - @inkandswitch/patchwork-elements@6.0.3
  - @inkandswitch/patchwork-plugins@1.2.6
  - @inkandswitch/patchwork-filesystem@0.2.10
  - @inkandswitch/patchwork-providers@0.5.3

## 0.8.2

### Patch Changes

- 483e23c: Bump @automerge/automerge to 3.5.0.
- Updated dependencies [483e23c]
  - @inkandswitch/patchwork-bootloader@0.7.2

## 0.8.1

### Patch Changes

- 5462610: Apply Patchwork's automerge-repo source patches at bundle time, so a site that installs `@inkandswitch/patchwork` gets them. They were only a pnpm patch, which exists in this repo's node_modules and nowhere else, so every consumer bundled an automerge-repo without the `mesh` subduction role or the `awaiting-reconnect` fix to `isConnecting()`.

  The new `patches` plugin is part of `patchwork()` and also exported on its own. It rewrites the two files as they pass through rollup, and registers the same rewrite as an esbuild plugin for dep pre-bundling, which runs outside the plugin pipeline. It is pinned to one automerge-repo version and every anchor has to match, so bumping the dependency fails the build rather than quietly dropping the patches. A copy that already carries the edits — this repo's, via the pnpm patch — is left alone.

- 5462610: Move keyhive out of `syncServers` and into its own top-level site option: `keyhive?: boolean | { syncServer?, useIdFactory? }`. `keyhive: true` enables it against the `"subduction"` relay; the object form picks a different relay (or a custom `{url, contactCardJson, peerId}` identity) and turns individual behaviour off. `keyhive.useIdFactory: false` drops the `idFactory` ARK injects into the repo config, so document ids are generated the Repo's own way instead of derived from keyhive. It reaches both the tab repo and the automerge protocol handler worker through the `__SYNC_SERVER__` define.

  `syncServers` is now just URLs — `subduction` and `classic`, no longer mutually exclusive with anything. Sites passing `syncServers: { keyhive: X }` should pass `keyhive: { syncServer: X }` instead; `syncServers.subduction` still overrides the URL a named relay implies.

- 5462610: Persist the Subduction signer so every context on an origin presents the same identity. The seed lives in the shared IndexedDB, so tabs and the automerge protocol handler worker adopt one signer instead of each minting a fresh `MemorySigner` on load. Generating it takes a Web Lock, so a cold profile opening two contexts at once still settles on one seed.

  `@inkandswitch/patchwork-bootloader/signer` is a new export: `loadOrCreateSigner(storage)` returns the origin's `MemorySigner`, generating and storing a seed the first time.

- Updated dependencies [5462610]
- Updated dependencies [5462610]
  - @inkandswitch/patchwork-bootloader@0.7.1

## 0.8.0

### Minor Changes

- 2e71745: Every Repo on the origin is its own Subduction node. A tab holds this origin's IndexedDB, keeps its own WebSocket to the sync server, and meets the other tabs over a BroadcastChannel carrying Subduction (`siblingAdapters()` in `@inkandswitch/patchwork-bootloader/siblings`, passed to `new Repo({ subductionAdapters })`). The automerge SharedWorker no longer sits between tabs and storage — it is one more such node, kept only to resolve `automerge:` URLs for the service worker, which can't own a Repo itself. The websocket proxy worker is gone with it.

  Benchmarked against the shared-worker arrangement (`sites/bench`): boot and memory are a wash or better, cross-tab propagation matches, and two shared-worker failures go away — a `find()` racing a sibling's `create()` settled as unavailable, and edits made just before a tab closed were lost, since a storageless tab had nothing to flush to. Each tab flushing its own IndexedDB closes both.

  Keyhive sites use the subduction-backed hive in both the tab and the worker, each talking to the sync server directly.

  `patchwork.sw.subscribeSyncState(documentId, listener)` stays, now a filter over the tab's own Repo's `subduction-remote-heads` event, replaying the server's current heads from `handle.getSyncInfo()` on subscribe; `SyncStateDocMessage` is exported from `@inkandswitch/patchwork`. Removed from `setupServiceWorker()`'s result: `subscribeToRepoChannel`, `getRepoChannel`, `subscribeSyncState`. The `@patchwork/syncstate` BroadcastChannel and the other `SyncState*` message types are gone too; a tab's own Repo has what they carried — `repo.isSubductionConnected()` and the `subduction-connection` event for the link, `repo.connectedSubductionPeerIds()` for which peers are the server, and `patchwork.signerIdentity` for this tab's peer id. `createRepo` in `@inkandswitch/patchwork` takes no arguments.

  `@inkandswitch/patchwork-bootloader` depends on `@automerge/automerge-repo-network-broadcastchannel`, which is also on the importmap.

  That worker is renamed for what it now does: `@inkandswitch/patchwork-bootloader/automerge-worker` is now `@inkandswitch/patchwork-bootloader/automerge-protocol-handler-worker`, emitted as `automerge-protocol-handler-worker.js` (the `workerPath` option on `setupServiceWorker` still overrides it), and `getAutomergeWorker()` is now `getAutomergeProtocolHandlerWorker()`.

  Inter-tab sync is Subduction, not classic automerge sync. `connectSiblings(repo, hive)` is replaced by `siblingAdapters()`, which returns the `subductionAdapters` entries for a Repo rather than mutating one after the fact, so it is passed to the `Repo` constructor. The frames on the siblings BroadcastChannel are Subduction transport frames authenticated by each node's own signer; the keyhive network adapter no longer wraps that channel, since keyhive material reaches siblings the same way it reaches the sync server. The one remaining classic-sync path is the opt-in classic sync server the protocol handler worker connects to on request.

  Subduction's handshake has an initiator and a responder, and a BroadcastChannel is a mesh, so the siblings adapter is passed with `role: "mesh"`, added to the automerge-repo fork's `subductionAdapters` by this repo's pnpm patch: for each pair of peers on the adapter, the one whose peer id sorts lower initiates the handshake and the other accepts.

### Patch Changes

- 47bc4cf: `@automerge/automerge` goes to `3.4.1`, and `@automerge/automerge-repo-network-broadcastchannel` joins the automerge-repo family at `2.6.0-subduction.48`.
- Updated dependencies [47bc4cf]
- Updated dependencies [2e71745]
  - @inkandswitch/patchwork-bootloader@0.7.0
  - @inkandswitch/patchwork-filesystem@0.2.9
  - @inkandswitch/patchwork-plugins@1.2.4

## 0.7.4

### Patch Changes

- 7339066: The dev importmap now names each builtin's pre-bundled dep URL
  (`/node_modules/.vite/deps/…?v=…`) instead of `/@id/<dep>`. Both URLs resolve to
  the same file, but a module fetched under two URLs is evaluated twice — the site
  imported solid through the pre-bundled URL and tool code imported it through the
  importmap, so tools ran against a second solid with its own owner stack and
  logged "computations created outside a `createRoot`" for every effect they
  created. Builtins that aren't pre-bundled still fall back to `/@id/<dep>`.
- ebca53b: Move the automerge-repo subduction fork to 2.6.0-subduction.48, `@automerge/automerge-repo-keyhive` to 0.5.0-alpha.7, and `@keyhive/keyhive` to 0.1.0-alpha.8. These three are bumped together because the keyhive package pins its automerge-repo version exactly.

  keyhive 0.5 renames the two hive flavours. The network-adapter hive is now `LegacyAutomergeRepoKeyhive`, built by `initializeLegacyAutomergeRepoKeyhive`; the subduction hive keeps the name `AutomergeRepoKeyhive` and is built by `initializeAutomergeRepoKeyhive`. Both extend `AutomergeRepoKeyhiveBase`, which is what Patchwork's `hive` fields are typed as, so a tool that only reads membership works against either.

  `createKeyhiveNetworkAdapter` takes an options object instead of positional arguments, and `onlyShareWithHardcodedServerPeerId` is now `onlyShareWithSyncServer`.

- Updated dependencies [ebca53b]
- Updated dependencies [882eacd]
  - @inkandswitch/patchwork-bootloader@0.6.3
  - @inkandswitch/patchwork-elements@6.0.2
  - @inkandswitch/patchwork-filesystem@0.2.8
  - @inkandswitch/patchwork-plugins@1.2.3
  - @inkandswitch/patchwork-providers@0.5.2

## 0.7.3

### Patch Changes

- 8742cd2: Expose the individual vite plugins that `patchwork()` composes. Each one now has its own subpath — `@inkandswitch/patchwork/vite/importmap`, `/vite/service-worker`, `/vite/config`, `/vite/dev`, `/vite/icons`, `/vite/html`, `/vite/manifest`, `/vite/netlify`, `/vite/static`, `/vite/build-info` — and they are also re-exported from `@inkandswitch/patchwork/vite` as `importmap`, `serviceworker`, `config`, `dev`, `icons`, `html`, `manifest`, `netlify`, `statics` and `buildInfo`, so a site that wants its own composition can pick the pieces it needs instead of the whole default plugin array.
- Updated dependencies [94f6299]
- Updated dependencies [a96f250]
  - @inkandswitch/patchwork-elements@6.0.1
  - @inkandswitch/patchwork-plugins@1.2.1
  - @inkandswitch/patchwork-filesystem@0.2.6

## 0.7.2

### Patch Changes

- e1374ad: Serve the `/packages/…` builtin URLs in dev. Import maps don't apply to worker
  scripts, so code that starts one — `@automerge/automerge-repo`'s shared
  subduction websocket worker, for instance — asks for the `/packages/…` path the
  build emits. Nothing served those in dev, and the worker failed to fetch; the
  dev server now redirects them to the same optimized dep the page's import map
  points at.
- e1374ad: Say what's actually wrong when a `static` package declares a directory that
  isn't there. The package resolved fine — its `"patchwork": {"static": …}` field
  is what's wrong — and "static source not found" named neither the field nor the
  path it pointed at. The error now quotes the declaration, gives the full path
  that's missing, and says that a package publishing its static tree as the root
  of its own tarball shouldn't set the field at all.

## 0.7.1

### Patch Changes

- 8b9206d: Don't copy `static` sources or write `build-info.json` when a dev server shuts
  down. `closeBundle` runs then too, so stopping `vite` was filling `dist/` with
  a copy of every static source.

## 0.7.0

### Minor Changes

- 5be751b: Add `static` and `buildInfo` options to the vite plugin.

  `static` mounts file trees into the site — a package of Patchwork modules, a
  sibling repo's build output, a hand-written `modules.json`. Each source is
  served by the dev server and copied into the site at build:

  ```js
  patchwork({
    static: [
      { from: "modules.json" },
      "@inkandswitch/patchwork-pkg-base",
      {
        from: "../notebook/dist",
        to: "/packages/notebook",
        watch: ".watch-ready",
      },
    ],
  });
  ```

  A source is either a package specifier or a path relative to the site root, and
  either a file or a directory. `to` mounts it somewhere other than the site root.
  `watch` names a file inside the source that another build touches when it
  finishes; writing to it full-reloads the dev page, which is how a sibling repo
  in watch mode drives the site's dev server.

  Sources never overwrite the site's own files — not the build's output, not
  `public/`, not an earlier source in the list — so precedence is list order. A
  site that wants its own `modules.json` lists it before the package it takes the
  rest of its modules from. Every file a source didn't get to write is logged at
  the end of the build, so a collision you didn't mean to have is visible.

  A package can say which of its directories is the static tree with a
  `"patchwork": {"static": "static-dist"}` field in its package.json. Without one,
  the package root is mounted (minus its manifest, `node_modules` and `.git`).

  `buildInfo` writes `build-info.json`: the site's git revision, the version and
  revision of the patchwork that built it, and every `static` source. Pass an
  object to merge extra fields into it.

  Both options are off unless set, so existing sites are unaffected.

## 0.6.1

### Patch Changes

- f37bb8e: Bump `@automerge/automerge-subduction` to 0.16.1.
- Updated dependencies [f37bb8e]
  - @inkandswitch/patchwork-bootloader@0.6.2

## 0.6.0

### Minor Changes

- 61a152a: Add a `frameToolId` option to `setup`, and stop seeding a frame tool into new accounts.

  `createDefaultAccount` wrote `frameToolId: "threepane"` into every account it created — a tool id belonging to one particular tool bundle, hardcoded in core. A site whose `packageListURL` didn't ship `threepane` gave every new user an account pointing at a tool that never registers, so the root view never mounted.

  New accounts now leave `frameToolId` unset, and the router resolves the frame each boot:

  ```
  #frame=  →  the account's frameToolId  →  setup({frameToolId})  →  first tool tagged frame-tool
  ```

  The field is still written to the account when a user picks a frame, so it stays a user preference; it is no longer decided for them at signup. Existing accounts already have it set and are unaffected.

  Sites relying on the old seeded default should pass `frameToolId: "threepane"` to `setup`.

- 61a152a: Make `vite dev` work without a site hand-rolling the dev server.

  The build emits the service worker, the automerge shared worker, the module-loader worker, and three wasm binaries. None of them existed in serve mode, so every one 404'd and dev only worked if a site served a previous production build's `dist/` behind vite. The plugin now serves all of them itself:

  - The three worker entries are bundled on demand with esbuild and rebuilt per request, so they always reflect the source on disk. Their heavy imports resolve to the dev server's optimized-dep URLs, mirroring how the build rewrites them to `/packages/...` — import maps don't apply to `type: "module"` workers, so the URLs have to be real either way.
  - `automerge.wasm`, `keyhive_wasm.wasm`, and `subduction.wasm` are served from the bootloader's own node_modules. `@inkandswitch/patchwork-bootloader/externals` gains `wasmAssets()`, which `emitWasmAssets` now uses too.
  - `global.css` 404'd in dev: the generated `index.html` links it by bare specifier, which only the build resolves. Both patchwork's and the bootloader's stylesheets are now served under root-absolute paths, and the link points at them.
  - `@patchwork/service-worker` called `emitFile` from `buildStart` unconditionally, which throws in serve mode — it logged "This plugin is likely not vite-compatible" three times on every dev-server start. It now skips emission when serving.
  - Dep pre-bundling runs esbuild outside the plugin pipeline that applies `define`, so in dev the page fell back to the default storage prefix while the workers used the configured one — the two would have opened different IndexedDB databases. The defines are now passed to the optimizer as well.

  Sites no longer need to filter `@patchwork/service-worker` out of the plugin list, serve stylesheets themselves, or keep a built `dist/` around for `vite dev`.

### Patch Changes

- 846cfac: Update the pinned `@automerge/*` versions to `2.6.0-subduction.47`. These are exact pins in `dependencies` and `peerDependencies`, so both packages need to ship the new version together — installing a `.46` and a `.47` package side by side loads two copies of automerge-repo, and document handles from one are not recognised by the other.
- Updated dependencies [846cfac]
- Updated dependencies [61a152a]
  - @inkandswitch/patchwork-bootloader@0.6.1

## 0.5.0

### Minor Changes

- 98be594: Collapse `siteName`, `title`, and `setup({name})` into a single `title`.

  A site's name was three options across two files: `siteName` and `title` in the vite config, `name` at `setup`. They fed the same handful of strings and could disagree with each other.

  `title` is now the only one. It names the html `<title>`, `apple-mobile-web-app-title`, and the manifest's `name`/`short_name` as before, and is also emitted as the `__SITE_TITLE__` define, which supplies the brand word the router appends to the document title as `"<doc> | <title>"`. It defaults to `"Patchwork"`.

  - `siteName` and the `__SITE_NAME__` define are removed. If you used `siteName` only for display, rename it to `title`; if you relied on it to namespace storage, see `storagePrefix`.
  - `setup({name})` is now `setup({title})`, and is only needed to override the build-time value.

- 98be594: Namespace IndexedDB and peer ids with a new build-time `storagePrefix` option.

  The tab and the shared automerge worker are separate bundles that must open the same databases. Both now read the name from one place, `@inkandswitch/patchwork-bootloader/storage`, resolved from the `__STORAGE_PREFIX__` define the vite plugin emits unconditionally.

  Previously each side resolved `__SITE_NAME__` itself with a different fallback — `"patchwork.inkandswitch.com"` in the worker, `"patchwork"` in the tab — so a site that never set `siteName` had its tab and worker on two different keyhive databases, and one that passed `setup({name})` split them the same way, since a runtime option never reaches the worker.

  - `storagePrefix` defaults to `"patchwork"` and is settable only in the build config. Sites sharing an origin must use distinct prefixes. It is deliberately not derived from any display name: changing it points a site at empty storage, so a rebrand must not be able to change it by accident.
  - Sites that relied on `siteName` to namespace their storage must now set `storagePrefix` explicitly to that same value to keep their existing databases.
  - `createRepo` in `@inkandswitch/patchwork` no longer takes a site name argument.

### Patch Changes

- Updated dependencies [98be594]
  - @inkandswitch/patchwork-bootloader@0.6.0

## 0.4.0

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

### Patch Changes

- Updated dependencies [776b9bb]
  - @inkandswitch/patchwork-plugins@1.2.0

## 0.3.3

### Patch Changes

- Updated dependencies [eed5a2c]
  - @inkandswitch/patchwork-providers@0.5.0
  - @inkandswitch/patchwork-elements@6.0.0
  - @inkandswitch/patchwork-bootloader@0.5.4

## 0.3.2

### Patch Changes

- 5fbc712: Prebundle development import-map dependencies so dynamically loaded packages share module singletons and receive Vite's CommonJS interop.

## 0.3.1

### Patch Changes

- 896fa22: Resolve built-in import-map packages through Vite during development so the site and dynamically loaded tools share module singletons.

## 0.3.0

### Minor Changes

- 9e6e0e0: Add a `createAccount` setup option, create required account subdocuments before exposing a fresh account, and stop exposing the account handle as `window.accountDocHandle`.

### Patch Changes

- Updated dependencies [9e6e0e0]
  - @inkandswitch/patchwork-plugins@1.1.0
  - @inkandswitch/patchwork-elements@5.0.0
  - @inkandswitch/patchwork-bootloader@0.5.3

## 0.2.1

### Patch Changes

- f00dcb8: Add `repository` metadata pointing at inkandswitch/patchwork-system, so npm links each package to its source directory and can attest provenance when published from CI.
- Updated dependencies [f00dcb8]
  - @inkandswitch/patchwork-bootloader@0.5.2
  - @inkandswitch/patchwork-filesystem@0.2.5
  - @inkandswitch/patchwork-elements@4.0.4
  - @inkandswitch/patchwork-plugins@1.0.3

## 0.2.0

### Minor Changes

- 2fffabe: `setup()` now uses `packageListURL` as given instead of letting `localStorage.systemPackageListURL` silently replace it. A site that wants a dev override resolves it itself and passes the result in:

  ```ts
  const packageListURL =
    new URLSearchParams(location.search).get("system-package-list") ||
    localStorage.getItem("systemPackageListURL") ||
    DEFAULT_PACKAGE_LIST;
  ```

  This keeps the precedence in one place — the site — so a site can add its own override sources without fighting the library for priority.

### Patch Changes

- 6be3922: Wait for configured modules to load before routing the root view so registered frame tools are available for the initial route.
- 77bd37c: Expose the account document handle as `window.accountDocHandle` alongside `window.patchwork.account`.
- 5f70c14: Add `repository` metadata pointing at inkandswitch/patchwork-next, so npm links each package to its source directory and can attest provenance when published from CI.
- Updated dependencies [5f70c14]
  - @inkandswitch/patchwork-bootloader@0.5.1
  - @inkandswitch/patchwork-filesystem@0.2.4
  - @inkandswitch/patchwork-elements@4.0.3
  - @inkandswitch/patchwork-plugins@1.0.2

## 0.1.0

### Minor Changes

- 0aa315d: Configure Subduction or Keyhive with exclusive `syncServers` configuration. `syncServers.keyhive` replaces the `keyhive` and `keyhiveSyncServer` site options and the runtime `setup({ keyhive })` option. Selecting a named ARK relay or providing a custom relay identity and URL enables Keyhive, and configured server URLs now control worker connections as well as connection hints.
- bd63259: New package: one import for a Patchwork site. It owns the boot sequence (`repo`, `router`, `loading`), the vite plugin (config, html, importmap, manifest, netlify, icons, service worker), the site-kit config helpers, and the ambient client types — all previously spread across the bootloader and each site's own `index.html`, `vite.config.ts`, and `public/` directory.

  A site is now a `package.json` dependency, a `vite.config.ts` with `patchwork({...})`, and a `main.ts` that imports `@inkandswitch/patchwork`.

### Patch Changes

- Updated dependencies [0aa315d]
- Updated dependencies [bd63259]
- Updated dependencies [bd63259]
- Updated dependencies [bd63259]
  - @inkandswitch/patchwork-bootloader@0.5.0
  - @inkandswitch/patchwork-elements@4.0.2
  - @inkandswitch/patchwork-filesystem@0.2.3
