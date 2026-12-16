// The automerge worker's node: the one sedimentree backend on the origin. It
// owns the IndexedDB database (automerge-repo 3 allows one live backend per
// database, so tabs can't each open it as they did on repo 2), the socket to
// the sync server and keyhive: every document is a keyhive document, stored
// and synced encrypted. Tabs reach it through a PortBackend (see serve.ts);
// the worker's own Repo, which answers the service worker's handoffs, sits on
// it directly.

import { Repo } from "@automerge/automerge-repo/slim";
import { idBytes } from "@automerge/automerge-repo/sedimentree";
import type { StorageAdapter } from "@automerge/automerge-repo-subduction";
import {
  DocKeyhive,
  KeyhiveBackend,
  type KeyhiveSession,
  type LocalKeyhive,
} from "@automerge/automerge-repo-keyhive";
import { IndexedDBStorageAdapter } from "@automerge/automerge-repo-subduction-storage-indexeddb";
import {
  ContactCard,
  DocumentId,
  GroupId,
  Identifier,
  Power,
} from "@keyhive/keyhive/slim";
import type { HiveMember, HivePower } from "@inkandswitch/patchwork-filesystem";
import type { DocKeyhiveCall } from "./protocol.js";
import {
  openPublicAccess,
  publicLevel,
  wantedPowers,
  type PublicGroups,
} from "./public-access.js";
import { SwitchableNetwork } from "./switchable-network.js";
import { serveClient, type HubHive } from "./serve.js";

const SEED_KEY = "signer/seed";

/**
 * @deprecated Keyhive comes from automerge-repo-keyhive now, with no ARK
 * generation to pick: unused.
 */
export type ArkVersion = "0.6" | "0.8";

export type SyncServerConfig = {
  url: string;
};

export type HubOptions = {
  syncServer: SyncServerConfig;
  /** The site's storage prefix: the worker's databases are named after it. */
  storagePrefix: string;
  log?: (...args: unknown[]) => void;
  /** Where to keep things instead of IndexedDB (tests). */
  stores?: {
    kv: StorageAdapter;
    documents: StorageAdapter;
  };
};

export type Hub = {
  /** What tabs and the worker's Repo store and sync through. */
  backend: KeyhiveBackend;
  /** The worker's own Repo. */
  repo: Repo;
  network: SwitchableNetwork;
  /** The hex verifying key the worker signs as, towards the sync server. */
  peerId: string;
  /** What tabs ask of keyhive. */
  hive: HubHive;
  /** Serve the tab on the other end of `port`; `onGone` once it's gone. */
  serve(port: MessagePort, onGone?: () => void): void;
  /** Store what's pending and stop. */
  close(): Promise<void>;
};

/** The worker's own small key-value store: its signer seed. */
export const hubDatabase = (storagePrefix: string) => `${storagePrefix}-hub`;
/**
 * The database the backend stores documents (encrypted) and keyhive's state
 * in. Not `<prefix>-documents`, which holds plaintext documents from before
 * keyhive that this backend can't read.
 */
export const documentsDatabase = (storagePrefix: string) =>
  `${storagePrefix}-keyhive`;

/** Wasm (automerge, subduction and keyhive) must be initialized first. */
export async function createHub({
  syncServer,
  storagePrefix,
  log = () => {},
  stores,
}: HubOptions): Promise<Hub> {
  const kv =
    stores?.kv ??
    new IndexedDBStorageAdapter({
      database: hubDatabase(storagePrefix),
    });
  const seed = await loadOrCreateSeed(kv);
  const network = new SwitchableNetwork(syncServer.url);
  // the seed signs for this device in keyhive and subduction alike, so it
  // stays the same peer it was before keyhive
  const backend = await KeyhiveBackend.load({
    signingKey: seed,
    storage:
      stores?.documents ??
      new IndexedDBStorageAdapter({
        database: documentsDatabase(storagePrefix),
      }),
    network: [network],
  });
  // keyhive lets the sync server sync a document only once it's granted
  // Relay on it, which the backend does on every document for each server
  // it's told of. This one's key comes from the dial.
  network.onServerPeer((serverPeerId) => {
    try {
      backend.addRelay(fromHex(serverPeerId));
      log("granting relay to the sync server", serverPeerId);
    } catch (error) {
      console.error("couldn't grant the sync server relay", error);
    }
  });

  // before the Repo: its first write to a public doc must find the keys
  const publicGroups = await openPublicAccess(backend, log);

  const peerId = toHex(backend.signer().verifyingKey());
  const hive = hubHive(backend.keyhive(), publicGroups);
  const repo = new Repo({ backend });
  log("hub ready as", peerId, `keyhive ${hive.id}`);

  return {
    backend,
    repo,
    network,
    peerId,
    hive,
    serve: (port, onGone) =>
      serveClient(port, {
        backend,
        peerId,
        hive,
        log,
        onGone,
        status: {
          peers: async () =>
            network.status === "connected" && network.serverPeerId
              ? [network.serverPeerId]
              : [],
          setOffline: (offline) => network.setOffline(offline),
          connected: () => network.status === "connected",
          subscribe: (listener) => {
            let last = network.status === "connected";
            return network.subscribe((s) => {
              if ((s === "connected") !== last)
                listener((last = s === "connected"));
            });
          },
        },
      }),
    async close() {
      await repo.shutdown();
      if ("close" in kv && typeof kv.close === "function") await kv.close();
    },
  };
}

/**
 * The seed this worker's signer (subduction's and keyhive's) is made from.
 * Kept so the device stays the same peer across restarts. Only the worker holding the automerge lock
 * runs this, so two can't race to make one.
 */
async function loadOrCreateSeed(kv: StorageAdapter): Promise<Uint8Array> {
  const [stored] = await kv.loadMany([SEED_KEY]);
  if (stored) return stored;
  const seed = crypto.getRandomValues(new Uint8Array(32));
  await kv.saveBatch([[SEED_KEY, seed]]);
  return seed;
}

/** This device's access, as keyhive in the worker knows it. */
function hubHive(local: LocalKeyhive, publicGroups: PublicGroups): HubHive {
  const id = local.id;
  const hiveId = id.toString();
  id.free();
  const power = async (documentId: Uint8Array) => {
    let doc: DocumentId;
    try {
      doc = new DocumentId(documentId);
    } catch {
      // not a keyhive document id (not an Ed25519 key): no access to give
      return undefined;
    }
    const self = local.id;
    const me = self.toIdentifier();
    try {
      return await local.accessForDoc(me, doc);
    } finally {
      self.free();
      me.free();
      doc.free();
    }
  };
  const has = async (
    documentId: Uint8Array,
    enough: (power: Power) => boolean
  ) => {
    const p = await power(documentId);
    if (!p) return false;
    try {
      return enough(p);
    } finally {
      p.free();
    }
  };
  return {
    id: hiveId,
    // keyhive's canRead, not this device's own power: the read key's holder
    // reads as the key's reader, and has only Relay as itself
    canRead: async (documentId) => {
      let doc: DocumentId;
      try {
        doc = new DocumentId(documentId);
      } catch {
        return false;
      }
      return withFreed(doc, (doc) =>
        local.queue.run(() => local.keyhive().canRead(doc))
      );
    },
    canWrite: (documentId) => has(documentId, (p) => p.isEditor),
    onChange: (listener) => local.onChange(listener),
    contactCard: async () => {
      const card = await local.contactCard();
      try {
        return card.toBytes();
      } finally {
        card.free();
      }
    },
    receiveContactCard: (bytes) =>
      withFreed(ContactCard.fromBytes(bytes), async (card) => {
        const id = await local.receiveContactCard(card);
        try {
          return id.toString();
        } finally {
          id.free();
        }
      }),
    // the backend's sessions are keyhive's
    docKeyhive: (session, call) =>
      answerDocKeyhive(local, publicGroups, session as KeyhiveSession, call),
  };
}

/**
 * Answer a tab's `handle.keyhive()` call with the worker's own: plain values
 * in, keyhive's objects for the call, plain values out, and every object
 * made here freed.
 */
async function answerDocKeyhive(
  local: LocalKeyhive,
  publicGroups: PublicGroups,
  session: KeyhiveSession,
  call: DocKeyhiveCall
): Promise<unknown> {
  const doc = new DocKeyhive(local, session.id, () => session);
  switch (call.method) {
    case "addMember":
      return withFreed(agent(call.id), (id) =>
        withFreed(toPower(call.power), (p) => doc.addMember(id, p))
      );
    case "addMemberFromContactCard":
      return withFreed(ContactCard.fromBytes(call.card), (card) =>
        withFreed(toPower(call.power), async (p) => {
          await doc.addMemberFromContactCard(card, p);
          return withFreed(card.individualId, (id) => id.toString());
        })
      );
    case "revokeMember":
      return withFreed(agent(call.id), (id) => doc.revokeMember(id));
    case "members":
      return peopleOf(local, publicGroups, session, doc);
    case "accessFor":
      return withFreed(agent(call.id), async (id) =>
        maybePowerName(await doc.accessFor(id))
      );
    case "myAccess": {
      const self = local.id;
      try {
        return await withFreed(self.toIdentifier(), async (id) =>
          maybePowerName(await doc.accessFor(id))
        );
      } finally {
        self.free();
      }
    }
    case "pendingCount":
      return doc.pendingCount;
    case "publicAccess":
      return publicLevel(
        publicGroups,
        await groupPowers(local, publicGroups, session)
      );
    case "setPublicAccess": {
      const want = wantedPowers(publicGroups, call.level);
      const had = await directMembers(local, session);
      for (const { id, power } of want) {
        const current = had.find((m) => m.id === id)?.power;
        if (current === power) continue;
        if (current) {
          await withFreed(agent(id), (who) => doc.revokeMember(who));
        }
        if (power) {
          await withFreed(agent(id), (who) =>
            withFreed(toPower(power), (p) => doc.addMember(who, p))
          );
        }
      }
      return;
    }
  }
}

/**
 * Everyone with access to `session`'s document, directly or through groups,
 * leaving out the public groups and whoever reaches it only through them:
 * every Patchwork device holds the keys. Through a group, a member's power
 * is the lesser of the group's and theirs in it.
 */
async function peopleOf(
  local: LocalKeyhive,
  publicGroups: PublicGroups,
  session: KeyhiveSession,
  doc: DocKeyhive
): Promise<HiveMember[]> {
  const isPublic = new Set(Object.values(publicGroups));
  const direct = (await directMembers(local, session)).filter(
    (m) => !isPublic.has(m.id)
  );
  // a device that reaches the document through a key doesn't hold it
  if (direct.length === 0) {
    return (await membersOf(doc)).filter((m) => !isPublic.has(m.id));
  }
  const best = new Map<string, HivePower>();
  const offer = (id: string, power: HivePower) => {
    const had = best.get(id);
    if (!had || POWERS.indexOf(power) > POWERS.indexOf(had))
      best.set(id, power);
  };
  await local.queue.run(async () => {
    const keyhive = local.keyhive();
    for (const member of direct) {
      const group = await withFreed(
        new GroupId(fromHex(member.id.replace(/^0x/, ""))),
        (id) => keyhive.getGroup(id)
      );
      if (!group) {
        offer(member.id, member.power);
        continue;
      }
      try {
        for (const { id, power } of memberships(
          await group.transitiveMembers()
        )) {
          offer(id, lesser(power, member.power));
        }
      } finally {
        group.free();
      }
    }
  });
  return [...best].map(([id, power]) => ({ id, power }));
}

const lesser = (a: HivePower, b: HivePower) =>
  POWERS.indexOf(a) < POWERS.indexOf(b) ? a : b;

/** Everyone with access to `doc`, directly or through groups. */
async function membersOf(doc: DocKeyhive): Promise<HiveMember[]> {
  return memberships(await doc.members());
}

/** Keyhive's memberships as plain values, each freed. */
function memberships(
  members: Awaited<ReturnType<DocKeyhive["members"]>>
): HiveMember[] {
  return members.map((membership): HiveMember => {
    const who = membership.who;
    const id = who.id;
    const can = membership.can;
    try {
      return { id: id.toString(), power: powerName(can) };
    } finally {
      for (const object of [can, id, who, membership]) object.free();
    }
  });
}

/**
 * What each public group may do with `session`'s document, directly or
 * through groups. Asked of keyhive, not the document, which a device that
 * reaches it through a key doesn't hold.
 */
function groupPowers(
  local: LocalKeyhive,
  publicGroups: PublicGroups,
  session: KeyhiveSession
): Promise<HiveMember[]> {
  return local.queue.run(async () => {
    const keyhive = local.keyhive();
    const out: HiveMember[] = [];
    await withFreed(new DocumentId(idBytes(session.id)), async (doc) => {
      for (const id of Object.values(publicGroups)) {
        const power = await withFreed(agent(id), (who) =>
          keyhive.accessForDoc(who, doc)
        );
        const name = maybePowerName(power);
        if (name) out.push({ id, power: name });
      }
    });
    return out;
  });
}

/**
 * Who `session`'s document names as members itself: the public groups are
 * there when it's public, which `members()` (transitive) doesn't say.
 */
function directMembers(
  local: LocalKeyhive,
  session: KeyhiveSession
): Promise<HiveMember[]> {
  return local.queue.run(async () => {
    const keyhive = local.keyhive();
    const id = new DocumentId(idBytes(session.id));
    try {
      const document = await keyhive.getDocument(id);
      if (!document) return [];
      try {
        const members = await document.members();
        return members.map(({ who, can }) => {
          try {
            return { id: who.toString(), power: powerName(can) };
          } finally {
            who.free();
            can.free();
          }
        });
      } finally {
        document.free();
      }
    } finally {
      id.free();
    }
  });
}

/** `f(object)`, then free `object`. */
async function withFreed<T extends { free(): void }, R>(
  object: T,
  f: (object: T) => R | Promise<R>
): Promise<R> {
  try {
    return await f(object);
  } finally {
    object.free();
  }
}

/** A keyhive id as keyhive writes it (`0x` and hex), or bare hex. */
const agent = (id: string) => new Identifier(fromHex(id.replace(/^0x/, "")));

const POWERS: readonly HivePower[] = ["relay", "read", "edit", "admin"];

function toPower(name: HivePower): Power {
  if (!POWERS.includes(name)) throw new Error(`no such power: ${name}`);
  return Power.fromString(name);
}

/** Keyhive writes "Read" and so on. */
function powerName(power: Power): HivePower {
  const name = power.toString().toLowerCase() as HivePower;
  if (!POWERS.includes(name)) throw new Error(`unknown power: ${name}`);
  return name;
}

function maybePowerName(power: Power | undefined): HivePower | undefined {
  if (!power) return undefined;
  try {
    return powerName(power);
  } finally {
    power.free();
  }
}

const toHex = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

function fromHex(hex: string): Uint8Array {
  if (!/^(?:[0-9a-f]{2})*$/i.test(hex)) throw new Error(`not hex: ${hex}`);
  return Uint8Array.from(hex.match(/../g) ?? [], (pair) => parseInt(pair, 16));
}
