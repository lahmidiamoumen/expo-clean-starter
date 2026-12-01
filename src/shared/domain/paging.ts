export interface WindowedListError {
  readonly kind: 'storage';
  readonly retryable: boolean;
  readonly message: string;
}

export interface WindowedListSnapshot<T> {
  readonly items: readonly T[];
  readonly hasMore: boolean;
  readonly error: WindowedListError | null;
}

export interface WindowedList<T> {
  readonly getSnapshot: () => WindowedListSnapshot<T>;
  readonly subscribe: (listener: () => void) => () => void;
  loadMore(): void;
  retry(): void;
}
