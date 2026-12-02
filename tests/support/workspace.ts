import type { Workspace } from '../../src/presentation/workspace';
import type { StockRepository } from '../../src/modules/stock';
import { Text } from 'react-native';
import { createElement } from 'react';
import { AppVersionGate } from '../../src/shared/domain/AppVersionGate';
export function workspaceFixture() {
  const close = jest.fn<Promise<void>, []>().mockResolvedValue(undefined);
  const state = { pending: 0, quarantined: 0, status: 'offline', readOnly: false };
  const listSnapshot = { items: [], hasMore: false, error: null };
  const accessSnapshot = { status: 'active' as const };
  const stock: StockRepository = {
    observeCatalog: () => ({
      getSnapshot: () => listSnapshot,
      subscribe: () => () => {},
      loadMore: () => {},
      retry: () => {},
    }),
    item: () => ({ onHand: 0, active: true }),
    subscribe: () => () => {},
    snapshot: () => state,
    record: () => Promise.resolve({ ok: true, value: undefined }),
  };
  const workspace: Workspace = {
    close,
    synchronize: () => Promise.resolve(),
    principal: {
      userId: '10000000-0000-4000-8000-000000000001',
      tenantId: '20000000-0000-4000-8000-000000000001',
      roles: ['owner'],
      permissions: [],
    },
    accessState: { getSnapshot: () => accessSnapshot, subscribe: () => () => {} },
    appVersionGate: new AppVersionGate('1.1.0'),
    features: [
      {
        id: 'inventory-example',
        title: 'Inventory example',
        View: () => createElement(Text, null, 'Inventory example'),
        synchronize: () => Promise.resolve('idle'),
        close: () => {},
      },
    ],
    unresolvedWork: () => ({ pending: 0, quarantined: 0 }),
    diagnostics: () => ({
      appVersion: '1.1.0',
      schemaVersion: 'fixture',
      appCompatibility: { status: 'not-configured' },
      pendingOutbox: 0,
      quarantinedOutbox: 0,
      remoteKeyStreams: 0,
      sync: [],
      lastErrorCode: null,
    }),
  };
  return { workspace, stock, close };
}
