import type { RemoteInitializeAction, RemoteLoadType, RemoteMediator, RemotePageResult } from './RemoteMediator';
import type { LocalDatabase } from '../database/types';
import type { RemoteKeysStore } from './RemoteKeysStore';

export interface RemotePage<T> {
  readonly items: readonly T[];
  readonly nextCursor: string | null;
  readonly endOfPaginationReached: boolean;
}

export interface TransactionalRemoteMediatorOptions<T> {
  readonly tenantId: string;
  readonly streamKey: string;
  readonly cacheMaxAgeMs?: number;
  readonly fetchPage: (cursor: string | null, signal: AbortSignal) => Promise<RemotePage<T>>;
  readonly clearRowsInTransaction: (transaction: Pick<LocalDatabase, 'delete'>) => void;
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

function isStalledAppend<T>(type: RemoteLoadType, page: RemotePage<T>, cursor: string | null) {
  return type === 'append' && !page.endOfPaginationReached && page.nextCursor === cursor;
}

function commitPage<T>(input: {
  readonly dependencies: Dependencies;
  readonly options: TransactionalRemoteMediatorOptions<T>;
  readonly type: RemoteLoadType;
  readonly previous: ReturnType<RemoteKeysStore['read']>;
  readonly page: RemotePage<T>;
}) {
  const { dependencies, options, type, previous, page } = input;
  dependencies.database.transaction((transaction) => {
    if (type === 'refresh') options.clearRowsInTransaction(transaction);
    options.upsertRows(transaction, page.items);
    dependencies.remoteKeys.writeInTransaction(transaction, options.streamKey, {
      cursor: page.nextCursor,
      exhausted: page.endOfPaginationReached,
      updatedAt: type === 'refresh' || !previous ? (dependencies.now ?? Date.now)() : previous.updatedAt,
    });
  });
}

export function createTransactionalRemoteMediator<T>(
  dependencies: Dependencies,
  options: TransactionalRemoteMediatorOptions<T>,
): RemoteMediator {
  if (!options.tenantId.trim() || !options.streamKey.startsWith(options.tenantId + ':')) {
    throw new Error('Remote stream keys must start with the tenant ID and a colon.');
  }
  const cacheMaxAgeMs = options.cacheMaxAgeMs ?? 5 * 60 * 1000;
  if (!Number.isSafeInteger(cacheMaxAgeMs) || cacheMaxAgeMs < 0) {
    throw new RangeError('cacheMaxAgeMs must be a non-negative safe integer.');
  }

  return {
    initialize(): RemoteInitializeAction {
      const current = dependencies.remoteKeys.read(options.streamKey);
      if (!current) return 'refresh';
      const age = (dependencies.now ?? Date.now)() - current.updatedAt;
      return age < 0 || age >= cacheMaxAgeMs ? 'refresh' : 'skip';
    },
    async load(type: RemoteLoadType, signal): Promise<RemotePageResult> {
      const previous = dependencies.remoteKeys.read(options.streamKey);
      if (type === 'append' && !previous) throw new Error('Remote paging requires an initial refresh.');
      if (type === 'append' && previous?.exhausted) {
        return { endOfPaginationReached: true, cursorProgressed: false };
      }

      const cursor = type === 'refresh' ? null : (previous?.cursor ?? null);
      const page = await options.fetchPage(cursor, signal);
      if (signal.aborted) throw abortError();
      const cursorProgressed = page.nextCursor !== cursor;
      if (isStalledAppend(type, page, cursor)) {
        return { endOfPaginationReached: false, cursorProgressed: false };
      }

      commitPage({ dependencies, options, type, previous, page });

      return { endOfPaginationReached: page.endOfPaginationReached, cursorProgressed };
    },
  };
}
