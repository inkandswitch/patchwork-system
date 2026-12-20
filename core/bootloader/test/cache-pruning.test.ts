import { describe, expect, it } from "vitest";
import { assetVersion, supersededAssetKeys } from "../src/cache-pruning.js";

const origin = "https://patchwork.example";
const asset = (id: string, heads: string, path = "assets/index.js") =>
  `${origin}/${encodeURIComponent(`automerge:${id}#${heads}`)}/${path}`;

describe("assetVersion", () => {
  it("reads the doc and heads of a resolved asset", () => {
    expect(assetVersion(asset("pkgA", "h1|h2"), origin)).toEqual({
      documentId: "pkgA",
      heads: "h1|h2",
    });
  });

  it("reads a doc's root, with no path", () => {
    expect(
      assetVersion(
        `${origin}/${encodeURIComponent("automerge:pkgA#h1")}/`,
        origin
      )
    ).toEqual({ documentId: "pkgA", heads: "h1" });
  });

  it("ignores what isn't an asset at heads", () => {
    expect(assetVersion(`${origin}/`, origin)).toBeUndefined();
    expect(assetVersion(`${origin}/index.html`, origin)).toBeUndefined();
    expect(
      assetVersion(
        `${origin}/${encodeURIComponent("automerge:pkgA")}/x.js`,
        origin
      )
    ).toBeUndefined();
    expect(
      assetVersion(
        asset("pkgA", "h1").replace(origin, "https://elsewhere"),
        origin
      )
    ).toBeUndefined();
    expect(assetVersion("https://cdn.example/lib.js", origin)).toBeUndefined();
  });
});

describe("supersededAssetKeys", () => {
  it("keeps the two newest versions of each doc", () => {
    const keys = [
      `${origin}/`,
      asset("pkgA", "v1"),
      asset("pkgA", "v1", "assets/chunk.js"),
      asset("pkgB", "b1"),
      asset("pkgA", "v2"),
      asset("pkgA", "v3"),
      asset("pkgA", "v3", "assets/chunk.js"),
    ];
    expect(supersededAssetKeys(keys, origin)).toEqual([
      asset("pkgA", "v1"),
      asset("pkgA", "v1", "assets/chunk.js"),
    ]);
  });

  it("goes by the order stored, not the heads", () => {
    // v1 stored again after v2 and v3 (an old tab's lazy chunk): it's newest.
    const keys = [
      asset("pkgA", "v2"),
      asset("pkgA", "v3"),
      asset("pkgA", "v1", "assets/late.js"),
    ];
    expect(supersededAssetKeys(keys, origin)).toEqual([asset("pkgA", "v2")]);
  });

  it("keeps as many versions as asked", () => {
    const keys = [asset("pkgA", "v1"), asset("pkgA", "v2")];
    expect(supersededAssetKeys(keys, origin, 1)).toEqual([asset("pkgA", "v1")]);
    expect(supersededAssetKeys(keys, origin, 2)).toEqual([]);
  });
});
