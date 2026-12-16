import {
  parseAutomergeUrl,
  type AutomergeUrl,
} from "@automerge/automerge-repo/slim";

/**
 * What a tab can ask of keyhive. Keyhive itself lives in the automerge worker,
 * which holds the only copy of its state; a tab reaches it through this.
 */
export interface PatchworkHive {
  /** This device's keyhive identity, as keyhive writes it (`0x` and hex). */
  readonly id: string;
  /** Whether this device may read the document at `url`. */
  canRead(url: AutomergeUrl): Promise<boolean>;
  /** Whether this device may change the document at `url`. */
  canWrite(url: AutomergeUrl): Promise<boolean>;
  /** Calls `listener` whenever keyhive learns something that may change access. */
  onChange(listener: () => void): () => void;
  /**
   * A contact card for this device, with a new prekey: give it to someone
   * who has a document, for them to add this device as a member.
   */
  contactCard(): Promise<Uint8Array>;
  /**
   * Take in someone's contact card without granting them anything, and
   * return their keyhive id. Keyhive keeps them, across restarts, so
   * `addMember(id, …)` works for them on any document from then on.
   */
  receiveContactCard(card: Uint8Array): Promise<string>;
}

/** How much a member may do with a document, least first. */
export type HivePower = "relay" | "read" | "edit" | "admin";

/**
 * What anyone with Patchwork's public keys may do with a document. Every
 * Patchwork worker holds the keys, and so does pushwork for "read".
 */
export type HivePublicAccess = "none" | "read" | "edit";

/** Someone with access to a document. */
export type HiveMember = {
  /** Their keyhive identity (`0x` and hex). */
  id: string;
  power: HivePower;
};

/**
 * Keyhive membership of one document: what `handle.keyhive()` gives in a
 * tab. The worker does the work. Every call rejects once the document is
 * closed.
 */
export interface PatchworkDocHive {
  /** Grant access to someone keyhive already knows, by their `id`. */
  addMember(id: string, power: HivePower): Promise<void>;
  /**
   * Take in someone's contact card (from `hive.contactCard()`), grant them
   * access, and return their keyhive id.
   */
  addMemberFromContactCard(card: Uint8Array, power: HivePower): Promise<string>;
  /**
   * Revoke a member's access. Writes the worker hasn't stored yet aren't
   * covered by the revocation.
   */
  revokeMember(id: string): Promise<void>;
  /**
   * Everyone with access, directly or through groups. Those whose contact
   * card this device has never received are left out, and so are the public
   * groups (see `publicAccess`).
   */
  members(): Promise<HiveMember[]>;
  /** `id`'s access, or `undefined` if they have none. */
  accessFor(id: string): Promise<HivePower | undefined>;
  /** This device's access, or `undefined` if it has none. */
  myAccess(): Promise<HivePower | undefined>;
  /** How many records of the document can't be decrypted yet. */
  pendingCount(): Promise<number>;
  /** What the public may do with it: what `setPublicAccess` last set. */
  publicAccess(): Promise<HivePublicAccess>;
  /**
   * Make it readable or editable by anyone with Patchwork's public keys, or
   * private again with "none". An editable document is readable with the
   * read key as well. Needs Admin.
   */
  setPublicAccess(level: HivePublicAccess): Promise<void>;
}

/**
 * `handle.keyhive()`, for a handle of a tab's Repo: `undefined` on a Repo
 * whose backend has no keyhive. Handles are usually typed without their
 * backend's extensions, so this saves a cast.
 */
export function docHive(handle: object): PatchworkDocHive | undefined {
  const { keyhive } = handle as { keyhive?: () => PatchworkDocHive };
  return typeof keyhive === "function" ? keyhive.call(handle) : undefined;
}

/**
 * Whether `url` names a document keyhive minted. Automerge-repo 3 ids are 32
 * bytes; an id carried over from repo 2 is 16 bytes, zero-padded to 32 by
 * `normalizeDocumentId`, so it is the zero tail that says it predates keyhive.
 */
export function isKeyhiveDoc(url: AutomergeUrl): boolean {
  try {
    const { binaryDocumentId } = parseAutomergeUrl(url);
    return (
      binaryDocumentId.length >= 32 &&
      binaryDocumentId.subarray(16, 32).some((byte) => byte !== 0)
    );
  } catch {
    return false;
  }
}
