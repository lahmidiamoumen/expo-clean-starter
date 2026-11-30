import type {
  MediatorLoadState,
  PagedError,
  PagedSnapshot,
  PagedSubscribable,
  RemoteMediator,
  SourceLoadState,
} from '../../domain/paging';
import { PagedStreamCoordinator, type PagedStreamLease } from './PagedStreamCoordinator';

interface PagedSqlitePagerOptions<T> {
  readonly pageSize?: number;
  readonly queryWindow: (limit: number) => readonly T[];
  readonly subscribeTable: (onTableChange: () => void) => () => void;
  readonly remoteMediator?: RemoteMediator;
  readonly streamKey?: string;
  readonly streamCoordinator?: PagedStreamCoordinator;
  readonly classifyReadError?: (error: unknown) => PagedError;
  readonly classifyRemoteError?: (error: unknown) => PagedError;
}

const localReadError = (error: unknown): PagedError => ({
  kind: 'storage',
  retryable: true,
  message: error instanceof Error ? error.message : 'Unable to read local data.',
});

const remoteLoadError = (error: unknown): PagedError => ({
  kind: 'offline',
  retryable: true,
  message: error instanceof Error ? error.message : 'Unable to load remote data.',
});

function sameItems<T>(left: readonly T[], right: readonly T[]) {
  return left.length === right.length && left.every((item, index) => item === right[index]);
}

function sameError(left: PagedError, right: PagedError) {
  return left.kind === right.kind && left.retryable === right.retryable && left.message === right.message;
}

function sameSourceState(left: SourceLoadState, right: SourceLoadState) {
  if (left.status !== right.status) return false;
  if (left.status === 'idle') return true;
  return right.status === 'error' && sameError(left.error, right.error);
}

function sameMediatorState(left: MediatorLoadState, right: MediatorLoadState) {
  if (left.status !== right.status) return false;
  if (left.status !== 'error') return true;
  return right.status === 'error' && sameError(left.error, right.error);
}

function sameSnapshot<T>(current: PagedSnapshot<T>, next: PagedSnapshot<T>) {
  return (
    sameItems(current.items, next.items) &&
    current.hasMoreLocal === next.hasMoreLocal &&
    sameSourceState(current.source, next.source) &&
    sameMediatorState(current.mediator, next.mediator)
  );
}

class PagedSqlitePager<T> implements PagedSubscribable<T> {
  private requestedWindow: number;
  private source: PagedSnapshot<T>['source'] = { status: 'idle' };
  private mediator: MediatorLoadState;
  private hasMoreLocal = false;
  private items: readonly T[] = [];
  private snapshot: PagedSnapshot<T>;
  private detachTable: (() => void) | undefined;
  private streamLease: PagedStreamLease | undefined;
  private readonly listeners = new Set<() => void>();
  private generation = 0;
  private restartHydrationOnAttach = false;

  constructor(
    private readonly options: PagedSqlitePagerOptions<T>,
    private readonly pageSize: number,
  ) {
    this.requestedWindow = pageSize;
    this.mediator = options.remoteMediator ? { status: 'idle' } : { status: 'complete' };
    this.snapshot = this.createSnapshot();
  }

  getSnapshot = () => this.snapshot;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    if (this.listeners.size === 1) this.attach();
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0) this.detach();
    };
  };

  loadMore = () => {
    if (!this.detachTable || this.source.status === 'error') return;
    if (this.hasMoreLocal) {
      this.requestedWindow += this.pageSize;
      this.refresh();
      return;
    }
    if (this.mediator.status !== 'idle') return;
    this.requestedWindow += this.pageSize;
    this.startHydration();
  };

  retry = () => {
    if (!this.detachTable) return;
    if (this.source.status === 'error' && this.source.error.retryable) this.retryLocalRead();
    if (this.mediator.status === 'error' && this.mediator.error.retryable) {
      this.mediator = { status: 'idle' };
      this.startHydration();
    }
  };

  private createSnapshot(): PagedSnapshot<T> {
    return { items: this.items, hasMoreLocal: this.hasMoreLocal, source: this.source, mediator: this.mediator };
  }

  private publish() {
    const next = this.createSnapshot();
    if (sameSnapshot(this.snapshot, next)) return;
    this.snapshot = next;
    for (const listener of this.listeners) listener();
  }

  private refresh() {
    try {
      const rows = this.options.queryWindow(this.requestedWindow + 1);
      this.hasMoreLocal = rows.length > this.requestedWindow;
      this.items = this.hasMoreLocal ? rows.slice(0, this.requestedWindow) : rows;
      this.source = { status: 'idle' };
    } catch (error) {
      this.source = { status: 'error', error: (this.options.classifyReadError ?? localReadError)(error) };
    }
    this.publish();
  }

  private retryLocalRead() {
    this.refresh();
    if (this.source.status === 'idle' && this.items.length === 0 && this.options.remoteMediator) {
      this.initializeMediator();
    }
  }

  private attach() {
    this.detachTable = this.options.subscribeTable(() => this.onTableChanged());
    this.refresh();
    if (!this.options.remoteMediator) return;
    this.streamLease = (this.options.streamCoordinator as PagedStreamCoordinator).acquire(
      this.options.streamKey as string,
      this.options.remoteMediator,
    );
    this.initializeMediator();
  }

  private initializeMediator() {
    try {
      if (this.source.status === 'error') this.mediator = { status: 'idle' };
      else if (this.options.remoteMediator?.isExhausted()) this.mediator = { status: 'complete' };
      else if (this.items.length === 0 || this.restartHydrationOnAttach) this.startHydration();
      else this.mediator = { status: 'idle' };
    } catch (error) {
      this.mediator = { status: 'error', error: (this.options.classifyRemoteError ?? remoteLoadError)(error) };
      this.publish();
    }
    this.restartHydrationOnAttach = false;
    this.publish();
  }

  private onTableChanged() {
    const hadFilledWindow = this.items.length >= this.pageSize;
    this.refresh();
    if (
      hadFilledWindow &&
      this.items.length < this.pageSize &&
      !this.hasMoreLocal &&
      this.source.status === 'idle' &&
      this.mediator.status === 'idle'
    ) {
      this.startHydration();
    }
  }

  private startHydration() {
    const lease = this.streamLease;
    if (!lease || this.mediator.status !== 'idle') return;
    const runGeneration = ++this.generation;
    this.mediator = { status: 'loading' };
    this.publish();
    void lease.loadNextPage().then(
      (result) => this.finishHydration(runGeneration, result.endOfPaginationReached, result.cursorProgressed),
      (error: unknown) => this.failHydration(runGeneration, error),
    );
  }

  private finishHydration(generation: number, endReached: boolean, cursorProgressed: boolean) {
    if (generation !== this.generation || !this.detachTable) return;
    if (!endReached && !cursorProgressed) {
      this.mediator = {
        status: 'error',
        error: { kind: 'invalid_response', retryable: false, message: 'Remote pagination cursor did not advance.' },
      };
      this.publish();
      return;
    }
    this.mediator = endReached ? { status: 'complete' } : { status: 'idle' };
    this.refresh();
  }

  private failHydration(generation: number, error: unknown) {
    if (generation !== this.generation || !this.detachTable) return;
    if (error instanceof Error && error.name === 'AbortError') {
      this.mediator = { status: 'idle' };
    } else {
      this.mediator = { status: 'error', error: (this.options.classifyRemoteError ?? remoteLoadError)(error) };
    }
    this.publish();
  }

  private detach() {
    this.generation += 1;
    this.restartHydrationOnAttach = this.mediator.status === 'loading';
    if (this.restartHydrationOnAttach) this.mediator = { status: 'idle' };
    this.detachTable?.();
    this.detachTable = undefined;
    this.streamLease?.release();
    this.streamLease = undefined;
  }
}

export function createPagedSqlitePager<T>(options: PagedSqlitePagerOptions<T>): PagedSubscribable<T> {
  const pageSize = options.pageSize ?? 50;
  if (!Number.isSafeInteger(pageSize) || pageSize <= 0) {
    throw new RangeError('pageSize must be a positive safe integer.');
  }
  if (options.remoteMediator && (!options.streamKey?.trim() || !options.streamCoordinator)) {
    throw new Error('Remote paging requires a stable stream key and a shared stream coordinator.');
  }
  return new PagedSqlitePager(options, pageSize);
}
