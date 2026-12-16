// The automerge worker's node: the one sedimentree backend on the origin. It
// owns the IndexedDB database (automerge-repo 3 allows one live backend per
// database, so tabs can't each open it as they did on repo 2) and the socket
// to the sync server. Tabs reach it through a PortBackend (see serve.ts); the
// worker's own Repo, which answers the service worker's handoffs, sits on it
// directly. On a keyhive site it's a KeyhiveBackend, which encrypts what an
// inner SubductionBackend stores and syncs (see keyhive.ts).

import { Repo } from "@automerge/automerge-repo/slim";
import type { SedimentreeBackend } from "@automerge/automerge-repo/sedimentree";
import {
  SubductionBackend,
  type StorageAdapter,
} from "@automerge/automerge-repo-subduction";
import { IndexedDBStorageAdapter } from "@automerge/automerge-repo-subduction-storage-indexeddb";
import { SwitchableNetwork } from "./switchable-network.js";
import { createMemorySigner } from "@automerge/subduction/slim";
import type { PatchworkHive } from "@inkandswitch/patchwork-filesystem";
import { loadKeyhiveBackend } from "./keyhive.js";
import { serveClient } from "./serve.js";

const SEED_KEY = "signer/seed";

/**
 * @deprecated There is one keyhive stack, automerge-repo-keyhive on
 * automerge-repo 3.
 */
export type ArkVersion = "0.6" | "0.8";

export type SyncServerConfig = {
  url: string;
  /** Encrypt with keyhive, and grant the server Relay on every document. */
  keyhive?: boolean;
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
  backend: SedimentreeBackend;
  /** The worker's own Repo. */
  repo: Repo;
  network: SwitchableNetwork;
  /** The hex verifying key the worker signs as, towards the sync server. */
  peerId: string;
  /** This device's keyhive, on a keyhive site. */
  hive?: PatchworkHive;
  /** Serve the tab on the other end of `port`; `onGone` once it's gone. */
  serve(port: MessagePort, onGone?: () => void): void;
  /** Store what's pending and stop. */
  close(): Promise<void>;
};

/**
 * The worker's own small key-value store: its signer seed, and on a keyhive
 * site the server's contact card and the published keys imported here.
 */
export const hubDatabase = (storagePrefix: string) => `${storagePrefix}-hub`;
/**
 * The database the backend stores documents in. A keyhive site's holds
 * ciphertext and keyhive's own state, so it's a database of its own: turning
 * keyhive on or off doesn't read one as the other.
 */
export const documentsDatabase = (storagePrefix: string, keyhive = false) =>
  `${storagePrefix}-${keyhive ? "keyhive-documents" : "documents"}`;

/** Wasm (automerge, subduction and on a keyhive site keyhive) must be initialized first. */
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
  const network = new SwitchableNetwork(syncServer.url);
  const storage =
    stores?.documents ??
    new IndexedDBStorageAdapter({
      database: documentsDatabase(storagePrefix, syncServer.keyhive),
    });
  const node = syncServer.keyhive
    ? await keyhiveNode({ storage, kv, network, syncServerUrl: syncServer.url, log })
    : await subductionNode({ storage, kv, network });
  const { backend, peerId, hive } = node;

  const repo = new Repo({ backend });
  log("hub ready as", peerId);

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
          peers: node.serverPeers,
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

type Node = {
  backend: SedimentreeBackend;
  peerId: string;
  hive?: PatchworkHive;
  /** The peers the worker is connected to (the sync server), hex. */
  serverPeers(): Promise<string[]>;
};

type NodeOptions = {
  storage: StorageAdapter;
  kv: StorageAdapter;
  network: SwitchableNetwork;
};

async function subductionNode({ storage, kv, network }: NodeOptions): Promise<Node> {
  const backend = new SubductionBackend({
    signer: createMemorySigner(await loadOrCreateSeed(kv)),
    storage,
    network: [network],
  });
  return {
    backend,
    peerId: backend.peerId,
    serverPeers: () => backend.subduction.getConnectedPeerIds(),
  };
}

// keyhive keeps its own signing key in `storage`, and the server is the peer
// whose card it was given
async function keyhiveNode(
  options: NodeOptions & {
    syncServerUrl: string;
    log: (...args: unknown[]) => void;
  }
): Promise<Node> {
  const { backend, hive, server } = await loadKeyhiveBackend(options);
  return {
    backend,
    peerId: hive.id,
    hive,
    serverPeers: async () =>
      options.network.status === "connected" ? [server] : [],
  };
}

/**
 * The seed this worker's subduction signer is made from. Kept so the device
 * stays the same peer across restarts. Only the worker holding the automerge lock
 * runs this, so two can't race to make one.
 */
async function loadOrCreateSeed(
  kv: StorageAdapter
): Promise<Uint8Array> {
  const [stored] = await kv.loadMany([SEED_KEY]);
  if (stored) return stored;
  const seed = crypto.getRandomValues(new Uint8Array(32));
  await kv.saveBatch([[SEED_KEY, seed]]);
  return seed;
}
