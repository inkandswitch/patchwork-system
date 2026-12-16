// `handle.keyhive()` for a tab's handles. Keyhive lives in the automerge
// worker, so each call goes there on the document's session and is answered
// by the worker's own `handle.keyhive()` for that document (see serve.ts).

import {
  defineExtension,
  type SedimentreeSession,
} from "@automerge/automerge-repo/sedimentree";
import type { PatchworkDocHive } from "@inkandswitch/patchwork-filesystem";
import type { DocKeyhiveCall } from "./protocol.js";

/** What the extension needs of a PortBackend session. */
export interface PortKeyhiveSession extends SedimentreeSession {
  /** Ask the worker's keyhive about this session's document. */
  docKeyhive(call: DocKeyhiveCall): Promise<unknown>;
}

export interface PortKeyhiveSpec {
  session: PortKeyhiveSession;
  members: {
    /** Keyhive membership of the handle's document. Throws once it's closed. */
    keyhive(): PatchworkDocHive;
  };
}

export const portKeyhive = defineExtension<PortKeyhiveSpec>({
  members: {
    keyhive(context) {
      context.requireSession();
      // the session is looked up on every call: one that's closed since
      // rejects, as the worker's own handles do
      const call = <T>(body: DocKeyhiveCall) =>
        Promise.resolve()
          .then(() => context.requireSession().docKeyhive(body))
          .then((value) => value as T);
      return {
        addMember: (id, power) => call({ method: "addMember", id, power }),
        addMemberFromContactCard: (card, power) =>
          call({ method: "addMemberFromContactCard", card, power }),
        revokeMember: (id) => call({ method: "revokeMember", id }),
        members: () => call({ method: "members" }),
        accessFor: (id) => call({ method: "accessFor", id }),
        myAccess: () => call({ method: "myAccess" }),
        pendingCount: () => call({ method: "pendingCount" }),
        publicAccess: () => call({ method: "publicAccess" }),
        setPublicAccess: (level) => call({ method: "setPublicAccess", level }),
      };
    },
  },
});
