export type AccessState =
  | { readonly status: 'active' }
  | { readonly status: 'reauth_required'; readonly reason: string }
  | { readonly status: 'revoked'; readonly reason: string };

export interface AccessStateReader {
  getSnapshot(): AccessState;
  subscribe(listener: () => void): () => void;
}

export interface AccessStateReporter extends AccessStateReader {
  report(next: AccessState): void;
}

export class AccessStateSignal implements AccessStateReporter {
  private current: AccessState = { status: 'active' };
  private readonly listeners = new Set<() => void>();

  getSnapshot = () => this.current;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  report(next: AccessState) {
    if (this.current.status === 'revoked') return;
    if (this.current.status === 'reauth_required' && next.status === 'active') return;
    if (this.current.status === next.status) {
      if (this.current.status === 'active') return;
      if (next.status !== 'active' && this.current.reason === next.reason) return;
    }
    this.current = next;
    for (const listener of this.listeners) listener();
  }
}
