import type { RemoteMediator, RemotePageResult } from '../../domain/paging';

interface StreamEntry {
  readonly mediator: RemoteMediator;
  consumers: number;
  controller?: AbortController;
  request?: Promise<RemotePageResult>;
}

export interface PagedStreamLease {
  loadNextPage(): Promise<RemotePageResult>;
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
      loadNextPage: () => {
        if (released) return Promise.reject(abortError());
        return this.loadNextPage(entry);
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

  private loadNextPage(entry: StreamEntry): Promise<RemotePageResult> {
    if (entry.request) return entry.request;
    const controller = new AbortController();
    entry.controller = controller;
    let remoteRequest: Promise<RemotePageResult>;
    try {
      remoteRequest = entry.mediator.loadNextPage(controller.signal);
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
    entry.request = request;
    const clearRequest = () => {
      if (entry.request !== request) return;
      entry.request = undefined;
      entry.controller = undefined;
    };
    void request.then(clearRequest, clearRequest);
    return request;
  }
}
