import { openStock } from '../../src/composition-root/openStock';
const mockClose = jest.fn(),
  mockDestroy = jest.fn<Promise<void>, []>(),
  mockStopScheduler = jest.fn(),
  mockCloseRepository = jest.fn();
const mockDatabase = jest.fn<
  Promise<{ database: object; close: typeof mockClose; destroy: typeof mockDestroy }>,
  unknown[]
>();
const mockStop = jest.fn<Promise<void>, []>(),
  mockSynchronize = jest.fn();
let mockScheduled: (() => Promise<boolean>) | undefined;
jest.mock('../../src/shared/data/database/db', () => ({
  openWorkspaceDatabase: (...args: unknown[]) => mockDatabase(...args),
}));
jest.mock('../../src/shared/data/sync/SyncScheduler', () => ({
  scheduleSync: (run: () => Promise<boolean>) => {
    mockScheduled = run;
    return mockStopScheduler;
  },
}));
jest.mock('../../src/modules/stock/data/local/StockLocalStore', () => ({
  StockLocalStore: jest.fn(() => ({ initialize: jest.fn(), reviewReport: () => [] })),
}));
jest.mock('../../src/modules/stock/data/OfflineFirstStockRepository', () => ({
  OfflineFirstStockRepository: jest.fn(() => ({ close: mockCloseRepository })),
}));
jest.mock('../../src/modules/stock/data/sync/StockSyncEngine', () => ({
  StockSyncEngine: jest.fn(() => ({ stop: mockStop, synchronize: mockSynchronize })),
}));
const principal = { userId: 'user', tenantId: 'tenant', role: 'owner' as const };
const source = { push: jest.fn(), submitEvidence: jest.fn(), pull: jest.fn(), snapshot: jest.fn() };
beforeEach(() => {
  jest.clearAllMocks();
  mockDatabase.mockResolvedValue({
    database: {
      select: () => ({ from: () => ({ where: () => ({ get: () => ({ total: 0 }) }) }) }),
      transaction: (work: (transaction: unknown) => void) =>
        work({ delete: () => ({ where: () => ({ run: jest.fn() }) }) }),
    },
    close: mockClose,
    destroy: mockDestroy,
  });
  mockStop.mockResolvedValue(undefined);
  mockDestroy.mockResolvedValue(undefined);
  mockSynchronize.mockResolvedValue('idle');
  mockScheduled = undefined;
});
it('destroys the per-user tenant database and key after confirmed revocation evidence is backed up', async () => {
  mockSynchronize.mockResolvedValue('revoked');
  const workspace = await openStock(principal, 100, source, 'backend');
  if (!mockScheduled) throw new Error('Scheduler was not registered');
  expect(await mockScheduled()).toBe(true);
  expect(mockCloseRepository).toHaveBeenCalled();
  expect(mockDestroy).toHaveBeenCalledTimes(1);
  await workspace.close();
  expect(mockDestroy).toHaveBeenCalledTimes(1);
});
it('locks immediately, waits for in-flight sync and closes exactly once', async () => {
  let finish: (() => void) | undefined;
  mockStop.mockImplementation(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  const workspace = await openStock(principal, 100, source, 'backend');
  const closing = workspace.close();
  expect(workspace.close()).toBe(closing);
  expect(mockStopScheduler).toHaveBeenCalledTimes(1);
  expect(mockCloseRepository).toHaveBeenCalledTimes(1);
  expect(mockClose).not.toHaveBeenCalled();
  if (!finish) throw new Error('Sync was not stopped');
  finish();
  await closing;
  expect(mockClose).toHaveBeenCalledTimes(1);
});
it('reports opening failure without exposing a workspace', async () => {
  mockDatabase.mockRejectedValueOnce(new Error('cipher missing'));
  await expect(openStock(principal, 100, source, 'backend')).rejects.toThrow('cipher missing');
  expect(mockStopScheduler).not.toHaveBeenCalled();
});
