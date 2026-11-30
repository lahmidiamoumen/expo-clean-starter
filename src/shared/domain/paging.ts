export interface PagedError {
  readonly kind: 'offline' | 'unauthorized' | 'invalid_response' | 'storage';
  readonly retryable: boolean;
  readonly message: string;
}

export type SourceLoadState = { readonly status: 'idle' } | { readonly status: 'error'; readonly error: PagedError };

export type MediatorLoadState =
  | { readonly status: 'idle' }
  | { readonly status: 'loading' }
  | { readonly status: 'error'; readonly error: PagedError }
  | { readonly status: 'complete' };

export interface PagedSnapshot<T> {
  readonly items: readonly T[];
  readonly hasMoreLocal: boolean;
  readonly source: SourceLoadState;
  readonly mediator: MediatorLoadState;
}

export interface RemotePageResult {
  readonly endOfPaginationReached: boolean;
  readonly cursorProgressed: boolean;
}

/** Reads exhaustion from persisted keys and atomically commits rows with the next key. */
export interface RemoteMediator {
  isExhausted(): boolean;
  loadNextPage(signal: AbortSignal): Promise<RemotePageResult>;
}

export interface PagedSubscribable<T> {
  readonly getSnapshot: () => PagedSnapshot<T>;
  readonly subscribe: (listener: () => void) => () => void;
  loadMore(): void;
  retry(): void;
}
