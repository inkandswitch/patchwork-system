// See docs/bootloader.html#resolver.
import { initializeWasm } from "@automerge/automerge/slim";
// eslint-disable-next-line
// @ts-ignore — the default init is a wasm-bindgen runtime helper not in the .d.ts
import initSubduction from "@automerge/automerge-subduction/slim";

import {
  Repo,
  isValidAutomergeUrl,
  parseAutomergeUrl,
  type DocumentId,
  type PeerId,
} from "@automerge/automerge-repo/slim";

import { IndexedDBStorageAdapter } from "@automerge/automerge-repo-storage-indexeddb";
import type { AutomergeRepoKeyhive } from "@automerge/automerge-repo-keyhive";

import { loadOrCreateSigner } from "./signer.js";
import { keyhiveStorageName, storagePrefix } from "./storage.js";
import { keyhiveSyncServer, type ArkVersion } from "./keyhive-sync-server.js";
import { startWorkerControl } from "./worker-control.js";
import { AUTOMERGE_WASM, SUBDUCTION_WASM } from "./emitted.js";
import { createResolver } from "./resolver.js";
import {
  AUTOMERGE_WORKER_LOCK,
  HANDOFF_RELAY_ACK_TIMEOUT_MS,
  HANDOFF_CHANNEL,
  HANDOFF_RELAY_PROBE_TIMEOUT_MS,
  type HandoffOnlineMessage,
  type HandoffRelayProbeMessage,
  type HandoffRequestMessage,
} from "./types.js";

declare const __SYNC_SERVER__: {
  url: string;
  keyhive?: boolean;
  useIdFactory?: boolean;
  ark?: ArkVersion;
};

const syncServer =
  typeof __SYNC_SERVER__ !== "undefined"
    ? __SYNC_SERVER__
    : { url: "wss://subduction.sync.inkandswitch.com" };

const handoffPorts = new Set<MessagePort>();
const pendingRelays = new Map<
  string,
  {
    port: MessagePort;
    type: "handoff-relay-ready" | "handoff-relay-delivered";
    resolve: (received: boolean) => void;
  }
>();

const control = startWorkerControl("automerge-protocol-handler-worker", {
  onConnect(port) {
    handoffPorts.add(port);
  },
  onClose(port) {
    handoffPorts.delete(port);
  },
  onRestart: drainForRestart,
  // A tab introducing us to the public reader (see setup.ts).
  onMessage(data, port) {
    if (typeof data?.id === "string") {
      const pending = pendingRelays.get(data.id);
      if (
        pending?.port === port &&
        pending.type === data.type &&
        (data.type === "handoff-relay-ready" ||
          data.type === "handoff-relay-delivered")
      ) {
        pending.resolve(true);
        return;
      }
    }
    if (data?.type === "public-reader" && data.port instanceof MessagePort) {
      readerPort?.close();
      readerPort = data.port;
      linkPublicReader();
    }
  },
  // Held only so the tabs and the service worker can tell whether this
  // instance is still around; nothing here waits for it.
  lock: AUTOMERGE_WORKER_LOCK,
});
const log = control.log;

let wasmPromise: Promise<void> | null = null;

function initWasm(): Promise<void> {
  if (!wasmPromise) {
    log("fetching wasm");
    watchWasmMemories();
    wasmPromise = Promise.all([
      initializeWasm(new Request(AUTOMERGE_WASM)),
      initSubduction(new Request(SUBDUCTION_WASM)),
    ]).then(() => log("wasm initialized"));
    wasmPromise.catch(() => {
      wasmPromise = null;
    });
  }
  return wasmPromise;
}

let repoPromise: Promise<Repo> | null = null;

function getRepo(): Promise<Repo> {
  if (!repoPromise) {
    repoPromise = buildRepo();
    // Nothing resolves without it (the wasm fetch failed, say): start again
    // from scratch, as a new instance.
    repoPromise.catch((error) => {
      repoPromise = null;
      control.fail("the resolver's Repo failed to start", error);
    });
  }
  return repoPromise;
}

let builtRepo: Repo | undefined;

// For the console. The Repo is only built once something has to be resolved,
// so before then reading `repo` starts building it and gives its promise:
// `await repo` works either way.
Object.defineProperty(self, "repo", {
  configurable: true,
  get: () => builtRepo ?? getRepo(),
});

async function buildRepo(): Promise<Repo> {
  await initWasm();

  const { repo, hive } = syncServer.keyhive
    ? await buildKeyhiveRepo()
    : { repo: await buildPlainRepo() };

  builtRepo = repo;
  if (hive) (self as any).hive = hive;
  return repo;
}

async function buildPlainRepo(): Promise<Repo> {
  const storage = new IndexedDBStorageAdapter();
  return new Repo({
    signer: await loadOrCreateSigner(storage),
    storage,
    peerId:
      `${storagePrefix}-resolver-${Math.random().toString(36).slice(2)}` as PeerId,
    subductionWebsocketEndpoints: [syncServer.url],
    headsChannel: `${storagePrefix}-heads`,
    enableRemoteHeadsGossiping: true,
  });
}

async function buildKeyhiveRepo(): Promise<{
  repo: Repo;
  hive: AutomergeRepoKeyhive;
}> {
  const { initKeyhiveWasm, initializeAutomergeRepoKeyhive } =
    await import("@automerge/automerge-repo-keyhive");
  initKeyhiveWasm();
  const keyhiveStorage = new IndexedDBStorageAdapter(keyhiveStorageName);
  const identity = await keyhiveSyncServer(syncServer, keyhiveStorage);
  const { hive, repo } = await initializeAutomergeRepoKeyhive({
    // ARK injects an `idFactory` deriving document ids from keyhive. A site
    // can opt out of it with `keyhive: { useIdFactory: false }`.
    createRepo: ({ idFactory, ...config }) =>
      new Repo(
        syncServer.useIdFactory === false ? config : { ...config, idFactory }
      ),
    storage: keyhiveStorage,
    peerIdSuffix:
      `${storagePrefix}-resolver` + Math.random().toString(36).slice(2),
    automaticArchiveIngestion: true,
    cachingMode: "periodic",
    syncServer: identity,
    repo: {
      storage: new IndexedDBStorageAdapter(),
      subductionWebsocketEndpoints: [syncServer.url],
      headsChannel: `${storagePrefix}-heads`,
      enableRemoteHeadsGossiping: true,
    },
  });

  hive.networkAdapter.whenReady().then(() => {
    (hive.networkAdapter as any).syncKeyhive();
  });

  // Packages made public to Patchwork are read through its public pair, which
  // only ARK 0.8's keyhive has. Nothing waits on it.
  if (syncServer.ark !== "0.6") {
    keyhiveNode = { repo, hive };
    linkPublicReader();
  }

  return { repo, hive };
}

// The public reader runs in its own SharedWorker. A SharedWorker can't start
// another, so a tab hands this one a port to it, and another whenever either
// is replaced: the latest one wins.

let keyhiveNode: { repo: Repo; hive: AutomergeRepoKeyhive } | undefined;
let readerPort: MessagePort | undefined;
let readerLink: Promise<(() => void) | undefined> = Promise.resolve(undefined);

function linkPublicReader() {
  if (!keyhiveNode || !readerPort) return;
  const { repo, hive } = keyhiveNode;
  const control = readerPort;
  readerPort = undefined;
  readerLink = readerLink.then(async (hangUp) => {
    hangUp?.();
    try {
      const { connectToPublicReader } = await import("./public-pair.js");
      return await connectToPublicReader({ repo, hive, control });
    } catch (error) {
      console.error("couldn't connect to the public reader", error);
      control.close();
      return undefined;
    }
  });
}

// Handoffs are what nothing else could answer: the service worker asks the
// tab that made a request first, then any other tab, and broadcasts it here only when none of
// them can (one still booting, one from an older build, a site that brings
// its own Repo).

const resolver = createResolver(getRepo, log);
const handoffChannel = new BroadcastChannel(HANDOFF_CHANNEL);

const EVICT_IDLE_MS = 5_000;
let handoffsInFlight = 0;
let evictTimer: ReturnType<typeof setTimeout> | undefined;

function handoffStarted() {
  handoffsInFlight++;
  clearTimeout(evictTimer);
  clearTimeout(recycleTimer);
}

function handoffFinished() {
  if (--handoffsInFlight > 0) return;
  clearTimeout(evictTimer);
  evictTimer = setTimeout(() => {
    evictLoaded().catch((error) => console.error("eviction failed", error));
  }, EVICT_IDLE_MS);
  clearTimeout(recycleTimer);
  recycleTimer = setTimeout(recycleIfHolding, RECYCLE_IDLE_MS);
}

function waitForRelay(
  port: MessagePort,
  id: string,
  type: "handoff-relay-ready" | "handoff-relay-delivered",
  message: HandoffRelayProbeMessage | undefined,
  timeoutMs: number
): Promise<boolean> {
  return new Promise((resolve) => {
    const finish = (received: boolean) => {
      clearTimeout(timeout);
      if (pendingRelays.get(id)?.resolve === finish) pendingRelays.delete(id);
      resolve(received);
    };
    const timeout = setTimeout(() => finish(false), timeoutMs);
    pendingRelays.set(id, { port, type, resolve: finish });
    try {
      if (message) port.postMessage(message);
    } catch {
      finish(false);
    }
  });
}

async function relayReply(
  message: HandoffRequestMessage,
  initialReply: NonNullable<Awaited<ReturnType<typeof resolver.answer>>>
): Promise<void> {
  let reply = initialReply;
  const refreshReply = async () => {
    const refreshed = await resolver.answer(message);
    if (!refreshed) {
      log(`couldn't refresh handoff reply ${message.id} after a failed relay`);
      return false;
    }
    reply = refreshed;
    return true;
  };
  for (const port of [...handoffPorts]) {
    const ready = await waitForRelay(
      port,
      message.id,
      "handoff-relay-ready",
      { type: "handoff-relay-probe", id: message.id },
      HANDOFF_RELAY_PROBE_TIMEOUT_MS
    );
    if (!ready) {
      log(`tab didn't acknowledge relay probe for handoff ${message.id}`);
      continue;
    }

    const body =
      reply.type === "response" && reply.response.body instanceof Uint8Array
        ? reply.response.body
        : undefined;
    try {
      port.postMessage(
        { type: "handoff-reply", reply },
        body ? [body.buffer] : []
      );
    } catch {
      if (!(await refreshReply())) return;
      continue;
    }

    const delivered = await waitForRelay(
      port,
      message.id,
      "handoff-relay-delivered",
      undefined,
      HANDOFF_RELAY_ACK_TIMEOUT_MS
    );
    if (delivered) return;

    log(`tab didn't acknowledge relayed handoff ${message.id}; retrying`);
    if (!(await refreshReply())) return;
  }

  log(`broadcasting handoff reply ${message.id} as a relay fallback`);
  handoffChannel.postMessage(reply);
}

// wasm memory never shrinks, so a grown instance restarts once handoffs stop.
// See docs/bootloader.html#recycling.

const RECYCLE_AT_MB = 64;
const RECYCLE_IDLE_MS = 15_000;
let recycleTimer: ReturnType<typeof setTimeout> | undefined;

/** Every wasm memory instantiated here, with the file it was compiled from. */
const wasmMemories: Array<{ url: string; memory: WebAssembly.Memory }> = [];
let watchingWasm = false;

/**
 * Note the memory of every wasm instance instantiated from a response from
 * here on: automerge and subduction instantiate from their `Request`s that
 * way, and don't hand back the instance.
 */
function watchWasmMemories() {
  if (watchingWasm) return;
  watchingWasm = true;
  const wasm = WebAssembly as {
    instantiateStreaming: typeof WebAssembly.instantiateStreaming;
  };
  const instantiateStreaming = wasm.instantiateStreaming;
  wasm.instantiateStreaming = async (source, imports) => {
    const response = await source;
    const result = await instantiateStreaming(response, imports);
    for (const value of Object.values(result.instance.exports)) {
      if (value instanceof WebAssembly.Memory) {
        wasmMemories.push({ url: response.url, memory: value });
      }
    }
    return result;
  };
}

const wasmBytes = (file: string) =>
  wasmMemories
    .filter(
      ({ url }) =>
        new URL(url, self.location.href).pathname ===
        new URL(file, self.location.href).pathname
    )
    .reduce((bytes, { memory }) => bytes + memory.buffer.byteLength, 0);

/** How much memory this instance's wasm holds. */
function wasmGrowthMb(): number {
  const bytes = wasmBytes(AUTOMERGE_WASM) + wasmBytes(SUBDUCTION_WASM);
  return Math.round(bytes / 1048576);
}

function recycleIfHolding() {
  if (handoffsInFlight > 0 || draining) return;
  const mb = wasmGrowthMb();
  if (mb <= RECYCLE_AT_MB) return;
  control.restart(
    `recycling: wasm memory has grown by ${mb}MB with nothing to resolve`
  );
}

async function evictLoaded() {
  const repo = await repoPromise?.catch(() => null);
  if (!repo) return;
  const ids = Object.keys(repo.handles) as DocumentId[];
  log(
    `evicting ${ids.length} document(s) after ${EVICT_IDLE_MS}ms without a handoff`
  );
  for (const id of ids) {
    if (handoffsInFlight > 0) return;
    await repo.removeFromCache(id);
  }
}

// automerge-repo v3 document ids long enough to carry a keyhive id (32 bytes
// or more) are someone else's to answer: this worker leaves them alone.
function isKeyhiveLengthUrl(handoffURL: string): boolean {
  const [maybeAutomergeUrl] = handoffURL.split("/");
  if (!isValidAutomergeUrl(maybeAutomergeUrl)) return false;
  return parseAutomergeUrl(maybeAutomergeUrl).binaryDocumentId.length >= 32;
}

async function handleHandoffRequest(message: HandoffRequestMessage) {
  if (isKeyhiveLengthUrl(message.request.handoffURL)) {
    log(`ignoring handoff ${message.id} for a keyhive-length document id`);
    return;
  }
  handoffStarted();
  try {
    const reply = await resolver.answer(message);
    // Other handlers may be listening on the channel for other schemes, so
    // stay quiet rather than clobbering their reply with an error.
    if (!reply) {
      log(`ignoring handoff ${message.id} for a url that isn't automerge:`);
      return;
    }
    await relayReply(message, reply);
  } finally {
    handoffFinished();
  }
}

// How long a restart waits for in-flight handoffs before closing anyway.
const DRAIN_HANDOFFS_MS = 3_000;
let draining = false;

// Stop taking new handoffs and let the ones in flight finish. The service
// worker keeps every unanswered handoff pending and re-broadcasts them when
// our replacement announces itself online, so nothing dropped here is lost —
// waiting is a courtesy to requests that are nearly done, not a requirement.
async function drainForRestart(): Promise<void> {
  draining = true;
  const deadline = Date.now() + DRAIN_HANDOFFS_MS;
  while (handoffsInFlight > 0 && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  if (handoffsInFlight > 0) {
    console.warn(
      `[lifecycle] closing with ${handoffsInFlight} handoff(s) in flight; the service worker will re-send them`
    );
  }
  const repo = await repoPromise?.catch(() => null);
  await repo?.flush();
}

handoffChannel.addEventListener("message", (event) => {
  if (event.data?.type !== "request") return;
  if (draining) {
    log(`ignoring handoff ${event.data.id} while restarting`);
    return;
  }
  void handleHandoffRequest(event.data as HandoffRequestMessage);
});

// Announce ourselves so the service worker can re-broadcast handoff requests
// sent while we were booting, or left by the instance before us.
handoffChannel.postMessage({ type: "online" } satisfies HandoffOnlineMessage);
