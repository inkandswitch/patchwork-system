---
"@inkandswitch/edge-handles": patch
"@inkandswitch/patchwork": minor
"@inkandswitch/patchwork-bootloader": minor
"@inkandswitch/patchwork-e2e": patch
"@inkandswitch/patchwork-elements": minor
"@inkandswitch/patchwork-filesystem": minor
"@inkandswitch/patchwork-plugins": minor
"@inkandswitch/patchwork-providers": minor
"@inkandswitch/patchwork-providers-react": patch
"@inkandswitch/patchwork-providers-solid": patch
---

Patchwork runs on automerge-repo 3 and keyhive. `@automerge/automerge-repo`, `-subduction`, `-subduction-network-websocket`, `-subduction-storage-indexeddb`, `-react-hooks` and `@automerge/react` are pinned to 3.0.0-rc.1, `@automerge/automerge-repo-keyhive` to 0.9.1-keyhive.1, `@keyhive/keyhive` to 0.11.0, `@automerge/subduction` to 0.29.0-automerge-repo-niceties.1 and `@automerge/automerge` stays at 3.5.0. automerge-repo 2's network, storage and `vanillajs` packages, `@automerge/automerge-subduction` and the `@chee/*` fork are gone.

**One node per origin.** automerge-repo 3 allows one live backend per IndexedDB database, so the automerge SharedWorker holds the origin's one backend, its IndexedDB and its socket to the sync server. Each tab's `Repo` runs on a `PortBackend` that forwards to the worker over a MessagePort and carries on with each replacement worker. Tabs load only automerge's wasm. Documents are stored in new databases (`<prefix>-documents`, `<prefix>-keyhive-documents`, `<prefix>-hub`); nothing is migrated from automerge-repo 2's.

**Keyhive.** A site built with `keyhive` runs automerge-repo-keyhive's `KeyhiveBackend` in the worker. It encrypts what it stores and syncs, grants the sync server Relay on every document this device can reach (the server's identity comes from its contact card at `/keyhive/contact-card`), and mints every new document's id. Tabs reach it through a `PatchworkHive`, which `@inkandswitch/patchwork-filesystem` exports along with `KeyhivePower`. It is `window.hive`, `patchwork.hive`, `ToolElement.hive` and `<patchwork-view>`'s `hive`, and every call goes to the worker: `id`, `contactCard()`, `canRead(url)`, `access(url)`, `members(url)`, `addMember(url, contactCard, power)`, `revokeMember(url, id)` and `onChange(listener)`. Identities are hex verifying keys.

"Anyone with the link" is keyhive's published keys: `hive.publish(url)` returns a key that gives whoever holds it read access, `hive.importPublishedKey(key)` reads with one (the worker keeps it and imports it again on every start), and `hive.unpublish(url, key)` withdraws it. Views gate on `canRead`, which counts imported keys. This replaces ARK 0.8's public reader.

**Removed**

- bootloader: the `./signer`, `./keyhive-sync-server`, `./public-pair`, `./public-reader` and `./public-reader-worker` entry points, `connectClassicSync` (automerge-repo 3 has no classic sync), and `storage.ts`'s `keyhiveStorageName`, `keyhiveStorageVersion` and `publicReaderStorageName`. `ArkVersion` is exported from `@inkandswitch/patchwork-bootloader` instead, deprecated.
- patchwork: the `@ark-0.6/*` stack and the `ark`, `arkAliases` and `arkStack` vite plugin exports (sites on an ARK 0.6 server can't run automerge-repo 3), the `patches()` plugin and the automerge-repo source patch it applied, and `BootProgress.publicReader`. `keyhive.ark` and `keyhive.useIdFactory` are accepted and ignored.
- elements: `setPublicAccess`, `publicAccessChanged` and `PublicAccess`. `hasActiveAccess(hive, url)` takes a `PatchworkHive`.
- filesystem and plugins: the `hive` argument of `createDocOfDatatype2` and `resolveAccountHandle`, since the server is granted Relay by the backend rather than per document.
- bootloader: `@automerge/automerge-repo-keyhive` from the importmap. Only the automerge worker loads it, so tabs no longer download its shared chunk, and the worker's copy leaves out `initKeyhiveWasm` and the base64 keyhive wasm that comes with it. A tool that imports it bundles its own copy; reach keyhive through `PatchworkHive` instead. `@keyhive/keyhive` is still shared.

**Changed**

- `window.repo` is an automerge-repo 3 `Repo`. `create()`, `import()` and `clone()` return promises, `handle.change()` resolves once the change is stored, `handle.doc()` may be `undefined` for a sub-handle, and `whenReady()` is gone.
- bootloader exports `PortBackend` (with `hive()` and `onHiveChange()`) and `connectToAutomergeWorker(backend)`.
- `watchDocument(source, url, onChange)` takes `{ repo, backend? }`. `watchServerHeads(backend, documentId, onHeads)` reports a document's heads at the sync server without loading it.
- `isKeyhiveDoc(url)` is only meaningful next to a keyhive: automerge-repo 3 mints 32-byte ids without one too.
- A view that's waiting for a keyhive document's content follows `repo.query()` rather than `findWithProgress()`, and recognises automerge-repo 3's "Invalid Automerge URL" and "Invalid DocumentUrl" errors as broken links.

**Providers.** `OverlayRepo.create()` (and `RepoLike.create()`) returns `Promise<DocHandle>`; `create2()` is gone, use `await create()`. `OverlayRepo` has `query(id)`, which `RepoLike` now requires, and `findWithProgress()` is deprecated. Overlay handles drop `getRemoteHeads()` and `isCaughtUpWith()`, `getSyncInfo()` takes a `PeerId`, and `hasHeads()` replaces `containsHeads()`. A real handle's `equals(overlay)` throws in automerge-repo 3.0.0-rc.1, since it reads a private field an overlay doesn't have; `overlay.equals(handle)` works.

**Edge handles** await `repo.create()` and no longer call `whenReady()`. **e2e** helpers await `repo.create()` and `handle.change()`, and it depends on `@playwright/test` 1.64.1, to match nixpkgs 26.11's `playwright-driver`.
