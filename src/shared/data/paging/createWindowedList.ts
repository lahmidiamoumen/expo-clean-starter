import type { WindowedListError, WindowedListSnapshot, WindowedList } from '../../domain/paging';

interface WindowedListOptions<T extends object> {
  readonly pageSize?: number;
  readonly getKey: (item: T) => string;
  readonly queryWindow: (limit: number) => readonly T[];
  readonly subscribeTable: (onTableChange: () => void) => () => void;
  readonly getRevision?: () => number;
  readonly classifyReadError?: (error: unknown) => WindowedListError;
}

const storageError = (error: unknown): WindowedListError => ({
  kind: 'storage',
  retryable: true,
  message: error instanceof Error ? error.message : 'Unable to read local data.',
});

function shallowlyEqual(left: object, right: object) {
  const leftFields = Object.entries(left);
  const rightFields = Object.entries(right);
  return (
    leftFields.length === rightFields.length &&
    leftFields.every(
      ([key, value]) => Object.hasOwn(right, key) && Object.is(value, (right as Record<string, unknown>)[key]),
    )
  );
}

function reconcileItems<T extends object>(
  previous: readonly T[],
  next: readonly T[],
  getKey: (item: T) => string,
): readonly T[] {
  const previousByKey = new Map(previous.map((item) => [getKey(item), item]));
  const reconciled = next.map((item) => {
    const previousItem = previousByKey.get(getKey(item));
    return previousItem && shallowlyEqual(previousItem, item) ? previousItem : item;
  });
  if (previous.length === reconciled.length && previous.every((item, index) => item === reconciled[index])) {
    return previous;
  }
  return reconciled;
}

function sameError(left: WindowedListError | null, right: WindowedListError | null) {
  return (
    left === right ||
    (left !== null && right !== null && left.retryable === right.retryable && left.message === right.message)
  );
}

class WindowedListSource<T extends object> implements WindowedList<T> {
  private requestedWindow: number;
  private items: readonly T[] = [];
  private hasMore = false;
  private error: WindowedListError | null = null;
  private snapshot: WindowedListSnapshot<T> = { items: this.items, hasMore: this.hasMore, error: this.error };
  private detachTable: (() => void) | undefined;
  private readonly listeners = new Set<() => void>();
  private observedRevision: number | undefined;

  constructor(
    private readonly options: WindowedListOptions<T>,
    private readonly pageSize: number,
  ) {
    this.requestedWindow = pageSize;
    this.refresh();
    this.observedRevision = options.getRevision?.();
  }

  getSnapshot = () => this.snapshot;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    if (this.listeners.size === 1) {
      if (!this.detachTable) {
        this.attachTable();
        const revision = this.options.getRevision?.();
        if (revision !== undefined && revision !== this.observedRevision) this.refresh();
      }
    }
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0) {
        this.detachTable?.();
        this.detachTable = undefined;
      }
    };
  };

  loadMore = () => {
    if (!this.detachTable || this.error || !this.hasMore) return;
    this.requestedWindow += this.pageSize;
    this.refresh();
  };

  retry = () => {
    if (!this.detachTable || !this.error?.retryable) return;
    this.error = null;
    this.refresh();
  };

  private refresh() {
    try {
      const rows = this.options.queryWindow(this.requestedWindow + 1);
      const hasMore = rows.length > this.requestedWindow;
      const items = reconcileItems(
        this.items,
        hasMore ? rows.slice(0, this.requestedWindow) : rows,
        this.options.getKey,
      );
      this.items = items;
      this.hasMore = hasMore;
      this.error = null;
    } catch (error) {
      this.error = (this.options.classifyReadError ?? storageError)(error);
    }
    this.observedRevision = this.options.getRevision?.();
    this.publish();
  }

  private attachTable() {
    this.detachTable = this.options.subscribeTable(() => this.refresh());
  }

  private publish() {
    if (
      this.snapshot.items === this.items &&
      this.snapshot.hasMore === this.hasMore &&
      sameError(this.snapshot.error, this.error)
    ) {
      return;
    }
    this.snapshot = { items: this.items, hasMore: this.hasMore, error: this.error };
    this.listeners.forEach((listener) => listener());
  }
}

export function createWindowedList<T extends object>(options: WindowedListOptions<T>): WindowedList<T> {
  const pageSize = options.pageSize ?? 50;
  if (!Number.isSafeInteger(pageSize) || pageSize <= 0) {
    throw new RangeError('pageSize must be a positive safe integer.');
  }
  return new WindowedListSource(options, pageSize);
}
