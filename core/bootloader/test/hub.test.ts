// The hub on KeyhiveBackend, offline: documents it creates are keyhive
// documents this device can read and write, they decrypt again after a
// restart on the same storage, and the device keeps its peer id.
//
// The full entries initialize the same wasm modules the hub's slim imports use.
import "@automerge/automerge";
import "@automerge/subduction";
import "@keyhive/keyhive";
import { DummySubductionStorageAdapter } from "@automerge/automerge-repo-subduction/helpers/DummySubductionStorageAdapter.js";
import { parseAutomergeUrl, Repo } from "@automerge/automerge-repo/slim";
import { docHive } from "@inkandswitch/patchwork-filesystem";
import { describe, expect, it, vi } from "vitest";
import { createHub, type Hub } from "../src/hub/hub.js";
import { PortBackend } from "../src/hub/port-backend.js";
import { SwitchableNetwork } from "../src/hub/switchable-network.js";

// nothing listens here, so the hub never reaches a sync server
const OFFLINE = "ws://127.0.0.1:9";

const stores = () => ({
  kv: new DummySubductionStorageAdapter(),
  documents: new DummySubductionStorageAdapter(),
});

describe("hub", () => {
  it("creates keyhive documents this device can read and write", async () => {
    const hub = await createHub({
      syncServer: { url: OFFLINE },
      storagePrefix: "test",
      stores: stores(),
    });
    try {
      expect(hub.hive.id).toMatch(/^0x[0-9a-f]{64}$/);
      expect(hub.peerId).toMatch(/^[0-9a-f]{64}$/);

      const handle = await hub.repo.create<{ n: number }>({ n: 1 });
      const id = parseAutomergeUrl(handle.url).binaryDocumentId;
      expect(await hub.hive.canRead(id)).toBe(true);
      expect(await hub.hive.canWrite(id)).toBe(true);

      // a document keyhive has never heard of, and an id that isn't a
      // keyhive document id at all
      const other = await createHub({
        syncServer: { url: OFFLINE },
        storagePrefix: "other",
        stores: stores(),
      });
      const theirs = await other.repo.create({ n: 2 });
      await other.close();
      const unknown = parseAutomergeUrl(theirs.url).binaryDocumentId;
      const notKeyhive = crypto.getRandomValues(new Uint8Array(32));
      for (const id of [unknown, notKeyhive]) {
        expect(await hub.hive.canRead(id)).toBe(false);
        expect(await hub.hive.canWrite(id)).toBe(false);
      }
    } finally {
      await hub.close();
    }
  });

  it("reads its documents back after a restart, as the same peer", async () => {
    const kept = stores();
    const first = await createHub({
      syncServer: { url: OFFLINE },
      storagePrefix: "test",
      stores: kept,
    });
    const handle = await first.repo.create<{ text: string }>({ text: "a" });
    await handle.change((d) => {
      d.text = "secret";
    });
    const { url } = handle;
    const { peerId, hive } = first;
    await first.close();

    const second = await createHub({
      syncServer: { url: OFFLINE },
      storagePrefix: "test",
      stores: kept,
    });
    try {
      expect(second.peerId).toBe(peerId);
      expect(second.hive.id).toBe(hive.id);
      const found = await second.repo.find<{ text: string }>(url, {
        signal: AbortSignal.timeout(5_000),
      });
      expect(found.doc()).toEqual({ text: "secret" });
    } finally {
      await second.close();
    }
  });
});

/** A tab's Repo on a PortBackend, served by `hub` over a MessageChannel. */
async function tab(hub: Hub) {
  const lock = `tab-${crypto.randomUUID()}`;
  let release!: () => void;
  await new Promise<void>((held) => {
    void navigator.locks.request(lock, () => {
      held();
      return new Promise<void>((r) => (release = r));
    });
  });
  const backend = new PortBackend(lock);
  const repo = new Repo({ backend });
  const { port1, port2 } = new MessageChannel();
  hub.serve(port2);
  backend.attach(port1);
  return {
    backend,
    repo,
    async close() {
      await repo.shutdown();
      release();
      port1.close();
    },
  };
}

describe("a tab's handle.keyhive()", () => {
  it("shares a document through the worker's keyhive", async () => {
    const hub = await createHub({
      syncServer: { url: OFFLINE },
      storagePrefix: "owner",
      stores: stores(),
    });
    const friend = await createHub({
      syncServer: { url: OFFLINE },
      storagePrefix: "friend",
      stores: stores(),
    });
    const t = await tab(hub);
    try {
      const handle = await t.repo.create({ n: 1 });
      const hive = handle.keyhive();
      expect(docHive(handle)).toBeDefined();
      expect(await hive.myAccess()).toBe("admin");
      expect(await hive.accessFor(hub.hive.id)).toBe("admin");
      expect(await hive.accessFor(friend.hive.id)).toBeUndefined();
      expect(await hive.pendingCount()).toBe(0);

      const changed = vi.fn();
      t.backend.onHiveChange(changed);
      const card = await friend.hive.contactCard();
      expect(card).toBeInstanceOf(Uint8Array);
      expect(await hive.addMemberFromContactCard(card, "read")).toBe(
        friend.hive.id
      );
      expect(await hive.accessFor(friend.hive.id)).toBe("read");
      expect(await hive.members()).toEqual(
        expect.arrayContaining([
          { id: hub.hive.id, power: "admin" },
          { id: friend.hive.id, power: "read" },
        ])
      );
      await vi.waitUntil(() => changed.mock.calls.length > 0, {
        timeout: 5_000,
      });

      // keyhive knows them now, so their id is enough
      await hive.addMember(friend.hive.id, "edit");
      expect(await hive.accessFor(friend.hive.id)).toBe("edit");

      await hive.revokeMember(friend.hive.id);
      expect(await hive.accessFor(friend.hive.id)).toBeUndefined();

      // a tab's own contact card comes from its worker
      const own = await t.backend.call<Uint8Array>({
        op: "hive",
        method: "contactCard",
      });
      expect(own).toBeInstanceOf(Uint8Array);

      await expect(hive.addMember("0x00", "read")).rejects.toThrow();
      await expect(
        hive.addMember(friend.hive.id, "owner" as "read")
      ).rejects.toThrow(/no such power/);
    } finally {
      await t.close();
      await friend.close();
      await hub.close();
    }
  });

  it("keeps a received card, so its owner can be added by id later", async () => {
    const kept = stores();
    const friend = await createHub({
      syncServer: { url: OFFLINE },
      storagePrefix: "friend",
      stores: stores(),
    });
    const card = await friend.hive.contactCard();
    await friend.close();

    const first = await createHub({
      syncServer: { url: OFFLINE },
      storagePrefix: "owner",
      stores: kept,
    });
    const t1 = await tab(first);
    const received = await t1.backend.call<string>({
      op: "hive",
      method: "receiveContactCard",
      card,
    });
    expect(received).toBe(friend.hive.id);
    await t1.close();
    await first.close();

    // no card from here on: a restart, then two documents
    const second = await createHub({
      syncServer: { url: OFFLINE },
      storagePrefix: "owner",
      stores: kept,
    });
    const t2 = await tab(second);
    try {
      for (const power of ["read", "edit"] as const) {
        const handle = await t2.repo.create({ n: 1 });
        await handle.keyhive().addMember(friend.hive.id, power);
        expect(await handle.keyhive().accessFor(friend.hive.id)).toBe(power);
      }
    } finally {
      await t2.close();
      await second.close();
    }
  });
});

describe("SwitchableNetwork", () => {
  it("notes the sync server's peer id from the dial", async () => {
    const network = new SwitchableNetwork(OFFLINE);
    const listeners = new Set<(status: { peerId?: string }) => void>();
    network.start({
      accept: () => Promise.reject(new Error("no accepting here")),
      dial: () =>
        ({
          status: { state: "connecting", blocksLookupSettlement: false },
          subscribe(listener: (status: { peerId?: string }) => void) {
            listeners.add(listener);
            return () => listeners.delete(listener);
          },
          retryNow() {},
          close: async () => {},
        }) as unknown as ReturnType<
          Parameters<SwitchableNetwork["start"]>[0]["dial"]
        >,
    });
    const heard: string[] = [];
    network.onServerPeer((peerId) => heard.push(peerId));
    expect(network.serverPeerId).toBeUndefined();

    for (const listener of listeners) listener({ peerId: "ab".repeat(32) });
    // the same server again, on a reconnect, isn't news
    for (const listener of listeners) listener({ peerId: "ab".repeat(32) });

    expect(network.serverPeerId).toBe("ab".repeat(32));
    expect(heard).toEqual(["ab".repeat(32)]);
    await network.stop();
  });
});
