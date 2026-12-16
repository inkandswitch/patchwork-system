// The automerge worker's keyhive, on a site built with `keyhive`: the
// KeyhiveBackend that encrypts what the hub's SubductionBackend stores and
// syncs, and the PatchworkHive tabs reach it through (see serve.ts).

import {
  parseAutomergeUrl,
  type AutomergeUrl,
} from "@automerge/automerge-repo/slim";
import {
  idBytes,
  sedimentreeId,
} from "@automerge/automerge-repo/sedimentree";
import type {
  NetworkAdapter,
  StorageAdapter,
} from "@automerge/automerge-repo-subduction";
import type { KeyhiveBackend } from "@automerge/automerge-repo-keyhive";
import type {
  KeyhivePower,
  PatchworkHive,
} from "@inkandswitch/patchwork-filesystem";
import type { Keyhive } from "@keyhive/keyhive/slim";

/** Where the worker's own store keeps the server's card and imported keys. */
const SERVER_CARD_KEY = "keyhive/sync-server-contact-card/";
const PUBLISHED_KEY_PREFIX = "keyhive/published-key/";

/** keyhive's wasm must be initialized first (see wasm.ts). */
export async function loadKeyhiveBackend({
  storage,
  kv,
  network,
  syncServerUrl,
  log,
}: {
  storage: StorageAdapter;
  kv: StorageAdapter;
  network: NetworkAdapter;
  syncServerUrl: string;
  log: (...args: unknown[]) => void;
}): Promise<{ backend: KeyhiveBackend; hive: HubHive; server: string }> {
  // Destructured from the import itself, so the bundler can drop what this
  // doesn't use: automerge-repo-keyhive's `initKeyhiveWasm` comes with
  // keyhive's whole wasm as base64, and wasm.ts starts keyhive from the
  // emitted file instead.
  const { KeyhiveBackend } = await import("@automerge/automerge-repo-keyhive");
  const k = await import("@keyhive/keyhive/slim");
  const card = k.ContactCard.fromBytes(
    await loadServerContactCard(syncServerUrl, kv)
  );
  // The server's keyhive identity and its subduction peer id are the same
  // key, so it can be granted Relay before it's connected.
  const server = card.id.toBytes();
  const backend = await KeyhiveBackend.load({
    storage,
    network: [network],
    relays: [server],
  });
  const local = backend.keyhive();
  // Relay is granted "once keyhive knows the server": this is how it does.
  await local.receiveContactCard(card);
  const hive = new HubHive(backend, kv, k);
  await hive.importSavedKeys(log);
  log("keyhive ready as", hive.id);
  return { backend, hive, server: toHex(server) };
}

type KeyhiveModule = typeof import("@keyhive/keyhive/slim");

/**
 * The worker's {@link PatchworkHive}, on its KeyhiveBackend. Every call that
 * reaches keyhive's state runs in LocalKeyhive's queue, as automerge-repo-keyhive's
 * own do, and a change is persisted and synced before its call resolves.
 */
export class HubHive implements PatchworkHive {
  readonly id: string;
  readonly #backend: KeyhiveBackend;
  readonly #kv: StorageAdapter;
  readonly #k: KeyhiveModule;
  readonly #listeners = new Set<() => void>();

  constructor(backend: KeyhiveBackend, kv: StorageAdapter, k: KeyhiveModule) {
    this.#backend = backend;
    this.#kv = kv;
    this.#k = k;
    this.id = toHex(backend.keyhive().id.toBytes());
    backend.keyhive().onChange(() => this.#notify());
  }

  async contactCard(): Promise<Uint8Array> {
    return (await this.#backend.keyhive().contactCard()).toBytes();
  }

  canRead(url: AutomergeUrl): Promise<boolean> {
    return this.#read((keyhive) => keyhive.canRead(this.#documentId(url)));
  }

  async access(url: AutomergeUrl): Promise<KeyhivePower | undefined> {
    const local = this.#backend.keyhive();
    const me = new this.#k.Identifier(local.id.toBytes());
    const power = await local.accessForDoc(me, this.#documentId(url));
    return power && powerName(power.toString());
  }

  async members(
    url: AutomergeUrl
  ): Promise<{ id: string; power: KeyhivePower }[]> {
    const members = await this.#backend
      .keyhive()
      .docMemberCapabilities(this.#documentId(url));
    return members.map(({ who, can }) => ({
      id: toHex(who.id.toBytes()),
      power: powerName(can.toString()),
    }));
  }

  async addMember(
    url: AutomergeUrl,
    contactCard: Uint8Array,
    power: KeyhivePower
  ): Promise<void> {
    const local = this.#backend.keyhive();
    const card = this.#k.ContactCard.fromBytes(contactCard);
    await local.receiveContactCard(card);
    await local.addMember(card.id, this.#membered(url), this.#power(power));
    this.#notify();
  }

  async revokeMember(url: AutomergeUrl, id: string): Promise<void> {
    await this.#backend
      .keyhive()
      .revokeMember(new this.#k.Identifier(fromHex(id)), true, this.#membered(url));
    this.#notify();
  }

  async publish(url: AutomergeUrl): Promise<Uint8Array> {
    const key = await this.#change((keyhive) =>
      keyhive.publish(this.#membered(url))
    );
    return key.toBytes();
  }

  async unpublish(url: AutomergeUrl, key: Uint8Array): Promise<void> {
    const { id } = this.#k.PublishedKey.fromBytes(key);
    await this.#change((keyhive) => keyhive.unpublish(this.#membered(url), id));
    await this.#kv.removeBatch([PUBLISHED_KEY_PREFIX + toHex(id.toBytes())]);
  }

  /**
   * Keeps `key` in the worker's store as well: keyhive's archive doesn't hold
   * the reader's secret, so it's imported again on every start.
   */
  async importPublishedKey(key: Uint8Array): Promise<void> {
    const published = this.#k.PublishedKey.fromBytes(key);
    await this.#change((keyhive) => keyhive.importPublishedKey(published));
    await this.#kv.saveBatch([
      [PUBLISHED_KEY_PREFIX + toHex(published.id.toBytes()), key],
    ]);
    // Documents this replica couldn't decrypt may be readable now.
    this.#backend.syncKeyhive();
  }

  onChange(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /** Import every published key imported before; one that fails is logged. */
  async importSavedKeys(log: (...args: unknown[]) => void): Promise<void> {
    for (const [name, key] of await this.#kv.loadPrefix(PUBLISHED_KEY_PREFIX)) {
      try {
        const published = this.#k.PublishedKey.fromBytes(key);
        await this.#change((keyhive) => keyhive.importPublishedKey(published));
      } catch (error) {
        log(`couldn't import the published key ${name}`, error);
      }
    }
  }

  #read<T>(read: (keyhive: Keyhive) => Promise<T>): Promise<T> {
    const local = this.#backend.keyhive();
    return local.queue.run(() => read(local.keyhive()));
  }

  // as LocalKeyhive's own changes: stored before the call resolves, then
  // announced so keyhive sync sends it
  async #change<T>(change: (keyhive: Keyhive) => Promise<T>): Promise<T> {
    const local = this.#backend.keyhive();
    const result = await local.queue.run(async () => {
      const result = await change(local.keyhive());
      await local.persist();
      return result;
    });
    local.onLocalChange?.();
    this.#notify();
    return result;
  }

  #documentId(url: AutomergeUrl) {
    const { binaryDocumentId } = parseAutomergeUrl(url);
    return new this.#k.DocumentId(idBytes(sedimentreeId(binaryDocumentId)));
  }

  #membered(url: AutomergeUrl) {
    return this.#k.MemberedId.document(this.#documentId(url));
  }

  #power(power: KeyhivePower) {
    return this.#k.Power.fromString(power);
  }

  #notify(): void {
    for (const listener of [...this.#listeners]) {
      try {
        listener();
      } catch (error) {
        console.error("a keyhive change listener failed", error);
      }
    }
  }
}

/**
 * The contact card of the sync server at `url` (ws:// or wss://), which it
 * serves at `/keyhive/contact-card` on the same host. Fetched on every start,
 * so a redeployed server's new card is picked up; the last one fetched is kept
 * in `kv` so a start without a network still has one. Trusted on first use:
 * it's only as trustworthy as the connection it came over.
 */
async function loadServerContactCard(
  url: string,
  kv: StorageAdapter
): Promise<Uint8Array> {
  const key = SERVER_CARD_KEY + url;
  try {
    const card = await fetchContactCard(url);
    await kv.saveBatch([[key, card]]);
    return card;
  } catch (error) {
    const [saved] = await kv.loadMany([key]);
    if (!saved) {
      throw new Error(`no keyhive contact card for ${url}`, { cause: error });
    }
    console.warn(`using the saved keyhive contact card for ${url}`, error);
    return saved;
  }
}

async function fetchContactCard(url: string): Promise<Uint8Array> {
  // "wss://host" becomes "https://host", "ws://host" "http://host"
  const cardUrl = new URL("/keyhive/contact-card", url.replace(/^ws/, "http"));
  const response = await fetch(cardUrl);
  if (!response.ok) {
    throw new Error(`GET ${cardUrl} responded with ${response.status}`);
  }
  return new Uint8Array(await response.arrayBuffer());
}

function powerName(power: string): KeyhivePower {
  const name = (["Relay", "Read", "Edit", "Admin"] as const).find(
    (p) => p.toLowerCase() === power.toLowerCase()
  );
  if (!name) throw new Error(`keyhive reported an unknown power: ${power}`);
  return name;
}

// not Uint8Array.prototype.toHex: that's Safari 18.2+
const toHex = (bytes: Uint8Array) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

function fromHex(hex: string): Uint8Array {
  if (!/^(?:[0-9a-f]{2})*$/i.test(hex)) {
    throw new Error(`not a hex identifier: ${hex}`);
  }
  return Uint8Array.from(hex.match(/../g) ?? [], (b) => parseInt(b, 16));
}
