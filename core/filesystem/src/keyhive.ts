import {
  parseAutomergeUrl,
  type AutomergeUrl,
} from "@automerge/automerge-repo/slim";

/** A keyhive power over a document or group, weakest first. */
export type KeyhivePower = "Relay" | "Read" | "Edit" | "Admin";

/**
 * What a tab can ask of this device's keyhive, which lives in the automerge
 * worker next to the one backend on the origin: every call goes there.
 * Structural, so tools and this package take no keyhive dependency.
 *
 * Identities are verifying keys, hex: the same as a peer's Subduction id.
 */
export interface PatchworkHive {
  /** This device's keyhive identity: its verifying key, hex. */
  readonly id: string;
  /** This device's contact card, for someone who will add it to a document. */
  contactCard(): Promise<Uint8Array>;
  /**
   * Whether this device may read the document at `url`: it was granted
   * access, or a published key it imported reaches it.
   */
  canRead(url: AutomergeUrl): Promise<boolean>;
  /** This device's own power over the document at `url`, if any. */
  access(url: AutomergeUrl): Promise<KeyhivePower | undefined>;
  /** Who has access to the document at `url`, directly or through groups. */
  members(url: AutomergeUrl): Promise<{ id: string; power: KeyhivePower }[]>;
  /** Give the holder of `contactCard` `power` over the document at `url`. */
  addMember(
    url: AutomergeUrl,
    contactCard: Uint8Array,
    power: KeyhivePower
  ): Promise<void>;
  /** Take back what `id` was given over the document at `url`. */
  revokeMember(url: AutomergeUrl, id: string): Promise<void>;
  /**
   * Give whoever has the returned key read access to the document at `url`,
   * as a link would, and to every document shared with it later. The key is
   * a secret: share it like a password. Withdraw it with {@link unpublish}.
   */
  publish(url: AutomergeUrl): Promise<Uint8Array>;
  /** Withdraw every holder's access through the published key `key`. */
  unpublish(url: AutomergeUrl, key: Uint8Array): Promise<void>;
  /**
   * Read what the published key `key` reaches, on this device. Kept by the
   * worker and imported again on every start.
   */
  importPublishedKey(key: Uint8Array): Promise<void>;
  /** Calls `listener` whenever keyhive learns something that may change access. */
  onChange(listener: () => void): () => void;
}

/**
 * Whether `url` names a document keyhive minted: a 32-byte id, as
 * automerge-repo-keyhive's backend mints for every document it creates.
 *
 * Only meaningful next to a keyhive. automerge-repo 3 mints 32-byte ids
 * without keyhive too, so on a site without one this is true of new documents
 * that keyhive never saw. Ask it only once the site has a keyhive; then a
 * 16-byte id is a document from before automerge-repo 3.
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
