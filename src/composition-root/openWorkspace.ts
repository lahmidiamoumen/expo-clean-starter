import { openWorkspaceDatabase } from '../shared/data/database/db';
import { scheduleSync } from '../shared/data/sync/SyncScheduler';
import * as syncSchema from '../shared/data/sync/outbox.schema';
import type { Principal } from '../modules/tenancy';
import type { Workspace } from '../presentation/workspace';
import type { FeatureContext, FeatureFactory, FeatureRuntime } from './features';
import { count, eq } from 'drizzle-orm';
import { outbox } from '../shared/data/sync/outbox.schema';
import type { LocalDatabase } from '../shared/data/database/types';
import { createRemoteKeysStore } from '../shared/data/paging/RemoteKeysStore';
import { PagedStreamCoordinator } from '../shared/data/paging/PagedStreamCoordinator';
import { createTransactionalRemoteMediator } from '../shared/data/paging/createTransactionalRemoteMediator';

function hasUnresolvedWork(database: LocalDatabase, tenantId: string) {
  return (database.select({ total: count() }).from(outbox).where(eq(outbox.tenantId, tenantId)).get()?.total ?? 0) > 0;
}

async function finishRevoked(
  database: Awaited<ReturnType<typeof openWorkspaceDatabase>>,
  runtimes: FeatureRuntime[],
  tenantId: string,
) {
  await Promise.allSettled(runtimes.map((runtime) => Promise.resolve(runtime.close())));
  if (hasUnresolvedWork(database.database, tenantId)) database.close();
  else await database.destroy();
}

async function synchronizeRuntimes(runtimes: FeatureRuntime[]) {
  const results = await Promise.allSettled(
    runtimes.map((runtime) => Promise.resolve().then(() => runtime.synchronize())),
  );
  if (results.some((result) => result.status === 'fulfilled' && result.value === 'revoked')) return 'revoked';
  const failed = results.find((result) => result.status === 'rejected');
  if (failed?.status === 'rejected') throw failed.reason;
  return results.every((result) => result.status === 'fulfilled' && result.value === 'idle') ? 'idle' : 'pending';
}

function workspaceSchema(factories: readonly FeatureFactory[]) {
  const ids = new Set<string>();
  const schema: Record<string, unknown> = { ...syncSchema };
  for (const factory of factories) {
    if (ids.has(factory.id)) throw new Error('Duplicate feature id: ' + factory.id);
    ids.add(factory.id);
    for (const key of Object.keys(factory.schema))
      if (Object.hasOwn(schema, key)) throw new Error('Duplicate schema export: ' + key);
    Object.assign(schema, factory.schema);
  }
  return schema;
}

function featureContext(
  database: LocalDatabase,
  principal: Principal,
  verifiedAt: number,
  requestSync: () => void,
): FeatureContext {
  const remoteKeys = createRemoteKeysStore(database);
  return {
    database,
    principal,
    verifiedAt,
    requestSync,
    remoteKeys,
    pagingStreams: new PagedStreamCoordinator(),
    createRemoteMediator: (options) => createTransactionalRemoteMediator({ database, remoteKeys }, options),
  };
}

export async function openWorkspace(
  principal: Principal,
  verifiedAt: number,
  storage: string | { namespace: string; protectKey: boolean },
  factories: readonly FeatureFactory[],
): Promise<Workspace> {
  const { namespace, ...options } = typeof storage === 'string' ? { namespace: storage } : storage;
  const database = await openWorkspaceDatabase(
    workspaceSchema(factories),
    namespace + '_' + principal.userId + '_' + principal.tenantId,
    options,
  );
  let requestSync = () => {};
  const runtimeContext = featureContext(database.database, principal, verifiedAt, () => requestSync());
  const runtimes: FeatureRuntime[] = [];
  let terminal = false;
  let termination: Promise<void> | null = null;
  try {
    runtimes.push(...factories.map((factory) => factory.open(runtimeContext)));
    const terminateRevoked = () => {
      terminal = true;
      return (termination ??= finishRevoked(database, runtimes, principal.tenantId).catch((error: unknown) => {
        termination = null;
        throw error;
      }));
    };
    const runFeatures = async () => {
      if (terminal) return true;
      const state = await synchronizeRuntimes(runtimes);
      if (state === 'revoked') {
        await terminateRevoked();
        return true;
      }
      return state === 'idle';
    };
    const stopScheduler = scheduleSync(runFeatures);
    requestSync = () => {
      stopScheduler.request();
    };
    let closing: Promise<void> | null = null;
    return {
      principal,
      features: runtimes,
      synchronize: () => runFeatures().then(() => undefined),
      close: () =>
        (closing ??= (async () => {
          stopScheduler();
          if (terminal) await terminateRevoked();
          else {
            await Promise.allSettled(runtimes.map((runtime) => Promise.resolve(runtime.close())));
            database.close();
          }
        })().catch((error: unknown) => {
          closing = null;
          throw error;
        })),
    };
  } catch (error) {
    await Promise.allSettled(runtimes.map((runtime) => Promise.resolve(runtime.close())));
    database.close();
    throw error;
  }
}
