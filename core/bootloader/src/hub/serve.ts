// The automerge worker's end of a tab's port: backend calls go to the hub's
// backend, sessions stream their events back, and keyhive questions go to the
// hub's keyhive. When the tab dies (its Web Lock is released) everything it
// had open is closed.

import type {
  SedimentreeBackend,
  SedimentreeSession,
} from "@automerge/automerge-repo/sedimentree";
import {
  parseAutomergeUrl,
  type AutomergeUrl,
} from "@automerge/automerge-repo/slim";
import type { EphemeralSession } from "@automerge/automerge-repo-subduction";
import { serializeError } from "./port-backend.js";
import type {
  BackendCall,
  ClientMessage,
  DocKeyhiveCall,
  HubInfo,
  HubMessage,
} from "./protocol.js";

/** What the hub's keyhive answers for tabs. */
export interface HubHive {
  readonly id: string;
  canRead(documentId: Uint8Array): Promise<boolean>;
  canWrite(documentId: Uint8Array): Promise<boolean>;
  onChange(listener: () => void): () => void;
  /** A contact card for this device, with a new prekey. */
  contactCard(): Promise<Uint8Array>;
  /** Take in someone's contact card and return their keyhive id. */
  receiveContactCard(card: Uint8Array): Promise<string>;
  /** Answer `call` about the document `session`, one of the backend's, has open. */
  docKeyhive(
    session: SedimentreeSession,
    call: DocKeyhiveCall
  ): Promise<unknown>;
}

export type ServeOptions = {
  backend: SedimentreeBackend;
  peerId: string;
  hive?: HubHive;
  /** The worker's connection to the sync server. */
  status?: {
    connected(): boolean;
    subscribe(listener: (connected: boolean) => void): () => void;
    /** The peers the worker is connected to (the sync server), hex. */
    peers(): Promise<string[]>;
    /** Cut or restore the worker's link to the sync server. */
    setOffline(offline: boolean): Promise<void>;
  };
  log?: (...args: unknown[]) => void;
  /** Called once the tab has gone and its sessions are closed. */
  onGone?: () => void;
};

/** Serve the tab on the other end of `port` until it goes away. */
export function serveClient(port: MessagePort, options: ServeOptions): void {
  const { backend, peerId, hive, status, log = () => {}, onGone } = options;
  const sessions = new Map<number, SedimentreeSession>();
  let unsubscribeHive: (() => void) | undefined;
  let unsubscribeStatus: (() => void) | undefined;
  let gone = false;

  const send = (message: HubMessage) => {
    if (!gone) port.postMessage(message);
  };

  const goodbye = () => {
    if (gone) return;
    gone = true;
    log(`tab gone, closing ${sessions.size} session(s)`);
    for (const session of sessions.values()) void session.close();
    sessions.clear();
    unsubscribeHive?.();
    unsubscribeStatus?.();
    port.close();
    onGone?.();
  };

  const open = (id: number, session: SedimentreeSession) => {
    sessions.set(id, session);
    void (async () => {
      try {
        for await (const event of session.events) {
          if (sessions.get(id) !== session) return;
          send({ type: "event", session: id, event });
        }
        if (sessions.get(id) === session) send({ type: "end", session: id });
      } catch (error) {
        if (sessions.get(id) === session) {
          send({ type: "end", session: id, error: serializeError(error) });
        }
      } finally {
        if (sessions.get(id) === session) sessions.delete(id);
      }
    })();
  };

  const answer = async (body: BackendCall): Promise<unknown> => {
    switch (body.op) {
      case "create":
        return backend.create(
          body.records,
          body.documentId ? { documentId: body.documentId } : undefined
        );
      case "store":
        return backend.store(body.documentId, body.records);
      case "flush":
        return backend.flush(body.ids);
      case "deleteLocal":
        return backend.deleteLocal(body.documentId);
      case "publishEphemeral": {
        const session = sessions.get(body.session);
        if (!session) throw new Error(`no session ${body.session}`);
        if (!publishes(session)) {
          throw new Error("this worker's backend has no ephemeral messaging");
        }
        return session.publishEphemeral(body.bytes);
      }
      case "serverPeers":
        return status?.peers() ?? [];
      case "setOffline":
        if (!status) throw new Error("this worker has no sync server link");
        return status.setOffline(body.offline);
      case "info":
        return {
          peerId,
          hive: hive ? { id: hive.id } : null,
        } satisfies HubInfo;
      case "hive": {
        if (!hive) throw new Error("this worker has no keyhive");
        if (body.method === "contactCard") return hive.contactCard();
        if (body.method === "receiveContactCard") {
          return hive.receiveContactCard(body.card);
        }
        const id = parseAutomergeUrl(body.url as AutomergeUrl).binaryDocumentId;
        return body.method === "canRead" ? hive.canRead(id) : hive.canWrite(id);
      }
      case "docKeyhive": {
        if (!hive) throw new Error("this worker has no keyhive");
        const session = sessions.get(body.session);
        if (!session) throw new Error(`no session ${body.session}`);
        return hive.docKeyhive(session, body.call);
      }
    }
  };

  port.onmessage = (event) => {
    const message = event.data as ClientMessage;
    switch (message.type) {
      case "hello":
        // the tab holds this lock while it lives, so it's ours once it's gone
        void navigator.locks.request(message.lock, goodbye);
        unsubscribeHive ??= hive?.onChange(() => send({ type: "hive-change" }));
        if (status && !unsubscribeStatus) {
          send({ type: "status", connected: status.connected() });
          unsubscribeStatus = status.subscribe((connected) =>
            send({ type: "status", connected })
          );
        }
        return;
      case "call":
        answer(message.body).then(
          (value) => send({ type: "reply", call: message.call, value }),
          (error) =>
            send({
              type: "reply",
              call: message.call,
              error: serializeError(error),
            })
        );
        return;
      case "open":
        void sessions.get(message.session)?.close();
        open(message.session, backend.open(message.documentId));
        return;
      case "close": {
        const session = sessions.get(message.session);
        sessions.delete(message.session);
        void session?.close();
        return;
      }
    }
  };
  port.start();
}

/** Whether `session` is one the ephemeral extension can publish on. */
function publishes(session: SedimentreeSession): session is EphemeralSession {
  return (
    typeof (session as Partial<EphemeralSession>).publishEphemeral ===
    "function"
  );
}
