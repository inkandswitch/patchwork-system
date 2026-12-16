// The worker's socket to the sync server, which can be switched off and on:
// for the bench's offline tests and as a dev escape hatch. Playwright's
// offline switch doesn't reach a SharedWorker's socket, and a
// WebSocketNetworkAdapter can't start again once stopped, so going back
// online starts a new one on the host the backend gave us. It also notes the
// sync server's peer id from the dial, since the backend (keyhive's) doesn't
// expose the subduction instance that knows it.

import type {
  NetworkAdapter,
  NetworkAdapterHost,
} from "@automerge/automerge-repo-subduction";
import {
  WebSocketNetworkAdapter,
  type WebSocketConnectionStatus,
} from "@automerge/automerge-repo-subduction-network-websocket";

export class SwitchableNetwork implements NetworkAdapter {
  readonly url: string;
  #inner: WebSocketNetworkAdapter;
  #unsubscribe: () => void = () => {};
  #host: NetworkAdapterHost | undefined;
  #offline = false;
  #status: WebSocketConnectionStatus = "idle";
  #serverPeerId: string | undefined;
  readonly #serverListeners = new Set<(peerId: string) => void>();
  readonly #listeners = new Set<(status: WebSocketConnectionStatus) => void>();

  constructor(url: string) {
    this.url = url;
    this.#inner = this.#adapter();
  }

  get status(): WebSocketConnectionStatus {
    return this.#status;
  }

  get offline(): boolean {
    return this.#offline;
  }

  /** Called with the status now, then on every change. */
  subscribe(listener: (status: WebSocketConnectionStatus) => void): () => void {
    this.#listeners.add(listener);
    listener(this.#status);
    return () => this.#listeners.delete(listener);
  }

  /**
   * The sync server's peer id (its hex verifying key), once a dial has
   * authenticated it; kept across disconnects.
   */
  get serverPeerId(): string | undefined {
    return this.#serverPeerId;
  }

  /** Called with each sync server peer id the dial authenticates. */
  onServerPeer(listener: (peerId: string) => void): () => void {
    this.#serverListeners.add(listener);
    if (this.#serverPeerId) listener(this.#serverPeerId);
    return () => this.#serverListeners.delete(listener);
  }

  /** Resolves once connected, across retries and offline spells. */
  connected(): Promise<void> {
    return new Promise((resolve) => {
      if (this.#status === "connected") return resolve();
      const off = this.subscribe((status) => {
        if (status !== "connected") return;
        queueMicrotask(off);
        resolve();
      });
    });
  }

  start(host: NetworkAdapterHost): void {
    this.#host = {
      accept: (transport, audience) => host.accept(transport, audience),
      dial: (dialer, options) => {
        const handle = host.dial(dialer, options);
        const note = ({ peerId }: { peerId?: string }) => {
          if (peerId) this.#setServerPeer(peerId);
        };
        note(handle.status);
        handle.subscribe(note);
        return handle;
      },
    };
    this.#inner.start(this.#host);
  }

  stop(): Promise<void> {
    this.#unsubscribe();
    return this.#inner.stop();
  }

  async setOffline(offline: boolean): Promise<void> {
    if (offline === this.#offline) return;
    this.#offline = offline;
    if (offline) {
      this.#unsubscribe();
      await this.#inner.stop();
      this.#set("closed");
      return;
    }
    this.#inner = this.#adapter();
    if (!this.#host) return;
    try {
      this.#inner.start(this.#host);
    } catch {
      // the backend dropped this adapter while we were offline: nothing to dial for
    }
  }

  #adapter(): WebSocketNetworkAdapter {
    const adapter = new WebSocketNetworkAdapter(this.url);
    this.#unsubscribe = adapter.subscribe((status) => this.#set(status));
    return adapter;
  }

  #setServerPeer(peerId: string): void {
    if (peerId === this.#serverPeerId) return;
    this.#serverPeerId = peerId;
    for (const listener of this.#serverListeners) listener(peerId);
  }

  #set(status: WebSocketConnectionStatus): void {
    if (status === this.#status) return;
    this.#status = status;
    for (const listener of this.#listeners) listener(status);
  }
}
