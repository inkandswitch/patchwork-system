// A tab's PatchworkHive, over its port, against the worker's keyhive: a real
// KeyhiveBackend (automerge-repo-keyhive 0.9, keyhive 0.11) on memory storage,
// with no network.
import "@automerge/automerge";
import "@automerge/subduction";
import { Repo } from "@automerge/automerge-repo/slim";
import {
  initKeyhiveWasm,
  KeyhiveBackend,
} from "@automerge/automerge-repo-keyhive";
import type { NetworkAdapter } from "@automerge/automerge-repo-subduction";
import { DummySubductionStorageAdapter } from "@automerge/automerge-repo-subduction/helpers/DummySubductionStorageAdapter.js";
import * as keyhive from "@keyhive/keyhive/slim";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { HubHive } from "../src/hub/keyhive.js";
import { PortBackend } from "../src/hub/port-backend.js";
import { serveClient } from "../src/hub/serve.js";

const cleanups: (() => unknown)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

beforeAll(() => initKeyhiveWasm());

const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

type Transport = Parameters<
  Parameters<NetworkAdapter["start"]>[0]["accept"]
>[0];

/** Two ends of an in-memory wire: what one sends, the other receives. */
function wire(): [Transport, Transport] {
  type End = {
    inbox: Uint8Array[];
    waiting: { resolve(b: Uint8Array): void; reject(e: Error): void }[];
    closed: boolean;
    onClose: (() => void)[];
  };
  const make = (): End => ({ inbox: [], waiting: [], closed: false, onClose: [] });
  const ends = [make(), make()] as const;
  const close = () => {
    for (const end of ends) {
      if (end.closed) continue;
      end.closed = true;
      for (const { reject } of end.waiting.splice(0)) reject(new Error("closed"));
      for (const callback of end.onClose) callback();
    }
  };
  const side = (self: End, other: End): Transport => ({
    async sendBytes(bytes) {
      if (self.closed) throw new Error("closed");
      const copy = bytes.slice();
      const waiting = other.waiting.shift();
      if (waiting) waiting.resolve(copy);
      else other.inbox.push(copy);
    },
    recvBytes() {
      const next = self.inbox.shift();
      if (next) return Promise.resolve(next);
      if (self.closed) return Promise.reject(new Error("closed"));
      return new Promise((resolve, reject) =>
        self.waiting.push({ resolve, reject })
      );
    },
    async disconnect() {
      close();
    },
    onDisconnect(callback) {
      if (self.closed) callback();
      else self.onClose.push(callback);
    },
  });
  return [side(ends[0], ends[1]), side(ends[1], ends[0])];
}

/** Network adapters that join two backends over one in-memory wire. */
function linked(): [NetworkAdapter, NetworkAdapter] {
  const [a, b] = wire();
  const audience = { serviceName: "hub-keyhive-test" };
  return [
    {
      start: ({ dial }) => void dial({ connect: async () => a }, { audience }),
      stop: async () => {},
    },
    {
      start: ({ accept }) => void accept(b, audience).catch(() => {}),
      stop: async () => {},
    },
  ];
}

/** The worker: its KeyhiveBackend, its hive, and a Repo on it. */
async function worker(network: NetworkAdapter[] = []) {
  const backend = await KeyhiveBackend.load({
    storage: new DummySubductionStorageAdapter(),
    network,
  });
  const hive = new HubHive(backend, new DummySubductionStorageAdapter(), keyhive);
  const repo = new Repo({ backend });
  cleanups.push(() => repo.shutdown());
  return { backend, hive, repo };
}

/** A tab's PortBackend, served by a worker with `hive` (or none). */
async function tabOn(served: {
  backend: KeyhiveBackend;
  hive?: HubHive;
}): Promise<PortBackend> {
  const lock = `tab-${crypto.randomUUID()}`;
  let release!: () => void;
  await new Promise<void>((held) => {
    void navigator.locks.request(lock, () => {
      held();
      return new Promise<void>((r) => (release = r));
    });
  });
  const backend = new PortBackend(lock);
  const { port1, port2 } = new MessageChannel();
  serveClient(port2, { backend: served.backend, peerId: "worker", hive: served.hive });
  backend.attach(port1);
  cleanups.push(async () => {
    await backend.close();
    port1.close();
    port2.close();
    release();
  });
  return backend;
}

describe("a tab's keyhive", () => {
  it("is the worker's, over the port", async () => {
    const w = await worker();
    const handle = await w.repo.create({ n: 1 });
    const hive = await (await tabOn(w)).hive();

    expect(hive?.id).toBe(w.hive.id);
    expect(hive!.id).toMatch(/^[0-9a-f]{64}$/);
    expect(await hive!.canRead(handle.url)).toBe(true);
    // whoever makes a document administers it
    expect(await hive!.access(handle.url)).toBe("Admin");
    expect(await hive!.members(handle.url)).toContainEqual({
      id: hive!.id,
      power: "Admin",
    });

    const card = keyhive.ContactCard.fromBytes(await hive!.contactCard());
    expect(hex(card.id.toBytes())).toBe(hive!.id);
  });

  it("publishes a document as a key, and hears that keyhive changed", async () => {
    const w = await worker();
    const handle = await w.repo.create({ n: 1 });
    const hive = (await (await tabOn(w)).hive())!;

    const changed = new Promise<void>((resolve) => hive.onChange(resolve));
    const key = keyhive.PublishedKey.fromBytes(await hive.publish(handle.url));
    await changed;

    expect(key.reader).toBeDefined();
    // the key's reader is a member now, at Read
    const members = await hive.members(handle.url);
    expect(members).toContainEqual({ id: hex(key.reader!.toBytes()), power: "Read" });
  });

  // FIXME: B receives the records (its backend's `pendingCount` goes to 2)
  // and `canRead` is true once the key is imported, but it never decrypts
  // them, so `find` times out. That's so for the edit made after publishing
  // too, which the reader's CGKA leaf should open. With automerge-repo-keyhive
  // 0.9.1-keyhive.0 and keyhive 0.11.0; unskip once it reads.
  it.skip("reads what another device published, once it imports the key", async () => {
    const [toB, fromA] = linked();
    const a = await worker([toB]);
    const b = await worker([fromA]);
    const handle = await a.repo.create({ n: 1 });
    const key = await a.hive.publish(handle.url);
    // written after the reader has a leaf in the document's CGKA group
    await handle.change((doc: { n: number }) => {
      doc.n = 2;
    });

    expect(await b.hive.canRead(handle.url)).toBe(false);
    await b.hive.importPublishedKey(key);
    await vi.waitFor(async () =>
      expect(await b.hive.canRead(handle.url)).toBe(true),
      { timeout: 15_000, interval: 100 }
    );
    // and it can decrypt it, as the key's reader
    const found = await b.repo.find<{ n: number }>(handle.url, {
      signal: AbortSignal.timeout(15_000),
    });
    await vi.waitFor(() => expect(found.doc()?.n).toBe(2), {
      timeout: 15_000,
      interval: 100,
    });
  }, 40_000);

  it("isn't there on a site without keyhive", async () => {
    const w = await worker();
    const tab = await tabOn({ backend: w.backend });
    expect(await tab.hive()).toBeUndefined();
  });
});
