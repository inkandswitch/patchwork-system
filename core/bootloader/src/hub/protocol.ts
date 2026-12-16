// What a tab and the automerge worker say to each other over a MessagePort.
// The worker holds the one sedimentree backend for the origin (its IndexedDB,
// its socket to the sync server, its keyhive); each tab's Repo runs on a
// PortBackend that forwards to it. See docs/bootloader.html#hub.

import type {
  BackendOperation,
  ExtensionEvent,
  RecordBatch,
  SedimentreeEvent,
  SedimentreeId,
} from "@automerge/automerge-repo/sedimentree";
import type {
  HivePower,
  HivePublicAccess,
} from "@inkandswitch/patchwork-filesystem";

export type BackendCall =
  | { op: "create"; records: RecordBatch; documentId?: SedimentreeId }
  | { op: "store"; documentId: SedimentreeId; records: RecordBatch }
  | { op: "flush"; ids?: SedimentreeId[] }
  | { op: "deleteLocal"; documentId: SedimentreeId }
  /** An encoded `EphemeralEnvelope`, as the ephemeral extension hands it over. */
  | { op: "publishEphemeral"; session: number; bytes: Uint8Array }
  /** Ask the worker's keyhive about this device's access to `url`. */
  | { op: "hive"; method: "canRead" | "canWrite"; url: string }
  /** A contact card for this device, with a new prekey. */
  | { op: "hive"; method: "contactCard" }
  /** Take in someone's contact card; answers with their keyhive id. */
  | { op: "hive"; method: "receiveContactCard"; card: Uint8Array }
  /** `handle.keyhive()` on the document a session has open. */
  | { op: "docKeyhive"; session: number; call: DocKeyhiveCall }
  | { op: "info" }
  /** The peers the worker is connected to: the sync server's id, hex. */
  | { op: "serverPeers" }
  /** Cut or restore the worker's link to the sync server (bench, dev). */
  | { op: "setOffline"; offline: boolean };

/**
 * A `PatchworkDocHive` method and its arguments. Agents are keyhive ids
 * (`0x` and hex) and contact cards their bytes: keyhive's own objects live in
 * the worker's wasm memory and can't be posted.
 */
export type DocKeyhiveCall =
  | { method: "addMember"; id: string; power: HivePower }
  | { method: "addMemberFromContactCard"; card: Uint8Array; power: HivePower }
  | { method: "revokeMember"; id: string }
  | { method: "members" }
  | { method: "accessFor"; id: string }
  | { method: "myAccess" }
  | { method: "pendingCount" }
  | { method: "publicAccess" }
  | { method: "setPublicAccess"; level: HivePublicAccess };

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
  /** Keyhive learned something that may change what this device can open. */
  | { type: "hive-change" }
  /** Whether the worker is connected to the sync server; sent on every change. */
  | { type: "status"; connected: boolean };

/** Who the worker is. */
export type HubInfo = {
  /** The hex verifying key it signs as, towards the sync server. */
  peerId: string;
  /** Its keyhive identity, as keyhive writes it (`0x` and hex). */
  hive: { id: string } | null;
};
