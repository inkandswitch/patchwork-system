// @vitest-environment happy-dom
//
// The router keeps the root view and the tab's title in step with the hash.
import { Repo, type AutomergeUrl } from "@automerge/automerge-repo";
import {
  packages,
  type LivePlugin,
} from "@inkandswitch/patchwork-filesystem";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createDocOfType, createRouter } from "../src/router.js";

const SITE = "Site";
type Note = { "@patchwork": { type: string }; title: string };

// The database is global, so each test takes out what it added.
const added: string[] = [];

function addPackage(key: string, plugins: LivePlugin[]) {
  added.push(key);
  packages.add({
    key,
    version: "1",
    importUrl: key,
    plugins,
    addedBy: { by: "js", url: key, stack: "" },
  });
}

function addNote(id: string) {
  addPackage(`test://${id}`, [
    {
      type: "patchwork:datatype",
      id,
      name: "Note",
      load: async () => ({
        init(doc: Note) {
          doc.title = "Untitled";
        },
        getTitle: (doc: Note) => doc.title,
      }),
    },
  ]);
}

const ticks = async (n = 5) => {
  for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0));
};

// hashchange is dispatched on a timer, so let it land before going on.
const go = async (hash: string) => {
  location.hash = hash;
  await ticks();
};

let repo: Repo;
let root: HTMLElement;
let account: AutomergeUrl;
// Lookups for these urls wait until the test lets them through.
let held: Map<AutomergeUrl, Promise<void>>;
const listeners: [string, EventListenerOrEventListenerObject][] = [];

async function note(title: string): Promise<AutomergeUrl> {
  return (
    await repo.create<Note>({
      "@patchwork": { type: "router-test-note" },
      title,
    })
  ).url;
}

function hold(url: AutomergeUrl): () => void {
  let release!: () => void;
  held.set(url, new Promise<void>((resolve) => (release = resolve)));
  return release;
}

// `null` names no frame tool, so the router picks one.
function start(frameToolId: string | null = "home-frame") {
  const lookups = {
    async find(url: AutomergeUrl) {
      await held.get(url);
      return repo.find(url);
    },
  };
  const router = createRouter({
    rootElement: root,
    repo: lookups as any,
    accountDocHandle: { url: account, doc: () => ({}) } as any,
    siteTitle: SITE,
    frameToolId: frameToolId ?? undefined,
  });
  // The frame has mounted: from here on the router opens the hash's document.
  void router.route();
  return router;
}

function open(url: AutomergeUrl) {
  root.dispatchEvent(
    new CustomEvent("patchwork:open-document", { detail: { url } })
  );
}

beforeEach(async () => {
  await go("");
  addNote("router-test-note");
  document.title = SITE;
  repo = new Repo();
  account = (await repo.create({})).url;
  held = new Map();
  root = document.createElement("div");
  document.body.append(root);
  const add = window.addEventListener.bind(window);
  vi.spyOn(window, "addEventListener").mockImplementation(
    (type: string, listener: any, options?: any) => {
      listeners.push([type, listener]);
      add(type, listener, options);
    }
  );
});

afterEach(async () => {
  for (const key of added.splice(0)) packages.remove(key);
  vi.restoreAllMocks();
  for (const [type, listener] of listeners.splice(0)) {
    window.removeEventListener(type, listener);
  }
  root.remove();
  await repo.shutdown();
});

describe("the tab's title", () => {
  it("names the document that was opened", async () => {
    start();
    open(await note("Apples"));
    await vi.waitFor(() => expect(document.title).toBe(`Apples | ${SITE}`));
  });

  it("isn't taken by a slower lookup for a document opened earlier", async () => {
    start();
    const apples = await note("Apples");
    const pears = await note("Pears");
    const releaseApples = hold(apples);
    open(apples);
    await ticks();
    open(pears);
    await vi.waitFor(() => expect(document.title).toBe(`Pears | ${SITE}`));
    releaseApples();
    await ticks(20);
    expect(document.title).toBe(`Pears | ${SITE}`);
  });

  it("doesn't keep naming the previous document while the next one loads", async () => {
    start();
    open(await note("Apples"));
    await vi.waitFor(() => expect(document.title).toBe(`Apples | ${SITE}`));
    const pears = await note("Pears");
    hold(pears);
    open(pears);
    await ticks();
    expect(document.title).toBe(SITE);
  });

  it("follows a rename", async () => {
    start();
    const apples = await note("Apples");
    open(apples);
    await vi.waitFor(() => expect(document.title).toBe(`Apples | ${SITE}`));
    await (
      await repo.find<Note>(apples)
    ).change((doc) => {
      doc.title = "Crab apples";
    });
    await vi.waitFor(() =>
      expect(document.title).toBe(`Crab apples | ${SITE}`)
    );
  });

  it("stops following a document once another is open", async () => {
    start();
    const apples = await note("Apples");
    open(apples);
    await vi.waitFor(() => expect(document.title).toBe(`Apples | ${SITE}`));
    open(await note("Pears"));
    await vi.waitFor(() => expect(document.title).toBe(`Pears | ${SITE}`));
    await (
      await repo.find<Note>(apples)
    ).change((doc) => {
      doc.title = "Crab apples";
    });
    await ticks(20);
    expect(document.title).toBe(`Pears | ${SITE}`);
  });

  it("names a document whose datatype is added after it opened", async () => {
    start();
    const plum = (
      await repo.create({
        "@patchwork": { type: "router-test-late" },
        title: "Plum",
      })
    ).url;
    open(plum);
    await ticks(20);
    expect(document.title).toBe(SITE);
    addNote("router-test-late");
    await vi.waitFor(() => expect(document.title).toBe(`Plum | ${SITE}`));
  });

  it("goes back to the site's name when no document is open", async () => {
    start();
    open(await note("Apples"));
    await vi.waitFor(() => expect(document.title).toBe(`Apples | ${SITE}`));
    await go("");
    await vi.waitFor(() => expect(document.title).toBe(SITE));
  });
});

describe("the root view", () => {
  it("goes back to the home frame when the hash names no frame", async () => {
    const pears = await note("Pears");
    await go(`frame=other-frame&doc=${pears}`);
    start();
    expect(root.getAttribute("tool-id")).toBe("other-frame");
    expect(root.getAttribute("doc-url")).toBe(pears);
    await go(`doc=${pears}`);
    expect(root.getAttribute("tool-id")).toBe("home-frame");
    expect(root.getAttribute("doc-url")).toBe(account);
  });

  it("mounts the first listed frame tool when nothing names one", async () => {
    addPackage("test://frames", [
      { type: "patchwork:tool", id: "hidden-frame", tags: ["frame-tool"], unlisted: true },
      { type: "patchwork:tool", id: "plain-tool" },
      { type: "patchwork:tool", id: "listed-frame", tags: ["frame-tool"] },
    ]);
    start(null);
    expect(root.getAttribute("tool-id")).toBe("listed-frame");
  });

  it("keeps the package a tool comes from in the hash, and opens with it", async () => {
    start();
    const apples = note("Apples");
    const opened: unknown[] = [];
    root.addEventListener("patchwork:open-document", (event) =>
      opened.push((event as CustomEvent).detail)
    );
    const packageUrl = "https://x.test/p/?a=1&b=2";
    root.dispatchEvent(
      new CustomEvent("patchwork:open-document", {
        detail: { url: apples, toolId: "md", packageUrl },
      })
    );
    await ticks();
    const params = new URLSearchParams(location.hash.slice(1));
    expect(params.get("tool")).toBe("md");
    expect(params.get("package")).toBe(packageUrl);
    expect(opened.at(-1)).toMatchObject({ url: apples, toolId: "md", packageUrl });

    open(apples);
    await ticks();
    expect(new URLSearchParams(location.hash.slice(1)).has("package")).toBe(false);
  });

  it("rewrites a bare automerge url to a doc= link", async () => {
    start();
    const apples = await note("Apples");
    await go(apples);
    await vi.waitFor(() => expect(location.hash).toBe(`#doc=${apples}`));
    await vi.waitFor(() => expect(document.title).toBe(`Apples | ${SITE}`));
  });
});

describe("createDocOfType", () => {
  type Fruit = Note & { colour?: string };
  const never = new Promise<void>(() => {});

  it("waits for a datatype added later", async () => {
    let made: Awaited<ReturnType<typeof createDocOfType<Fruit>>> | undefined;
    void createDocOfType<Fruit>(repo, "router-test-later", never, (doc) => {
      doc.colour = "yellow";
    }).then((handle) => (made = handle));
    await ticks(20);
    expect(made).toBeUndefined();
    addNote("router-test-later");
    await vi.waitFor(() => expect(made).toBeDefined());
    expect(made!.doc()).toMatchObject({
      "@patchwork": { type: "router-test-later" },
      title: "Untitled",
      colour: "yellow",
    });
  });

  it("rejects for a datatype that never arrives once loading is done", async () => {
    let done!: () => void;
    const loaded = new Promise<void>((resolve) => (done = resolve));
    const made = createDocOfType(repo, "router-test-nowhere", loaded);
    done();
    await expect(made).rejects.toThrow('no datatype "router-test-nowhere"');
  });
});
