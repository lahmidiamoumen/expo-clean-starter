import { openWorkspace } from '../../src/composition-root/openWorkspace';
import type { FeatureFactory } from '../../src/composition-root/features';

const mockCloseDatabase = jest.fn();
const mockDestroyDatabase = jest.fn<Promise<void>, []>().mockResolvedValue(undefined);
const mockStopScheduler = jest.fn();
let mockRunScheduled: (() => Promise<boolean>) | undefined;
let mockCounts = [0, 0];

jest.mock('../../src/shared/data/database/db', () => ({
  openWorkspaceDatabase: jest.fn(() =>
    Promise.resolve({
      database: {
        select: () => {
          const value = () => ({ total: mockCounts.shift() ?? 0 });
          const query = { get: value, all: () => [] };
          return { from: () => ({ where: () => query, get: value }) };
        },
      },
      close: mockCloseDatabase,
      destroy: mockDestroyDatabase,
    }),
  ),
}));
jest.mock('../../src/shared/data/sync/SyncScheduler', () => ({
  scheduleSync: (run: () => Promise<boolean>) => {
    mockRunScheduled = run;
    return mockStopScheduler;
  },
}));

const principal = { userId: 'user', tenantId: 'tenant', roles: ['member'], permissions: [] };

function feature(status: () => 'idle' | 'pending' | 'reauth_required' | 'access_revoked'): FeatureFactory {
  return {
    id: 'feature',
    title: 'Feature',
    schema: {},
    open: () => ({
      id: 'feature',
      title: 'Feature',
      View: () => null,
      synchronize: () => Promise.resolve(status()),
      close: () => {},
    }),
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockCounts = [0, 0];
  mockRunScheduled = undefined;
});

it('keeps offline failures active, reports auth loss, and stops later sync attempts', async () => {
  let status: 'pending' | 'reauth_required' = 'pending';
  let syncCalls = 0;
  const registered: FeatureFactory = {
    ...feature(() => status),
    open(context) {
      const runtime = feature(() => {
        syncCalls += 1;
        return status;
      }).open(context);
      return runtime;
    },
  };
  const workspace = await openWorkspace(principal, 100, 'backend', [registered]);

  expect(workspace.accessState.getSnapshot()).toEqual({ status: 'active' });
  expect(await mockRunScheduled?.()).toBe(false);
  expect(workspace.accessState.getSnapshot()).toEqual({ status: 'active' });

  status = 'reauth_required';
  expect(await mockRunScheduled?.()).toBe(false);
  expect(workspace.accessState.getSnapshot()).toEqual({ status: 'reauth_required', reason: 'session-expired' });
  expect(await mockRunScheduled?.()).toBe(false);
  expect(syncCalls).toBe(2);

  await workspace.close();
  expect(mockDestroyDatabase).not.toHaveBeenCalled();
  expect(mockCloseDatabase).toHaveBeenCalledTimes(1);
});

it('pauses writes on access revocation while retaining the encrypted local database', async () => {
  const workspace = await openWorkspace(principal, 100, 'backend', [feature(() => 'access_revoked')]);

  expect(await mockRunScheduled?.()).toBe(false);
  expect(workspace.accessState.getSnapshot()).toEqual({ status: 'revoked', reason: 'access-denied' });
  expect(mockDestroyDatabase).not.toHaveBeenCalled();

  await workspace.close();
  expect(mockCloseDatabase).toHaveBeenCalledTimes(1);
  expect(mockDestroyDatabase).not.toHaveBeenCalled();
});

it('reports pending and quarantined counts before sign-out without deleting local work', async () => {
  mockCounts = [2, 3];
  const workspace = await openWorkspace(principal, 100, 'backend', [feature(() => 'idle')]);

  expect(workspace.unresolvedWork()).toEqual({ pending: 2, quarantined: 3 });
  await workspace.close();
  expect(mockDestroyDatabase).not.toHaveBeenCalled();
  expect(mockCloseDatabase).toHaveBeenCalledTimes(1);
});

it('exports only safe workspace counts and status codes in diagnostics', async () => {
  mockCounts = [2, 1, 4];
  const workspace = await openWorkspace(principal, 100, 'backend', [feature(() => 'idle')]);

  expect(workspace.diagnostics()).toMatchObject({
    appVersion: '0.0.0',
    pendingOutbox: 2,
    quarantinedOutbox: 1,
    remoteKeyStreams: 4,
    sync: [],
    lastErrorCode: null,
  });
  expect(JSON.stringify(workspace.diagnostics())).not.toContain(principal.tenantId);
  await workspace.close();
});

it('keeps cached workspace actions local while pausing sync for an incompatible app version', async () => {
  const synchronize = jest.fn().mockResolvedValue('idle');
  const registered: FeatureFactory = {
    ...feature(() => 'idle'),
    open: (context) => {
      context.appVersionGate.configure('1.0.0', { minimumVersion: () => Promise.resolve('2.0.0') });
      return { id: 'feature', title: 'Feature', View: () => null, synchronize, close: () => {} };
    },
  };
  const workspace = await openWorkspace(principal, 100, 'backend', [registered]);

  await workspace.synchronize();

  expect(synchronize).not.toHaveBeenCalled();
  expect(workspace.appVersionGate.getSnapshot()).toEqual({
    status: 'update-required',
    currentVersion: '1.0.0',
    minimumVersion: '2.0.0',
  });
  expect(workspace.unresolvedWork()).toEqual({ pending: 0, quarantined: 0 });
  await workspace.close();
  expect(mockDestroyDatabase).not.toHaveBeenCalled();
});
