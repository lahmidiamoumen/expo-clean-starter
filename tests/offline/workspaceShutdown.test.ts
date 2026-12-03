import { openWorkspace } from '../../src/composition-root/openWorkspace';

const mockDatabaseClose = jest.fn();
const mockFeatureA = { id: 'a', title: 'A', View: () => null, close: jest.fn(), synchronize: jest.fn() };
const mockFeatureB = { id: 'b', title: 'B', View: () => null, close: jest.fn(), synchronize: jest.fn() };

jest.mock('../../src/shared/data/database/db', () => ({
  openWorkspaceDatabase: jest.fn(() => Promise.resolve({ database: {}, close: mockDatabaseClose, destroy: jest.fn() })),
}));

jest.mock('../../src/shared/data/sync/SyncScheduler', () => ({
  scheduleSync: jest.fn(() => Object.assign(jest.fn(), { request: jest.fn() })),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockFeatureA.close.mockResolvedValue(undefined);
  mockFeatureA.synchronize.mockResolvedValue('idle');
  mockFeatureB.close.mockResolvedValue(undefined);
  mockFeatureB.synchronize.mockResolvedValue('idle');
});

it('keeps storage open after a feature close fails, closes every feature and permits retry', async () => {
  mockFeatureB.close.mockRejectedValueOnce(new Error('engine stop failed'));
  const workspace = await openWorkspace(
    { userId: '10000000-0000-4000-8000-000000000001', tenantId: '20000000-0000-4000-8000-000000000001', role: 'owner' },
    100,
    'backend',
    [
      { id: 'a', title: 'A', schema: {}, open: () => mockFeatureA },
      { id: 'b', title: 'B', schema: {}, open: () => mockFeatureB },
    ],
  );

  await expect(workspace.close()).rejects.toThrow('Unable to close every workspace feature.');
  expect(mockFeatureA.close).toHaveBeenCalledTimes(1);
  expect(mockFeatureB.close).toHaveBeenCalledTimes(1);
  expect(mockDatabaseClose).not.toHaveBeenCalled();

  await workspace.close();
  expect(mockFeatureA.close).toHaveBeenCalledTimes(2);
  expect(mockFeatureB.close).toHaveBeenCalledTimes(2);
  expect(mockDatabaseClose).toHaveBeenCalledTimes(1);
});
