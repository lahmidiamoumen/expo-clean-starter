import type { RemoteInitializeAction, RemoteLoadType, RemoteMediator, RemotePageResult } from './RemoteMediator';

interface StreamEntry {
  readonly mediator: RemoteMediator;
  consumers: number;
  controller?: AbortController;
  requestType?: RemoteLoadType;
  request?: Promise<RemotePageResult>;
}

export interface PagedStreamLease {
  initialize(): RemoteInitializeAction;
  load(type: RemoteLoadType): Promise<RemotePageResult>;
  release(): void;
}

function abortError() {
  const error = new Error('Remote page request was cancelled.');
  error.name = 'AbortError';
  return error;
}

function toError(error: unknown) {
  return error instanceof Error ? error : new Error(String(error));
}

/** Deduplicates requests per stream and cancels only after its last consumer leaves. */
export class PagedStreamCoordinator {
  private readonly streams = new Map<string, StreamEntry>();

  acquire(streamKey: string, mediator: RemoteMediator): PagedStreamLease {
    if (!streamKey.trim()) throw new Error('A stable stream key is required.');
    let entry = this.streams.get(streamKey);
    if (!entry) {
      entry = { mediator, consumers: 0 };
      this.streams.set(streamKey, entry);
    }
    entry.consumers += 1;
    return this.createLease(streamKey, entry);
  }

  private createLease(streamKey: string, entry: StreamEntry): PagedStreamLease {
    let released = false;
    return {
      initialize: () => {
        if (released) throw abortError();
        return entry.mediator.initialize();
      },
      load: (type) => {
        if (released) return Promise.reject(abortError());
        return this.load(entry, type);
      },
      release: () => {
        if (released) return;
        released = true;
        entry.consumers -= 1;
        if (entry.consumers !== 0) return;
        entry.controller?.abort();
        if (this.streams.get(streamKey) === entry) this.streams.delete(streamKey);
      },
    };
  }

  private load(entry: StreamEntry, type: RemoteLoadType): Promise<RemotePageResult> {
    if (entry.consumers === 0) return Promise.reject(abortError());
    if (entry.request) {
      if (entry.requestType === type) return entry.request;
      if (type === 'refresh') entry.controller?.abort();
      return entry.request.then(
        () => this.load(entry, type),
        (error: unknown) => (type === 'refresh' ? this.load(entry, type) : Promise.reject(toError(error))),
      );
    }
    const controller = new AbortController();
    entry.controller = controller;
    let remoteRequest: Promise<RemotePageResult>;
    try {
      remoteRequest = entry.mediator.load(type, controller.signal);
    } catch (error) {
      remoteRequest = Promise.reject(toError(error));
    }
    const request = new Promise<RemotePageResult>((resolve, reject) => {
      const onAbort = () => reject(abortError());
      controller.signal.addEventListener('abort', onAbort, { once: true });
      const settle = () => controller.signal.removeEventListener('abort', onAbort);
      remoteRequest.then(
        (result) => {
          settle();
          if (controller.signal.aborted) reject(abortError());
          else resolve(result);
        },
        (error: unknown) => {
          settle();
          reject(toError(error));
        },
      );
    });
    entry.requestType = type;
    entry.request = request;
    const clearRequest = () => {
      if (entry.request !== request) return;
      entry.request = undefined;
      entry.requestType = undefined;
      entry.controller = undefined;
    };
    void request.then(clearRequest, clearRequest);
    return request;
  }
}
