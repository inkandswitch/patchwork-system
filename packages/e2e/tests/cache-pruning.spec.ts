import { expect, test } from "@playwright/test";
import { navigate, reload, waitForRepoReady } from "./helpers.js";

/**
 * The service worker caches each resolved asset under its exact heads, so a
 * new version of a doc's files is stored beside the old ones. It keeps the
 * two most recently stored versions of each doc and drops the rest (see
 * core/bootloader/src/cache-pruning.ts): here a directory doc's file is
 * fetched at three versions, and the first one's entry goes. Fetched again,
 * it resolves anew.
 */

test("the service worker drops cached assets of superseded versions", async ({
  page,
  browserName,
}) => {
  test.skip(
    browserName !== "chromium",
    "service-worker fetches of automerge urls are only reliable on chromium (see install-tool)"
  );
  test.setTimeout(180_000);

  await navigate(page, "/", { timeout: 120_000 });
  await waitForRepoReady(page);
  // The first load can come before the worker controls the page.
  await reload(page);
  await waitForRepoReady(page);

  const versions = await page.evaluate(async () => {
    const handle = window.repo.create<Record<string, unknown>>();
    const urls: string[] = [];
    for (const n of [1, 2, 3]) {
      handle.change((d) => {
        d["@patchwork"] = { type: "directory" };
        d["a.js"] = {
          content: `export default ${n};`,
          mimeType: "text/javascript",
        };
      });
      const url = `/${encodeURIComponent(handle.view(handle.heads()).url)}/a.js`;
      const response = await fetch(url);
      if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
      if ((await response.text()) !== `export default ${n};`) {
        throw new Error(`${url}: wrong content`);
      }
      urls.push(new URL(url, location.href).href);
    }
    return urls;
  });

  const cachedVersions = () =>
    page.evaluate(async (urls) => {
      const cache = await caches.open("patchwork");
      return Promise.all(urls.map(async (u) => !!(await cache.match(u))));
    }, versions);

  await expect
    .poll(cachedVersions, { timeout: 30_000 })
    .toEqual([false, true, true]);

  // A dropped version still loads: it's resolved again.
  const again = await page.evaluate(
    async (url) => (await fetch(url)).text(),
    versions[0]
  );
  expect(again).toBe("export default 1;");
});
