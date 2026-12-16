---
"@inkandswitch/patchwork-bootloader": minor
"@inkandswitch/patchwork": patch
"@inkandswitch/patchwork-plugins": patch
"@inkandswitch/patchwork-elements": patch
---

Keyhive is back, on automerge-repo 3. The automerge worker's backend is `KeyhiveBackend` from `@automerge/automerge-repo-keyhive` 0.9.1-keyhive.1. It wraps the worker's `SubductionBackend`, so every document is a keyhive document, stored and synced encrypted. The bootloader depends on `@automerge/automerge-repo-keyhive` 0.9.1-keyhive.1 and `@keyhive/keyhive` 0.11.0, which match the automerge-repo 3.0.0-rc.1 and `@automerge/subduction` 0.29.0-automerge-repo-niceties.1 pins already in place. Builds emit `keyhive.wasm` again (`KEYHIVE_WASM` in `./emitted`), and the worker loads it alongside automerge's and subduction's.

The worker keeps the signer seed it already had and signs with it in keyhive too, so a device stays the same peer. Documents and keyhive's state live in a new database, `<prefix>-keyhive`. The plaintext documents in `<prefix>-documents` aren't read: `KeyhiveBackend` can't decrypt them, and it mints its own document ids, so `create()` with a `documentId` is refused. Once the dial authenticates the sync server, the worker grants it Relay on every document. `serverPeers()` reports that server while connected, because `KeyhiveBackend` doesn't expose the subduction instance.

The keyhive API that was kept inert works again:

- bootloader: the worker's `info()` reports `hive: { id }` (keyhive's `0x…` id), it answers `hive` `canRead`/`canWrite`/`contactCard` calls, and `PortBackend.onHiveChange` fires when keyhive learns something (a new `hive-change` message).
- patchwork: `setup()` sets `window.hive` and `Patchwork.hive`, and passes the hive to `<patchwork-view>`. A site that brings its own `repo` can pass `hive` as well.
- elements: legacy-mode tools find it as `element.hive`. `hasActiveAccess` is no longer deprecated. Views still don't check access before they mount.
- plugins: `PatchworkHive` and `ToolElement.hive` are no longer deprecated. `isKeyhiveDoc(url)` is true again for 32-byte ids that aren't zero-padded repo 2 ids.

Tabs can share documents. A tab's handles have `handle.keyhive()` (a `PatchworkDocHive`), which the worker answers with its own `handle.keyhive()` for the document. It has `addMember`, `addMemberFromContactCard`, `revokeMember`, `members`, `accessFor`, `myAccess` and `pendingCount`, and takes and returns plain values instead of keyhive's wasm objects. Agents are keyhive ids (`0x…`), powers are `"relay"`, `"read"`, `"edit"` or `"admin"`, and contact cards are bytes. `addMemberFromContactCard` returns the card owner's id. `hive.contactCard()` gives this device's card, with a new prekey, for someone else to add. `hive.receiveContactCard(card)` takes in someone's card without granting anything and returns their id; keyhive keeps them across restarts, so `addMember(id, power)` works for them on any later document. `docHive(handle)` from plugins returns `handle.keyhive()` without a cast, or `undefined` on a Repo without keyhive. `PatchworkHive` gains required `contactCard()` and `receiveContactCard()`, so a site that passes its own `hive` must provide one. Internally, `PortBackend` declares a `portKeyhive` extension and the protocol gains a `docKeyhive` call.

The `keyhive` site option, `PatchworkKeyhiveOptions` and `ArkVersion` stay deprecated and ignored: every site runs on keyhive now.
