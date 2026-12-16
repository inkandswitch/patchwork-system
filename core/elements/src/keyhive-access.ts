import type { AutomergeUrl } from "@automerge/automerge-repo/slim";
import {
  isKeyhiveDoc,
  type PatchworkHive,
} from "@inkandswitch/patchwork-filesystem";
import type { Teardowns } from "./lifecycle.js";

/** Whether a doc is readable some other way than this device's keyhive. */
export type PublicAccess = (docUrl: AutomergeUrl) => Promise<boolean>;

let publicAccess: PublicAccess | undefined;

/**
 * Another way a doc may be readable, asked when this device's keyhive says
 * no. The automerge worker's keyhive already counts public docs in
 * `canRead`, so setup gives none; a site with a reader of its own can.
 */
export function setPublicAccess(check: PublicAccess | undefined): void {
  publicAccess = check;
  publicAccessChanged();
}

/** The public reader learned something: check every watched doc again. */
export function publicAccessChanged(): void {
  for (const watcher of allWatchers) watcher.recheck();
}

/**
 * Whether this device may open `docUrl`: keyhive says it can read it (it was
 * granted access, or the doc is public), or {@link setPublicAccess}'s check
 * does.
 */
export async function hasActiveAccess(
  hive: PatchworkHive,
  docUrl: AutomergeUrl
): Promise<boolean> {
  if (await hive.canRead(docUrl)) return true;
  return publicAccess ? publicAccess(docUrl).catch(() => false) : false;
}

// One card per hive: each `contactCard()` mints a prekey, and a "not shared"
// card is shown again on every restart of a view.
const cardTexts = new WeakMap<PatchworkHive, Promise<string | undefined>>();

/**
 * This device's contact card as the phonebook copies it: base64 of its
 * bytes. Undefined when there's no card to give.
 */
export function contactCardText(
  hive: PatchworkHive | undefined
): Promise<string | undefined> {
  if (!hive) return Promise.resolve(undefined);
  let text = cardTexts.get(hive);
  if (!text) {
    text = hive.contactCard().then(
      (bytes) => {
        let binary = "";
        for (const byte of bytes) binary += String.fromCharCode(byte);
        return btoa(binary);
      },
      () => {
        // asked again next time
        cardTexts.delete(hive);
        return undefined;
      }
    );
    cardTexts.set(hive, text);
  }
  return text;
}

/** Called with this device's access after keyhive learns something. */
export type AccessListener = (hasAccess: boolean) => void;

/**
 * One `onChange` listener per hive, fanned out to every watched doc. A burst
 * of changes (they arrive in batches) is coalesced into one pass that checks
 * each watched doc's access once, however many views show it.
 */
class AccessWatcher {
  readonly #hive: PatchworkHive;
  readonly #listeners = new Map<AutomergeUrl, Set<AccessListener>>();
  #detach: (() => void) | undefined;
  #draining = false;
  #dirty = false;

  constructor(hive: PatchworkHive) {
    this.#hive = hive;
  }

  watch(url: AutomergeUrl, listener: AccessListener): () => void {
    let listeners = this.#listeners.get(url);
    if (!listeners) this.#listeners.set(url, (listeners = new Set()));
    listeners.add(listener);
    this.#detach ??= this.#hive.onChange(this.#onChange);

    return () => {
      listeners.delete(listener);
      if (listeners.size === 0 && this.#listeners.get(url) === listeners) {
        this.#listeners.delete(url);
      }
      if (this.#listeners.size === 0 && this.#detach) {
        this.#detach();
        this.#detach = undefined;
      }
    };
  }

  /** Check every watched doc again, as if keyhive had changed. */
  recheck(): void {
    if (this.#listeners.size) this.#onChange();
  }

  #onChange = () => {
    this.#dirty = true;
    if (this.#draining) return;
    this.#draining = true;
    // A macrotask, so the whole synchronous-and-microtask burst lands first.
    setTimeout(() => void this.#drain(), 0);
  };

  // Ops that arrive mid-pass mark the watcher dirty and get one more pass.
  async #drain(): Promise<void> {
    try {
      while (this.#dirty) {
        this.#dirty = false;
        const urls = [...this.#listeners.keys()];
        await Promise.all(urls.map((url) => this.#check(url)));
      }
    } finally {
      this.#draining = false;
    }
  }

  async #check(url: AutomergeUrl): Promise<void> {
    let hasAccess: boolean;
    try {
      hasAccess = await hasActiveAccess(this.#hive, url);
    } catch {
      // Leave every view as it is; the next change checks again.
      return;
    }
    // Views that stopped watching during the check don't hear about it.
    const listeners = this.#listeners.get(url);
    if (!listeners) return;
    for (const listener of [...listeners]) {
      if (listeners.has(listener)) listener(hasAccess);
    }
  }
}

const watchers = new WeakMap<PatchworkHive, AccessWatcher>();
// every watcher, for publicAccessChanged; there's one per hive, so a handful
const allWatchers = new Set<AccessWatcher>();

function watcherFor(hive: PatchworkHive): AccessWatcher {
  let watcher = watchers.get(hive);
  if (!watcher) {
    watchers.set(hive, (watcher = new AccessWatcher(hive)));
    allWatchers.add(watcher);
  }
  return watcher;
}

/**
 * Gates a mount on the active identity's access to `url`, and keeps watching
 * that access for as long as the mount lives: the watch is released by
 * `teardowns`, and every later access check is reported to `onChange`.
 *
 * Resolves true when the view may mount — there's no hive, `url` is a legacy
 * (padded-zero) doc keyhive doesn't govern, or access is granted. A failed
 * check counts as no access; the next change checks again.
 */
export async function gateOnAccess(
  hive: PatchworkHive | undefined,
  url: AutomergeUrl,
  teardowns: Teardowns,
  onChange: AccessListener
): Promise<boolean> {
  if (!hive || !isKeyhiveDoc(url)) return true;

  // Watch before the first check, so a grant that lands while it's in flight
  // isn't lost between a stale "no" and the subscription.
  let latestAccess: boolean | undefined;
  teardowns.add(
    watcherFor(hive).watch(url, (hasAccess) => {
      latestAccess = hasAccess;
      onChange(hasAccess);
    })
  );

  try {
    const access = await hasActiveAccess(hive, url);
    return latestAccess ?? access;
  } catch {
    return latestAccess ?? false;
  }
}
