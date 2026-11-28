import { openWorkspaceDatabase } from '../shared/data/database/db';
import { scheduleSync } from '../shared/data/sync/SyncScheduler';
import * as syncSchema from '../shared/data/sync/outbox.schema';
import type { Principal } from '../modules/tenancy';
import type { Workspace } from '../presentation/workspace';
import type { FeatureFactory, FeatureRuntime } from './features';

export async function openWorkspace(principal: Principal, verifiedAt: number, namespace: string,
  factories: readonly FeatureFactory[], options: { protectKey?: boolean } = {}): Promise<Workspace> {
  const ids = new Set<string>();
  for (const factory of factories) {
    if (ids.has(factory.id)) throw new Error('Duplicate feature id: ' + factory.id);
    ids.add(factory.id);
  }
  const schema: Record<string, unknown> = { ...syncSchema };
  for (const factory of factories) Object.assign(schema, factory.schema);
  const database = await openWorkspaceDatabase(schema, namespace + '_' + principal.userId + '_' + principal.tenantId, options);
  const runtimes: FeatureRuntime[] = [];
  let terminal = false;
  let requestSync = () => {};
  try {
    for (const factory of factories) runtimes.push(factory.open({ database: database.database, principal, verifiedAt,
      requestSync: () => { requestSync(); } }));
    const terminateRevoked = async () => {
      if (terminal) return;
      terminal = true;
      await Promise.allSettled(runtimes.map(runtime => Promise.resolve(runtime.close())));
      await database.destroy();
    };
    const runFeatures = async () => {
      if (terminal) return true;
      const states = await Promise.all(runtimes.map(runtime => runtime.synchronize()));
      if (states.includes('revoked')) { await terminateRevoked(); return true; }
      return states.every(state => state === 'idle');
    };
    const synchronize = async () => { await runFeatures(); };
    const stopScheduler = scheduleSync(runFeatures);
    requestSync = () => { stopScheduler.request(); };
    let closing: Promise<void> | null = null;
    return { principal, features: runtimes, synchronize,
      close: () => closing ??= (async () => {
        stopScheduler();
        if (!terminal) { await Promise.allSettled(runtimes.map(runtime => Promise.resolve(runtime.close()))); database.close(); }
      })() };
  } catch (error) {
    await Promise.allSettled(runtimes.map(runtime => Promise.resolve(runtime.close())));
    database.close(); throw error;
  }
}
