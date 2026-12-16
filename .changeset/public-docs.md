---
"@inkandswitch/patchwork-bootloader": patch
"@inkandswitch/patchwork-filesystem": patch
---

Public documents are back, on keyhive 0.11's published keys, the same way pushwork's `subduction-keyhive-eoy-2026` branch does it. Each key belongs to an Anyone group. A document is public once that group is one of its members, and whoever imported the key gets what the key gives on it. The bootloader ships two keys (`hub/public-keys.ts`):

- A read key: pushwork's `patchwork` app key. A repo pushwork makes public to Patchwork opens here, and a document made readable here opens in pushwork.
- An edit key, which pushwork doesn't ship yet.

Each key was made by an identity that existed only to make it, so neither can be withdrawn: a key is replaced by rotating to a new one.

The automerge worker imports both keys on every start, because keyhive's archive doesn't keep them. `hive.canRead` now asks keyhive's `canRead`, which counts the read key. A holder of the edit key has Edit as itself, so `canWrite` counts that key too. The worker sends the groups' keyhive ops to every peer, as pushwork does, so a sync server learns that a device imported a key. Before its first write to a document that the edit group has Edit on, the worker joins the document's encryption group (`addSelfTo`). Without that, keyhive can't encrypt the write and it waits forever.

A tab's `handle.keyhive()` gains `publicAccess()` and `setPublicAccess(level)`, where `level` is `"none"`, `"read"` or `"edit"` (`HivePublicAccess` in `@inkandswitch/patchwork-filesystem`). An editable document is readable with the read key as well, so pushwork can read it. `members()` leaves out the public groups and anyone who reaches the document only through them, since every Patchwork device holds the keys. A member reached through a group gets the lesser of the group's power and their own power in the group.
