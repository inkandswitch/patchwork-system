// Public docs, with the keys in public-keys.ts. The worker imports both keys
// on every start (keyhive's archive doesn't keep them). After that keyhive
// counts a public doc as readable, or writable, by this device on its own:
// `canRead` and decryption go through the read key, and an edit key's holder
// gets Edit as itself.
//
// Two things keyhive leaves to its caller, as pushwork found:
//
// - A server only learns that this device imported a key from the key's
//   Anyone group's ops, and it isn't in Anyone, so keyhive wouldn't pick
//   them for it. They go to every peer. They're as public as the keys.
// - An edit key's holder writes to a doc no member added it to the keys of.
//   It adds itself to the doc's encryption group (`addSelfTo`) before its
//   first write there, or the write waits forever.

import {
  idBytes,
  type SedimentreeId,
} from "@automerge/automerge-repo/sedimentree";
import type {
  KeyhiveBackend,
  LocalKeyhive,
} from "@automerge/automerge-repo-keyhive";
import {
  DocumentId,
  Identifier,
  Power,
  PublishedKey,
} from "@keyhive/keyhive/slim";
import type { HivePublicAccess } from "@inkandswitch/patchwork-filesystem";
import { PUBLIC_EDIT_KEY, PUBLIC_READ_KEY } from "./public-keys.js";

/** The keys' Anyone groups, as keyhive writes ids (`0x…`). */
export type PublicGroups = {
  /** Readable by whoever has the read key: pushwork's too. */
  read?: string;
  /** Editable by whoever has the edit key. */
  edit?: string;
};

/**
 * Import the keys into the backend's keyhive, and set the backend up to sync
 * and write public docs. A key that won't import is logged and left out: its
 * docs are then as private as any other here.
 */
export async function openPublicAccess(
  backend: KeyhiveBackend,
  log: (...args: unknown[]) => void = () => {}
): Promise<PublicGroups> {
  const local = backend.keyhive();
  const groups: PublicGroups = {};
  const anyones: Uint8Array[] = [];
  await local.queue.run(async () => {
    for (const [level, text] of [
      ["read", PUBLIC_READ_KEY],
      ["edit", PUBLIC_EDIT_KEY],
    ] as const) {
      let key: PublishedKey | undefined;
      try {
        key = PublishedKey.fromBytes(fromBase64(text));
        await local.keyhive().importPublishedKey(key);
        const anyone = key.resource;
        groups[level] = anyone.toString();
        anyones.push(anyone.toBytes());
        anyone.free();
      } catch (error) {
        console.error(`couldn't import the public ${level} key`, error);
      } finally {
        key?.free();
      }
    }
  });
  log("public groups", groups);
  sendAnyoneEvents(local, anyones);
  joinBeforeWriting(backend, local, groups);
  return groups;
}

/**
 * Add the Anyone groups' events to what keyhive sends each peer. The backend
 * hands Subduction `local.access()`, which is one object, and Subduction looks
 * its methods up on every call, so this changes it in place.
 */
function sendAnyoneEvents(local: LocalKeyhive, anyones: Uint8Array[]) {
  if (anyones.length === 0) return;
  const access = local.access();
  const eventsFor = access.eventsForAgent.bind(access);
  access.eventsForAgent = async (id) => {
    const events = await eventsFor(id);
    const seen = new Set([...events.keys()].map(toHex));
    for (const anyone of anyones) {
      for (const [hash, event] of await eventsFor(anyone)) {
        const key = toHex(hash);
        if (seen.has(key)) continue;
        seen.add(key);
        events.set(hash, event);
      }
    }
    return events;
  };
}

/**
 * Before the first write this worker makes to a doc the edit group has Edit
 * on, join that doc's encryption group. `addSelfTo` is false, and changes
 * nothing, for a device that's in it already.
 */
function joinBeforeWriting(
  backend: KeyhiveBackend,
  local: LocalKeyhive,
  groups: PublicGroups
) {
  const edit = groups.edit;
  if (!edit) return;
  const checked = new Map<SedimentreeId, Promise<void>>();
  const join = (id: SedimentreeId) =>
    local.queue.run(async () => {
      const keyhive = local.keyhive();
      const doc = new DocumentId(idBytes(id));
      const anyone = toIdentifier(edit);
      try {
        const power = await keyhive.accessForDoc(anyone, doc);
        const editable = power?.atLeast(Power.edit()) ?? false;
        power?.free();
        if (!editable || !(await keyhive.canRead(doc))) return;
        if (await keyhive.addSelfTo(doc)) local.onLocalChange?.();
      } finally {
        anyone.free();
        doc.free();
      }
    });
  const store = backend.store.bind(backend);
  backend.store = (id, batch) => {
    let joined = checked.get(id);
    if (!joined) {
      joined = join(id).catch((error) =>
        console.error("couldn't join a public doc's keys", id, error)
      );
      checked.set(id, joined);
    }
    return joined.then(() => store(id, batch));
  };
}

/** What `groups` give everyone, from each group's power on a doc. */
export function publicLevel(
  groups: PublicGroups,
  members: readonly { id: string; power: string }[]
): HivePublicAccess {
  const power = (id?: string) =>
    id ? members.find((m) => m.id === id)?.power : undefined;
  const edit = power(groups.edit);
  if (edit === "edit" || edit === "admin") return "edit";
  if (power(groups.read) || edit) return "read";
  return "none";
}

/**
 * The power each group should have on a doc for `level`. An editable doc is
 * readable with the read key as well, so pushwork reads it too.
 */
export function wantedPowers(
  groups: PublicGroups,
  level: HivePublicAccess
): { id: string; power: "read" | "edit" | undefined }[] {
  if (!["none", "read", "edit"].includes(level)) {
    throw new Error(`no such public access: ${level}`);
  }
  const out: { id: string; power: "read" | "edit" | undefined }[] = [];
  if (groups.read) {
    out.push({ id: groups.read, power: level === "none" ? undefined : "read" });
  } else if (level === "read") {
    throw new Error("this worker has no public read key");
  }
  if (groups.edit) {
    out.push({ id: groups.edit, power: level === "edit" ? "edit" : undefined });
  } else if (level === "edit") {
    throw new Error("this worker has no public edit key");
  }
  return out;
}

const toIdentifier = (id: string) =>
  new Identifier(fromHex(id.replace(/^0x/, "")));

const toHex = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

function fromHex(hex: string): Uint8Array {
  return Uint8Array.from(hex.match(/../g) ?? [], (pair) => parseInt(pair, 16));
}

function fromBase64(text: string): Uint8Array {
  return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
}
