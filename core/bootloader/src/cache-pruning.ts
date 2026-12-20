// The service worker keeps every resolved asset it serves, under its exact
// URL: `/automerge%3A<id>%23<heads>/<path>`, a file of a folder doc at given
// heads. Those URLs are immutable, so nothing ever replaces an entry, and a
// package published often leaves a full copy of every build it was loaded
// at: gigabytes, for a big one. This picks out the entries of versions that
// have been superseded, so the worker can drop them. A dropped entry costs
// little if it's asked for again: the resolver rebuilds it from local
// storage, network or not.

/** How many versions of each doc to keep: the newest, and the one before it (a tab still on the old build). */
export const KEEP_VERSIONS = 2;

/**
 * The doc and heads an asset's cache key names, or undefined if it isn't a
 * resolved asset at heads (the app shell, a passthrough fetch, another
 * origin, a URL without heads).
 */
export function assetVersion(
  requestUrl: string,
  origin: string
): { documentId: string; heads: string } | undefined {
  let url: URL;
  try {
    url = new URL(requestUrl);
  } catch {
    return undefined;
  }
  if (url.origin !== origin) return undefined;
  let special: string;
  try {
    special = decodeURIComponent(url.pathname.slice(1));
  } catch {
    return undefined;
  }
  const match = /^automerge:([^#/]+)#([^/]+)(?:\/|$)/.exec(special);
  if (!match) return undefined;
  return { documentId: match[1], heads: match[2] };
}

/**
 * The cache keys (request URLs, in the cache's order) of superseded versions:
 * for each doc, every version but the `keep` newest. A cache lists its keys
 * in the order they were stored, so the newest are last.
 */
export function supersededAssetKeys(
  requestUrls: readonly string[],
  origin: string,
  keep = KEEP_VERSIONS
): string[] {
  const keptHeads = new Map<string, string[]>();
  const superseded: string[] = [];
  for (let i = requestUrls.length - 1; i >= 0; i--) {
    const version = assetVersion(requestUrls[i], origin);
    if (!version) continue;
    let heads = keptHeads.get(version.documentId);
    if (!heads) keptHeads.set(version.documentId, (heads = []));
    if (heads.includes(version.heads)) continue;
    if (heads.length < keep) heads.push(version.heads);
    else superseded.push(requestUrls[i]);
  }
  return superseded.reverse();
}
