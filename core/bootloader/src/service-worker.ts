/// <reference types="service-worker-types" />

import {
  AUTOMERGE_WORKER_LOCK,
  HANDOFF_CHANNEL,
  type AutomergeWorkerMissingMessage,
  type HandoffReplyMessage,
  type HandoffReceivedMessage,
  type HandoffRelayMessage,
  type HandoffRequestMessage,
  type ResolveAcceptedMessage,
  type ResolveRequestMessage,
} from "./types.js";
// Referenced so this script's bytes change with every build. The browser only
// installs a replacement service worker when they do, and the controllerchange
// that follows is how open tabs learn a deploy happened (see setup.ts).
import { buildId } from "./build-id.js";
import { supersededAssetKeys } from "./cache-pruning.js";

const DEFAULT_CACHE_NAME = "patchwork";

let cachename = DEFAULT_CACHE_NAME;
let debugging = false;

// 0 is an opaque cross-origin response, which is cacheable and replays to the
// same no-cors consumer. these are big, so unfortunate.
const CACHEABLE_STATUSES = [0, 200, 203, 204];

// A tab or the automerge worker times its own resolution out after 30s and
// replies with an error, so this only fires when nobody is answering at all.
const HANDOFF_TIMEOUT_MS = 35_000;

function log(...args: any[]) {
  if (debugging) console.log("[service-worker]", ...args);
}

// A service worker has no localStorage and so can't read the debug config: it
// always emits these and forwards them to the tab, which does the filtering.
async function postToClients(message: unknown) {
  const clients = await self.clients.matchAll({
    type: "window",
    includeUncontrolled: true,
  });
  for (const client of clients) client.postMessage(message);
}

function lifecycle(level: "info" | "warn", text: string) {
  const msg = `${new Date().toISOString()} ${text}`;
  console[level](msg);
  postToClients({ type: "sw-lifecycle", level, msg });
}

lifecycle("info", `booted (scope ${self.registration?.scope ?? "?"})`);

self.addEventListener("error", (event) => {
  const e = event as ErrorEvent;
  lifecycle(
    "warn",
    `uncaught error: ${e.message}` +
      (e.filename ? ` @ ${e.filename}:${e.lineno}:${e.colno}` : "")
  );
});

self.addEventListener("unhandledrejection", (event) => {
  const reason = (event as PromiseRejectionEvent).reason;
  lifecycle(
    "warn",
    `unhandled rejection: ${
      reason instanceof Error ? reason.stack || reason.message : String(reason)
    }`
  );
});

self.addEventListener("install", (event) => {
  lifecycle(
    "info",
    `install (skipWaiting)${buildId === undefined ? "" : ` build ${buildId}`}`
  );
  // waitUntil keeps the worker alive until skipWaiting resolves, so a freshly
  // installed worker reliably jumps the waiting queue instead of stalling until
  // every old tab closes.
  (event as ExtendableEvent).waitUntil(self.skipWaiting());
});

// Resolved assets are immutable, so a new version of a package is stored
// beside the old ones rather than over them. After storing one, drop the
// versions it supersedes (see cache-pruning.ts). A build's files arrive in a
// burst, so one sweep runs a moment after the last of them.
const PRUNE_DELAY_MS = 2_000;
let pendingPrune: Promise<void> | undefined;

function pruneSoon(): Promise<void> {
  pendingPrune ??= (async () => {
    await new Promise((resolve) => setTimeout(resolve, PRUNE_DELAY_MS));
    pendingPrune = undefined;
    await pruneSupersededAssets();
  })();
  return pendingPrune;
}

async function pruneSupersededAssets() {
  const cache = await caches.open(cachename);
  const requests = await cache.keys();
  const superseded = new Set(
    supersededAssetKeys(
      requests.map((request) => request.url),
      self.location.origin
    )
  );
  if (superseded.size === 0) return;
  log(`dropping ${superseded.size} cached asset(s) of superseded versions`);
  await Promise.all(
    requests
      .filter((request) => superseded.has(request.url))
      .map((request) => cache.delete(request))
  );
}

async function clearOtherCaches() {
  const names = await caches.keys();
  await Promise.all(
    names
      .filter((name) => name !== cachename)
      .map((name) => caches.delete(name))
  );
}

self.addEventListener("activate", (event) => {
  lifecycle("info", "activate (claiming clients)");
  (event as ExtendableEvent).waitUntil(
    (async () => {
      await clearOtherCaches();
      await self.clients.claim();
      // Caches kept by a worker from before pruning hold every version.
      pruneSoon().catch((error) => {
        console.warn("error pruning %s", cachename, error);
      });
      // Pre-cache the pages of already-open clients so they survive going
      // offline before the next navigation.
      const clients = await self.clients.matchAll({ type: "window" });
      const cache = await caches.open(cachename);
      await Promise.all(
        clients.map(async (client) => {
          try {
            if (await cache.match(client.url)) return;
            const response = await fetch(client.url);
            if (CACHEABLE_STATUSES.includes(response.status)) {
              await cachePage(cache, client.url, response);
            }
          } catch {
            // Network may be unavailable during activation.
          }
        })
      );
    })()
  );
});

self.addEventListener("message", async (event) => {
  const data = event.data;

  // A tab that just came under this worker's control asks which build it is,
  // to tell a deploy (we're newer than the tab) from its own first load.
  if (data?.type === "build") {
    event.ports[0]?.postMessage({ type: "build", build: buildId });
    return;
  }

  if (data?.type === "debug") {
    debugging = data.debug;
    log("serviceworker debugging enabled");
    return;
  }

  // A page loaded past us by a hard reload isn't ours until we claim it, and
  // we only claim on activate, which has already happened.
  if (data?.type === "claim") {
    lifecycle("info", "claiming clients (asked by a page)");
    (event as unknown as ExtendableEvent).waitUntil(self.clients.claim());
    return;
  }

  if (data?.type !== "cachename" || cachename === data.cachename) return;

  console.info(`moving from cache ${cachename} to ${data.cachename}`);
  const previous = cachename;
  // Switch before copying: fetches landing mid-copy must write into the new
  // cache, or their entries get deleted along with the old one below.
  cachename = data.cachename;
  if (previous === DEFAULT_CACHE_NAME) {
    const from = await caches.open(previous);
    const to = await caches.open(cachename);
    await Promise.all(
      (await from.keys()).map(async (request) => {
        const response = await from.match(request);
        if (response) await to.put(request, response);
      })
    );
  }
  await clearOtherCaches();
});

const handoffChannel = new BroadcastChannel(HANDOFF_CHANNEL);

type PendingHandoff = {
  message: HandoffRequestMessage;
  resolvers: PromiseWithResolvers<HandoffReplyMessage>;
};

const pendingHandoffs = new Map<string, PendingHandoff>();

function resolveHandoffReply(data: HandoffRelayMessage): boolean {
  const pending = pendingHandoffs.get(data.reply.id);
  if (!pending) {
    log(`no pending handoff for id ${data.reply.id}`);
    return false;
  }
  pending.resolvers.resolve(data.reply);
  return true;
}

self.addEventListener("message", (event) => {
  const data = event.data as HandoffRelayMessage;
  if (data?.type !== "handoff-reply") return;
  if (resolveHandoffReply(data) && typeof data.reply?.id === "string") {
    event.ports[0]?.postMessage({
      type: "handoff-received",
      id: data.reply.id,
    } satisfies HandoffReceivedMessage);
  }
});

handoffChannel.addEventListener("message", (event) => {
  const data = event.data;

  if (
    data?.type === "cached" ||
    data?.type === "response" ||
    data?.type === "abort"
  ) {
    const pending = pendingHandoffs.get(data.id);
    if (!pending) return log(`no pending handoff for id ${data.id}`);
    pending.resolvers.resolve(data as HandoffReplyMessage);
    return;
  }

  if (data?.type !== "online") return;
  // The automerge worker (re)started — re-broadcast anything still in flight so
  // requests that raced its boot aren't stranded.
  const stranded = [...pendingHandoffs.values()];
  if (stranded.length === 0) return;
  lifecycle(
    "info",
    `automerge worker (re)started; re-broadcasting ${stranded.length} in-flight asset handoff(s)`
  );
  for (const { message } of stranded) handoffChannel.postMessage(message);
});

const MISSING_WORKER_NUDGE_MS = 5_000;
// A worker that's been spawned only asks for the lock once its imports have
// evaluated, so on a cold start it looks missing for a while.
const MISSING_WORKER_GRACE_MS = 3_000;
let lastMissingWorkerNudge = 0;

async function automergeWorkerExists(): Promise<boolean> {
  const { held = [], pending = [] } = await navigator.locks.query();
  return [...held, ...pending].some(
    (lock) => lock.name === AUTOMERGE_WORKER_LOCK && lock.mode === "exclusive"
  );
}

/**
 * If nothing holds the automerge worker's lock, or is waiting for it (a
 * replacement that hasn't started yet), there's no worker to answer: ask the
 * tabs to start one, since only a page can. A worker that's been spawned but
 * hasn't asked for the lock yet looks the same, so this waits out its boot
 * first, and only nudges if handoff `id` is still unanswered by then.
 */
async function startWorkerIfMissing(id: string) {
  if (!navigator.locks) return;
  if (await automergeWorkerExists()) return;
  await new Promise((resolve) => setTimeout(resolve, MISSING_WORKER_GRACE_MS));
  if (!pendingHandoffs.has(id)) return;
  if (await automergeWorkerExists()) return;
  // Check and claim the throttle with no await in between: every handoff that
  // raced the same cold start comes through here at once, and would all pass a
  // check made before the lock query.
  if (Date.now() - lastMissingWorkerNudge < MISSING_WORKER_NUDGE_MS) return;
  lastMissingWorkerNudge = Date.now();
  lifecycle("warn", "no automerge worker; asking tabs to start one");
  await postToClients({
    type: "automerge-worker-missing",
  } satisfies AutomergeWorkerMissingMessage);
}

/** Signals that respondWith should reject; see {@link HandoffAbortMessage}. */
class HandoffAborted extends Error {}

// How long a tab has to say it'll resolve a request before the service
// worker asks the next one. A tab that hasn't been handed its Repo yet says it
// can't at once, so this is for one that can't answer at all: a frozen
// background tab, or one from a build before tabs resolved.
const ACCEPT_TIMEOUT_MS = 250;
// A tab posts its reply and then lets go of its lock, but the lock can be
// granted here before the reply is delivered.
const REPLY_AFTER_LOCK_MS = 100;

type TabAnswer =
  | { answered: HandoffReplyMessage }
  | { declined: "unavailable" | "silent" | "gone" };

/**
 * The tabs that might resolve a request from `clientId`, best first: the tab
 * that made it, which is likely to hold the documents already, then the
 * focused tab, then visible ones. A request from a dedicated worker (the
 * module loader) or a navigation has no window of its own.
 */
async function resolvingTabs(clientId: string): Promise<WindowClient[]> {
  const windows = (await self.clients.matchAll({
    type: "window",
  })) as WindowClient[];
  const rank = (client: WindowClient) =>
    client.id === clientId
      ? 0
      : client.focused
        ? 1
        : client.visibilityState === "visible"
          ? 2
          : 3;
  return windows.sort((a, b) => rank(a) - rank(b));
}

/**
 * Ask `tab` to resolve `message`, and wait for its answer until `deadline`,
 * which bounds a tab that accepted and then hangs.
 */
function askTab(
  tab: WindowClient,
  message: HandoffRequestMessage,
  deadline: number
): Promise<TabAnswer> {
  const { port1, port2 } = new MessageChannel();
  const sentAt = performance.now();
  const timers: Array<ReturnType<typeof setTimeout>> = [];
  const stopWaitingOnLock = new AbortController();
  return new Promise<TabAnswer>((resolve) => {
    let accepted = false;
    const silent = setTimeout(
      () => resolve({ declined: "silent" }),
      ACCEPT_TIMEOUT_MS
    );
    timers.push(
      silent,
      setTimeout(() => resolve({ declined: "silent" }), deadline - Date.now())
    );
    port1.onmessage = ({ data }: MessageEvent) => {
      if (data?.type === "unavailable") {
        resolve({ declined: "unavailable" });
        return;
      }
      if (data?.type === "accepted") {
        clearTimeout(silent);
        accepted = true;
        log(
          `tab ${tab.id} accepted handoff ${message.id} after ${Math.round(performance.now() - sentAt)}ms`
        );
        const { lock } = data as ResolveAcceptedMessage;
        if (!lock || !navigator.locks) return;
        navigator.locks
          .request(lock, { signal: stopWaitingOnLock.signal }, () => {
            timers.push(
              setTimeout(() => resolve({ declined: "gone" }), REPLY_AFTER_LOCK_MS)
            );
          })
          .catch(() => {});
        return;
      }
      if (accepted && data?.id === message.id) {
        resolve({ answered: data as HandoffReplyMessage });
      }
    };
    tab.postMessage(
      { ...message, type: "resolve" } satisfies ResolveRequestMessage,
      [port2]
    );
  }).finally(() => {
    for (const timer of timers) clearTimeout(timer);
    stopWaitingOnLock.abort();
    port1.close();
  });
}

/**
 * Get `request` resolved: by a tab if one can, since each tab is its own node
 * with its own Repo, and failing that by the automerge worker.
 */
async function handoff(
  fetchEvent: FetchEvent,
  handoffURL: URL
): Promise<HandoffReplyMessage> {
  const request = fetchEvent.request;
  const message: HandoffRequestMessage = {
    id: crypto.randomUUID(),
    type: "request",
    cachename,
    request: {
      url: request.url,
      handoffURL: handoffURL.href,
      headers: Object.fromEntries(request.headers.entries()),
      method: request.method,
      destination: request.destination,
      referrer: request.referrer,
    },
  };
  const deadline = Date.now() + HANDOFF_TIMEOUT_MS;
  for (const tab of await resolvingTabs(fetchEvent.clientId)) {
    const answer = await askTab(tab, message, deadline);
    if ("answered" in answer) return answer.answered;
    log(`tab ${tab.id} ${answer.declined} for handoff ${message.id}`);
    if (Date.now() >= deadline) break;
  }
  return broadcastHandoff(message, Math.max(0, deadline - Date.now()));
}

/** Leave `message` to the automerge worker, over HANDOFF_CHANNEL. */
async function broadcastHandoff(
  message: HandoffRequestMessage,
  timeoutMs: number
): Promise<HandoffReplyMessage> {
  const { id } = message;
  const resolvers = Promise.withResolvers<HandoffReplyMessage>();
  pendingHandoffs.set(id, { message, resolvers });
  log(`broadcasting handoff request for cache ${cachename}`, message);
  handoffChannel.postMessage(message);
  void startWorkerIfMissing(id);

  const timeout = setTimeout(() => {
    lifecycle(
      "warn",
      `asset handoff ${id} stranded: no reply from a tab or the automerge worker after ${HANDOFF_TIMEOUT_MS}ms (${message.request.handoffURL})`
    );
    resolvers.reject(
      new Error(
        `no reply from a tab or the automerge worker after ${HANDOFF_TIMEOUT_MS}ms`
      )
    );
  }, timeoutMs);

  return resolvers.promise.finally(() => {
    clearTimeout(timeout);
    pendingHandoffs.delete(id);
  });
}

/** A page is cached under its own url plus /index.html and / on this origin. */
function pageCacheKeys(request: Request | string): Request[] {
  const original = typeof request === "string" ? new Request(request) : request;
  const url = new URL(original.url);
  if (url.origin !== self.location.origin) return [original];

  return [
    original,
    ...["/index.html", "/"].map((pathname) => {
      const variant = new URL(url.href);
      variant.pathname = pathname;
      variant.search = "";
      variant.hash = "";
      return new Request(variant.href);
    }),
  ];
}

async function cachePage(
  cache: Cache,
  request: Request | string,
  response: Response
) {
  const keys = pageCacheKeys(request);
  await Promise.all(
    keys.map((key, i) =>
      cache.put(key, i === keys.length - 1 ? response : response.clone())
    )
  );
}

// cache.put only resolves once the whole body has been consumed and persisted,
// so awaiting it before returning would turn time-to-first-byte into
// time-to-last-byte-plus-disk for every proxied asset. waitUntil keeps the
// worker alive for the write.
function cacheInBackground(
  fetchEvent: FetchEvent,
  cache: Cache,
  request: Request,
  response: Response
) {
  const isPage =
    request.mode === "navigate" || request.destination === "document";
  fetchEvent.waitUntil(
    (isPage
      ? cachePage(cache, request, response)
      : cache.put(request, response)
    ).catch((error) => {
      // Always loud: a QuotaExceededError here is the first sign the origin is
      // under storage pressure.
      console.warn("error caching %s in %s", request.url, cachename, error);
    })
  );
}

/** A same-origin path that is itself an encoded URL, e.g. /automerge%3Aabc/x. */
function specialURLFor(request: Request): URL | undefined {
  const url = new URL(request.url);
  if (
    url.hostname !== self.location.hostname ||
    url.port !== self.location.port ||
    url.protocol !== self.location.protocol
  ) {
    return undefined;
  }
  try {
    return new URL(decodeURIComponent(url.pathname.slice(1)));
  } catch {
    return undefined;
  }
}

async function serveHandoff(
  fetchEvent: FetchEvent,
  cache: Cache,
  handoffURL: URL,
  cached: Response | undefined
): Promise<Response> {
  if (cached) {
    log(`serving ${handoffURL} from cache ${cachename}`);
    return cached;
  }

  log(`handing ${handoffURL} off`);
  const replyPromise = handoff(fetchEvent, handoffURL);
  fetchEvent.waitUntil(replyPromise.catch(() => {}));
  const reply = await replyPromise;

  if (reply.type === "abort") {
    // Rejecting respondWith gives the caller a network error rather than a
    // response it can memoize.
    log(`aborting ${handoffURL}: ${reply.reason}`);
    throw new HandoffAborted(reply.reason);
  }

  if (reply.type === "response") {
    log(`serving handed-off response for ${handoffURL}`, reply);
    const response = new Response(reply.response.body ?? null, {
      status: reply.response.status ?? 200,
      headers: reply.response.headers,
    });
    // Resolvers hand everything back inline; what's immutable is kept here,
    // under the request, as resolvers used to keep it. Not cachePage: a
    // navigation to a document in a doc must not replace the app shell's
    // offline copy at / and /index.html.
    if (isImmutable(response)) {
      const copy = response.clone();
      fetchEvent.waitUntil(
        cache
          .put(fetchEvent.request, copy)
          .then(pruneSoon)
          .catch((error) => {
            // Always loud, as for the page cache: a QuotaExceededError here is
            // the first sign the origin is under storage pressure.
            console.warn(
              "error caching %s in %s",
              handoffURL.href,
              cachename,
              error
            );
          })
      );
    }
    return response;
  }

  // A resolver from a build before resolvers answered inline wrote the cache
  // itself and says so.
  const stored = await cache.match(fetchEvent.request);
  if (!stored) {
    return new Response(
      `${handoffURL} was reported cached, but it has no match in ${cachename}`,
      { status: 555 }
    );
  }
  log(`serving ${handoffURL} from cache ${cachename} after handoff`);
  return stored;
}

const IMMUTABLE_STATUSES = [200, 203, 204];

/**
 * Whether a resolver's response is one to keep: errors and redirects aren't,
 * and neither is anything `no-store`, which a url without heads answers with
 * since it can resolve to something else later.
 */
function isImmutable(response: Response): boolean {
  return (
    IMMUTABLE_STATUSES.includes(response.status) &&
    !/(^|,)\s*no-store(\s*,|$)/i.test(response.headers.get("cache-control") ?? "")
  );
}

async function servePassthrough(
  fetchEvent: FetchEvent,
  cache: Cache,
  cached: Response | undefined
): Promise<Response> {
  const request = fetchEvent.request;
  // fetch() rejects on network error rather than resolving, so keep the error
  // to surface in the 503 body below.
  const result = await fetch(request).catch((error: unknown) =>
    error instanceof Error ? error : new Error(String(error))
  );

  if (result instanceof Response) {
    if (
      CACHEABLE_STATUSES.includes(result.status) &&
      /^https?:/.test(request.url)
    ) {
      const etag = result.headers.get("etag");
      if (!etag || etag !== cached?.headers.get("etag")) {
        cacheInBackground(fetchEvent, cache, request, result.clone());
      }
    } else {
      log(`not caching status ${result.status} for ${request.url}`);
    }
    return result;
  }

  if (cached) return cached;
  return new Response(
    `couldnt fetch ${request.url} and no stale copy in ${cachename}\n\n${result.message}`,
    { status: 503, headers: { "content-type": "text/plain" } }
  );
}

async function respond(
  fetchEvent: FetchEvent,
  handoffURL: URL | undefined
): Promise<Response> {
  const cache = await caches.open(cachename);
  // A cors request (e.g. the wasm `<link rel=preload crossorigin>`) can miss
  // an entry that a url-keyed lookup finds, so fall back to the bare url —
  // offline boot depends on this hitting.
  const cached =
    (await cache.match(fetchEvent.request)) ??
    (await cache.match(fetchEvent.request.url));

  try {
    return handoffURL
      ? await serveHandoff(fetchEvent, cache, handoffURL, cached)
      : await servePassthrough(fetchEvent, cache, cached);
  } catch (error) {
    // Deliberate: fail the request as a network error, with no response.
    if (error instanceof HandoffAborted) throw error;

    console.error(
      "service worker error resolving %s (for: %s)",
      fetchEvent.request.url,
      handoffURL?.href ?? "itself",
      error
    );
    if (cached) return cached;
    // The stack is in the console above; the page gets the message only.
    return new Response(
      error instanceof Error ? error.message : "service worker error",
      { status: 556, headers: { "content-type": "text/plain" } }
    );
  }
}

self.addEventListener("fetch", (fetchEvent: FetchEvent) => {
  const request = fetchEvent.request;
  log("fetch event", request.url);
  if (request.method !== "GET") return;
  fetchEvent.respondWith(respond(fetchEvent, specialURLFor(request)));
});
