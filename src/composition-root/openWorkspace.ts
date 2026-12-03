import { openWorkspaceDatabase } from '../shared/data/database/db';
import { scheduleSync } from '../shared/data/sync/SyncScheduler';
import * as syncSchema from '../shared/data/sync/outbox.schema';
import { normalizePrincipal, type Principal, type PrincipalInput } from '../shared/domain/Principal';
import type { Workspace, WorkspaceDiagnostics } from '../presentation/workspace';
import type { FeatureContext, FeatureFactory, FeatureRuntime } from './features';
import { and, count, eq } from 'drizzle-orm';
import { outbox, syncMetadata, remoteKeys } from '../shared/data/sync/outbox.schema';
import type { LocalDatabase } from '../shared/data/database/types';
import { purgeTenantRemoteKeys } from '../shared/data/database/purgeTenantRemoteKeys';
import { AccessStateSignal } from '../shared/domain/AccessState';
import { AppVersionGate } from '../shared/domain/AppVersionGate';
import { localMigrations } from '../shared/data/database/migrations.generated';

const safeSyncStatuses = new Set([
  'online',
  'offline',
  'syncing',
  'invalid-response',
  'integrity-error',
  'storage-unavailable',
  'access-denied',
  'session-expired',
  'role-downgraded',
  'revoked',
  'revoked-evidence-pending',
  'revoked-evidence-rejected',
  'cursor-expired',
  'unavailable',
  'request-failed',
  'id-reused',
  'invalid-operation',
]);

function unresolvedWork(database: LocalDatabase, tenantId: string) {
  const countState = (state: 'pending' | 'quarantined') =>
    database
      .select({ total: count() })
      .from(outbox)
      .where(and(eq(outbox.tenantId, tenantId), eq(outbox.state, state)))
      .get()?.total ?? 0;
  return { pending: countState('pending'), quarantined: countState('quarantined') };
}

function closeRuntime(runtime: FeatureRuntime) {
  try {
    return Promise.resolve(runtime.close());
  } catch (error) {
    return Promise.reject(error instanceof Error ? error : new Error('Feature close failed.', { cause: error }));
  }
}

async function closeRuntimes(runtimes: FeatureRuntime[], closedRuntimes: Set<FeatureRuntime>) {
  const pendingRuntimes = runtimes.filter((runtime) => !closedRuntimes.has(runtime));
  const results = await Promise.allSettled(pendingRuntimes.map(closeRuntime));
  const failures: unknown[] = [];
  for (const [index, result] of results.entries()) {
    const runtime = pendingRuntimes[index];
    if (result.status === 'fulfilled' && runtime) closedRuntimes.add(runtime);
    if (result.status === 'rejected') failures.push(result.reason);
  }
  if (failures.length > 0) throw new AggregateError(failures, 'Unable to close every workspace feature.');
}

async function finishRevoked(
  database: Awaited<ReturnType<typeof openWorkspaceDatabase>>,
  runtimes: FeatureRuntime[],
  tenantId: string,
  closedRuntimes: Set<FeatureRuntime>,
) {
  await closeRuntimes(runtimes, closedRuntimes);
  purgeTenantRemoteKeys(database.database, tenantId);
  const work = unresolvedWork(database.database, tenantId);
  if (work.pending + work.quarantined > 0) database.close();
  else await database.destroy();
}

async function synchronizeRuntimes(runtimes: FeatureRuntime[]) {
  const results = await Promise.allSettled(
    runtimes.map((runtime) => Promise.resolve().then(() => runtime.synchronize())),
  );
  if (results.some((result) => result.status === 'fulfilled' && result.value === 'revoked')) return 'revoked';
  if (results.some((result) => result.status === 'fulfilled' && result.value === 'access_revoked'))
    return 'access_revoked';
  if (results.some((result) => result.status === 'fulfilled' && result.value === 'reauth_required'))
    return 'reauth_required';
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

interface SyncControl {
  request(): void;
}

interface WorkspaceLifecycleOptions {
  database: Awaited<ReturnType<typeof openWorkspaceDatabase>>;
  principal: Principal;
  runtimes: FeatureRuntime[];
  accessState: AccessStateSignal;
  appVersionGate: AppVersionGate;
  syncControl: SyncControl;
}

function createWorkspaceSynchronizer(options: {
  runtimes: FeatureRuntime[];
  accessState: AccessStateSignal;
  appVersionGate: AppVersionGate;
  terminateRevoked: () => Promise<void>;
}) {
  return async () => {
    if (options.accessState.getSnapshot().status === 'reauth_required') return false;
    if (!(await options.appVersionGate.refresh())) return false;
    const state = await synchronizeRuntimes(options.runtimes);
    if (state === 'revoked') {
      options.accessState.report({ status: 'revoked', reason: 'revoked' });
      await options.terminateRevoked();
      return true;
    }
    if (state === 'access_revoked') options.accessState.report({ status: 'revoked', reason: 'access-denied' });
    if (state === 'reauth_required')
      options.accessState.report({ status: 'reauth_required', reason: 'session-expired' });
    if (options.accessState.getSnapshot().status !== 'active') return false;
    return state === 'idle';
  };
}

function createWorkspaceDiagnostics(options: {
  database: LocalDatabase;
  principal: Principal;
  appVersionGate: AppVersionGate;
}): () => WorkspaceDiagnostics {
  return () => {
    const sync = options.database
      .select({ featureId: syncMetadata.featureId, status: syncMetadata.status })
      .from(syncMetadata)
      .where(eq(syncMetadata.tenantId, options.principal.tenantId))
      .all()
      .map((row) => ({ featureId: row.featureId, status: safeSyncStatuses.has(row.status) ? row.status : 'unknown' }));
    const counts = unresolvedWork(options.database, options.principal.tenantId);
    return {
      appVersion: options.appVersionGate.getCurrentVersion(),
      schemaVersion: localMigrations.at(-1)?.id ?? 'unknown',
      appCompatibility: options.appVersionGate.getSnapshot(),
      pendingOutbox: counts.pending,
      quarantinedOutbox: counts.quarantined,
      remoteKeyStreams: options.database.select({ total: count() }).from(remoteKeys).get()?.total ?? 0,
      sync,
      lastErrorCode: sync.find((row) => !['online', 'offline', 'syncing'].includes(row.status))?.status ?? null,
    };
  };
}

function createWorkspaceLifecycle({
  database,
  principal,
  runtimes,
  accessState,
  appVersionGate,
  syncControl,
}: WorkspaceLifecycleOptions): Workspace {
  let terminal = false;
  const closedRuntimes = new Set<FeatureRuntime>();
  let termination: Promise<void> | null = null;
  const terminateRevoked = () => {
    terminal = true;
    return (termination ??= finishRevoked(database, runtimes, principal.tenantId, closedRuntimes).catch(
      (error: unknown) => {
        termination = null;
        throw error;
      },
    ));
  };
  const synchronize = createWorkspaceSynchronizer({ runtimes, accessState, appVersionGate, terminateRevoked });
  const runFeatures = async () => (terminal ? true : synchronize());
  const stopScheduler = scheduleSync(runFeatures);
  syncControl.request = () => stopScheduler.request();
  const diagnostics = createWorkspaceDiagnostics({ database: database.database, principal, appVersionGate });
  let closing: Promise<void> | null = null;
  return {
    principal,
    accessState,
    appVersionGate,
    features: runtimes,
    synchronize: () => runFeatures().then(() => undefined),
    unresolvedWork: () =>
      terminal ? { pending: 0, quarantined: 0 } : unresolvedWork(database.database, principal.tenantId),
    diagnostics,
    close: () =>
      (closing ??= (async () => {
        stopScheduler();
        if (terminal) await terminateRevoked();
        else {
          await closeRuntimes(runtimes, closedRuntimes);
          database.close();
        }
      })().catch((error: unknown) => {
        closing = null;
        throw error;
      })),
  };
}

export async function openWorkspace(
  principalInput: PrincipalInput,
  verifiedAt: number,
  storage: string | { namespace: string; protectKey: boolean },
  factories: readonly FeatureFactory[],
): Promise<Workspace> {
  const principal = normalizePrincipal(principalInput);
  const { namespace, ...options } = typeof storage === 'string' ? { namespace: storage } : storage;
  const database = await openWorkspaceDatabase(
    workspaceSchema(factories),
    namespace + '_' + principal.userId + '_' + principal.tenantId,
    options,
  );
  const accessState = new AccessStateSignal();
  const appVersionGate = new AppVersionGate('0.0.0');
  const syncControl: SyncControl = { request: () => {} };
  const runtimeContext: FeatureContext = {
    database: database.database,
    principal,
    verifiedAt,
    accessState,
    appVersionGate,
    requestSync: () => syncControl.request(),
  };
  const runtimes: FeatureRuntime[] = [];
  try {
    runtimes.push(...factories.map((factory) => factory.open(runtimeContext)));
    return createWorkspaceLifecycle({ database, principal, runtimes, accessState, appVersionGate, syncControl });
  } catch (error) {
    await Promise.allSettled(runtimes.map((runtime) => Promise.resolve(runtime.close())));
    database.close();
    throw error;
  }
}
