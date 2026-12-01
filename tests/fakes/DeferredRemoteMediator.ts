import type {
  RemoteInitializeAction,
  RemoteLoadType,
  RemoteMediator,
  RemotePageResult,
} from '../../src/shared/data/paging/remote/RemoteMediator';

export class DeferredRemoteMediator implements RemoteMediator {
  calls = 0;
  exhausted = false;
  loadTypes: RemoteLoadType[] = [];
  signal: AbortSignal | undefined;
  private resolvePage: ((result: RemotePageResult) => void) | undefined;
  private rejectPage: ((error: Error) => void) | undefined;

  initialize(): RemoteInitializeAction {
    return this.exhausted ? 'skip' : 'refresh';
  }

  load(type: RemoteLoadType, signal: AbortSignal) {
    this.calls += 1;
    this.loadTypes.push(type);
    this.signal = signal;
    return new Promise<RemotePageResult>((resolve, reject) => {
      this.resolvePage = resolve;
      this.rejectPage = reject;
      signal.addEventListener('abort', () => reject(new Error('Aborted')), { once: true });
    });
  }

  resolve(result: RemotePageResult) {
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
