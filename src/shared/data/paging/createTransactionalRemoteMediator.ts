import type { RemoteMediator, RemotePageResult } from '../../domain/paging';
import type { LocalDatabase } from '../database/types';
import type { RemoteKeysStore } from './RemoteKeysStore';

export interface RemotePage<T> {
  readonly items: readonly T[];
  readonly nextCursor: string | null;
  readonly endOfPaginationReached: boolean;
}

export interface TransactionalRemoteMediatorOptions<T> {
  readonly streamKey: string;
  readonly fetchPage: (cursor: string | null, signal: AbortSignal) => Promise<RemotePage<T>>;
  readonly upsertRows: (transaction: Pick<LocalDatabase, 'insert'>, items: readonly T[]) => void;
}

interface Dependencies {
  readonly database: LocalDatabase;
  readonly remoteKeys: RemoteKeysStore;
  readonly now?: () => number;
}

function abortError() {
  const error = new Error('Remote page request was cancelled before commit.');
  error.name = 'AbortError';
  return error;
}

export function createTransactionalRemoteMediator<T>(
  dependencies: Dependencies,
  options: TransactionalRemoteMediatorOptions<T>,
): RemoteMediator {
  if (!options.streamKey.trim()) throw new Error('A stable stream key is required.');

  return {
    isExhausted: () => dependencies.remoteKeys.read(options.streamKey)?.exhausted ?? false,
    async loadNextPage(signal): Promise<RemotePageResult> {
      const previous = dependencies.remoteKeys.read(options.streamKey);
      if (previous?.exhausted) return { endOfPaginationReached: true, cursorProgressed: false };

      const page = await options.fetchPage(previous?.cursor ?? null, signal);
      if (signal.aborted) throw abortError();
      const cursorProgressed = page.nextCursor !== (previous?.cursor ?? null);
      if (!page.endOfPaginationReached && !cursorProgressed) {
        return { endOfPaginationReached: false, cursorProgressed: false };
      }

      dependencies.database.transaction((transaction) => {
        options.upsertRows(transaction, page.items);
        dependencies.remoteKeys.writeInTransaction(transaction, options.streamKey, {
          cursor: page.nextCursor,
          exhausted: page.endOfPaginationReached,
          updatedAt: (dependencies.now ?? Date.now)(),
        });
      });

      return { endOfPaginationReached: page.endOfPaginationReached, cursorProgressed };
    },
  };
}
