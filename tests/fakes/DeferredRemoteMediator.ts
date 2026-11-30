import type { RemoteMediator, RemotePageResult } from '../../src/shared/domain/paging';

export class DeferredRemoteMediator implements RemoteMediator {
  calls = 0;
  signal: AbortSignal | undefined;
  exhausted = false;
  private resolvePage: ((result: RemotePageResult) => void) | undefined;
  private rejectPage: ((error: Error) => void) | undefined;

  constructor(private readonly onCommit: () => void = () => {}) {}

  isExhausted() {
    return this.exhausted;
  }

  loadNextPage(signal: AbortSignal) {
    this.calls += 1;
    this.signal = signal;
    return new Promise<RemotePageResult>((resolve, reject) => {
      this.resolvePage = resolve;
      this.rejectPage = reject;
    });
  }

  resolve(result: RemotePageResult) {
    this.onCommit();
    this.exhausted = result.endOfPaginationReached;
    this.resolvePage?.(result);
    this.resolvePage = undefined;
    this.rejectPage = undefined;
  }

  reject(error: Error) {
    this.rejectPage?.(error);
    this.resolvePage = undefined;
    this.rejectPage = undefined;
  }
}
