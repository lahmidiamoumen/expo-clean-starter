import { openWorkspace } from '../../src/composition-root/openWorkspace';
import type { FeatureFactory } from '../../src/composition-root/features';

const mockCloseDatabase = jest.fn();
const mockDestroyDatabase = jest.fn().mockResolvedValue(undefined);
const mockDeleteRemoteKeys = jest.fn();
const mockStopScheduler = jest.fn();
let mockRunScheduled: (() => Promise<boolean>) | undefined;
let mockQueued = 0;

jest.mock('../../src/shared/data/database/db', () => ({
  openWorkspaceDatabase: jest.fn(() =>
    Promise.resolve({
      database: {
        select: () => ({ from: () => ({ where: () => ({ get: () => ({ total: mockQueued }) }) }) }),
        transaction: (work: (transaction: unknown) => void) =>
          work({ delete: () => ({ where: () => ({ run: mockDeleteRemoteKeys }) }) }),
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
const principal = { userId: 'user', tenantId: 'tenant', role: 'owner' as const };
const feature = (id: string, status: 'idle' | 'revoked'): FeatureFactory => ({
  id,
  title: id,
  schema: {},
  open: () => ({ id, title: id, View: () => null, synchronize: () => Promise.resolve(status), close: async () => {} }),
});

beforeEach(() => {
  jest.clearAllMocks();
  mockQueued = 0;
  mockRunScheduled = undefined;
  mockDeleteRemoteKeys.mockClear();
});

it('retains a shared database while another feature has unresolved operations', async () => {
  mockQueued = 1;
  const workspace = await openWorkspace(principal, 100, 'backend', [
    feature('revoked', 'revoked'),
    feature('other', 'idle'),
  ]);
  expect(await mockRunScheduled?.()).toBe(true);
  expect(mockCloseDatabase).toHaveBeenCalledTimes(1);
  expect(mockDestroyDatabase).not.toHaveBeenCalled();
  expect(mockDeleteRemoteKeys).toHaveBeenCalledTimes(1);
  await workspace.close();
});

it('removes a shared database when all feature operations are resolved', async () => {
  const workspace = await openWorkspace(principal, 100, 'backend', [
    feature('revoked', 'revoked'),
    feature('other', 'idle'),
  ]);
  expect(await mockRunScheduled?.()).toBe(true);
  expect(mockDestroyDatabase).toHaveBeenCalledTimes(1);
  await workspace.close();
});

it('retains a single feature database while quarantined operations remain', async () => {
  mockQueued = 1;
  const workspace = await openWorkspace(principal, 100, 'backend', [feature('revoked', 'revoked')]);
  expect(await mockRunScheduled?.()).toBe(true);
  expect(mockCloseDatabase).toHaveBeenCalledTimes(1);
  expect(mockDestroyDatabase).not.toHaveBeenCalled();
  await workspace.close();
});

it('waits for revocation deletion when close races the same cleanup', async () => {
  let finish: (() => void) | undefined;
  let signalStart: (() => void) | undefined;
  const started = new Promise<void>((resolve) => {
    signalStart = resolve;
  });
  mockDestroyDatabase.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
        signalStart?.();
      }),
  );
  const workspace = await openWorkspace(principal, 100, 'backend', [feature('revoked', 'revoked')]);
  const synchronizing = mockRunScheduled?.();
  await started;
  expect(finish).toBeDefined();
  const closing = workspace.close();
  let closed = false;
  void closing.then(() => {
    closed = true;
  });
  await Promise.resolve();
  expect(closed).toBe(false);
  finish?.();
  await Promise.all([synchronizing, closing]);
  expect(mockDestroyDatabase).toHaveBeenCalledTimes(1);
});

it('retries failed deletion when the workspace is closed', async () => {
  mockDestroyDatabase.mockRejectedValueOnce(new Error('deletion failed'));
  const workspace = await openWorkspace(principal, 100, 'backend', [feature('revoked', 'revoked')]);
  await expect(mockRunScheduled?.()).rejects.toThrow('deletion failed');
  await workspace.close();
  expect(mockDestroyDatabase).toHaveBeenCalledTimes(2);
});

it('handles revocation even when another feature sync rejects', async () => {
  const failing: FeatureFactory = {
    ...feature('failing', 'idle'),
    open: () => ({
      id: 'failing',
      title: 'failing',
      View: () => null,
      synchronize: () => Promise.reject(new Error('sync failed')),
      close: async () => {},
    }),
  };
  const workspace = await openWorkspace(principal, 100, 'backend', [failing, feature('revoked', 'revoked')]);
  expect(await mockRunScheduled?.()).toBe(true);
  expect(mockDestroyDatabase).toHaveBeenCalledTimes(1);
  await workspace.close();
});
