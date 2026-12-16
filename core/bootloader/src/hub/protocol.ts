// What a tab and the automerge worker say to each other over a MessagePort.
// The worker holds the one sedimentree backend for the origin (its IndexedDB,
// its socket to the sync server); each tab's Repo runs on a PortBackend that
// forwards to it. See docs/bootloader.html#hub.

import type { AutomergeUrl } from "@automerge/automerge-repo/slim";
import type { KeyhivePower } from "@inkandswitch/patchwork-filesystem";
import type {
  BackendOperation,
  ExtensionEvent,
  RecordBatch,
  SedimentreeEvent,
  SedimentreeId,
} from "@automerge/automerge-repo/sedimentree";

export type BackendCall =
  | { op: "create"; records: RecordBatch; documentId?: SedimentreeId }
  | { op: "store"; documentId: SedimentreeId; records: RecordBatch }
  | { op: "flush"; ids?: SedimentreeId[] }
  | { op: "deleteLocal"; documentId: SedimentreeId }
  /** An encoded `EphemeralEnvelope`, as the ephemeral extension hands it over. */
  | { op: "publishEphemeral"; session: number; bytes: Uint8Array }
  /** A call on the worker's keyhive; a site without one refuses it. */
  | { op: "hive"; call: HiveCall }
  | { op: "info" }
  /** The peers the worker is connected to: the sync server's id, hex. */
  | { op: "serverPeers" }
  /** Cut or restore the worker's link to the sync server (bench, dev). */
  | { op: "setOffline"; offline: boolean };

/** Tab → worker. */
export type ClientMessage =
  | {
      type: "hello";
      /** A Web Lock the tab holds for as long as it lives. */
      lock: string;
    }
  | { type: "call"; call: number; body: BackendCall }
  | {
      type: "open";
      session: number;
      documentId: SedimentreeId;
    }
  | { type: "close"; session: number };

export type SerializedError = {
  message: string;
  name?: string;
  operation?: BackendOperation;
  code?: string;
  retryable?: boolean;
};

/** Worker → tab. */
export type HubMessage =
  | { type: "reply"; call: number; value?: unknown; error?: SerializedError }
  /** A session's event: the core ones, and extensions' (ephemeral messages). */
  | {
      type: "event";
      session: number;
      event: SedimentreeEvent | ExtensionEvent;
    }
  | { type: "end"; session: number; error?: SerializedError }
  /** Whether the worker is connected to the sync server; sent on every change. */
  | { type: "status"; connected: boolean }
  /** The worker's keyhive learned something that may change access. */
  | { type: "hive-change" };

/** One `PatchworkHive` method and its arguments, as a tab asks it. */
export type HiveCall =
  | { method: "contactCard" }
  | { method: "canRead"; url: AutomergeUrl }
  | { method: "access"; url: AutomergeUrl }
  | { method: "members"; url: AutomergeUrl }
  | {
      method: "addMember";
      url: AutomergeUrl;
      contactCard: Uint8Array;
      power: KeyhivePower;
    }
  | { method: "revokeMember"; url: AutomergeUrl; id: string }
  | { method: "publish"; url: AutomergeUrl }
  | { method: "unpublish"; url: AutomergeUrl; key: Uint8Array }
  | { method: "importPublishedKey"; key: Uint8Array };

/** Who the worker is. */
export type HubInfo = {
  /** The hex verifying key it signs as, towards the sync server. */
  peerId: string;
  /** The worker's keyhive identity (hex), or null on a site without one. */
  hive: { id: string } | null;
};
