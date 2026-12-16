---
"@inkandswitch/edge-handles": patch
"@inkandswitch/patchwork": minor
"@inkandswitch/patchwork-bootloader": patch
"@inkandswitch/patchwork-e2e": patch
"@inkandswitch/patchwork-elements": patch
"@inkandswitch/patchwork-filesystem": patch
"@inkandswitch/patchwork-plugins": patch
"@inkandswitch/patchwork-providers": patch
"@inkandswitch/patchwork-providers-react": patch
"@inkandswitch/patchwork-providers-solid": patch
---

Patchwork moves from automerge-repo 3.0.0-experimental.5 to the 3.0.0-rc.1 release candidate. `@automerge/automerge-repo`, `-subduction`, `-subduction-network-websocket`, `-subduction-storage-indexeddb`, `-react-hooks` and `@automerge/react` are pinned to 3.0.0-rc.1, and `@automerge/subduction` to 0.29.0-automerge-repo-niceties.1, the version automerge-repo-subduction 3.0.0-rc.1 depends on. `@automerge/automerge` stays at 3.5.0.

`@inkandswitch/patchwork` no longer patches `@automerge/automerge-repo-subduction`. The `patches()` vite plugin is removed, from the `@inkandswitch/patchwork/vite` exports, the plugins `patchwork()` returns, and the worker bundle's plugins, along with the `.patch` the package shipped in `dist/patches/`. On experimental.5 the patch fixed a race: a change stored while its document's first sync round was in flight never reached the server. rc.1 runs sync rounds in the native Subduction engine and doesn't have this race. A change made right after `create()` reached a fresh peer through the staging server in 20 of 20 trials on rc.1, against 10 of 20 on unpatched experimental.5. A site that listed `patches()` in its own vite config should drop it.

The bootloader follows rc.1's renames: the worker's backend is built from `StorageAdapter` / `IndexedDBStorageAdapter` and a `NetworkAdapter` around `WebSocketNetworkAdapter`, which `start`s on the `NetworkAdapterHost` the backend hands it. While the worker is set offline, its network status is `"closed"`, not `"disconnected"`. `remote-heads` events name the peer as a plain `PeerId` string, so `watchServerHeads` reports `peerId` from it directly.

The tab ↔ automerge worker protocol changes with it. rc.1 sessions have no `markReady()`, so the `markReady` message is gone. Ephemeral messages are published as already-encoded bytes (`{ op: "publishEphemeral", session, bytes }`, not `message: EphemeralEnvelope`), because rc.1's ephemeral extension encodes the envelope itself. A tab and a worker from different builds don't exchange ephemeral messages until the worker is replaced by the new build.

`@inkandswitch/patchwork-e2e` depends on `@playwright/test` 1.64.1, to match the `playwright-driver` in nixpkgs 26.11.
