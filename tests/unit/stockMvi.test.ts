import { createElement } from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { StockScreen } from '../../src/modules/stock/ui';
import { workspaceFixture } from '../support/workspace';
import type { WindowedListSnapshot } from '../../src/shared/domain/paging';

jest.mock('expo-crypto', () => ({ randomUUID: () => '40000000-0000-4000-8000-000000000001' }));

it('dispatches one adjustment intent with a tap-scoped operation ID', async () => {
  const { stock } = workspaceFixture();
  const record = jest.fn().mockResolvedValue({ ok: true, value: undefined });
  stock.record = record;
  const state = {
    page: 0,
    hasMore: false,
    items: [
      { itemId: '30000000-0000-4000-8000-000000000001', name: 'Example', onHand: 0, pending: 0, discrepancy: false },
    ],
    pending: 0,
    quarantined: 0,
    readOnly: false,
    status: 'offline',
  };
  stock.snapshot = () => state;
  const pagingSnapshot = { items: state.items, hasMore: false, error: null };
  stock.observeCatalog = () => ({
    getSnapshot: () => pagingSnapshot,
    subscribe: () => () => {},
    loadMore: jest.fn(),
    retry: jest.fn(),
  });

  const screen = await render(
    createElement(StockScreen, {
      stock,
      review: jest.fn(),
      sync: jest.fn(),
      leave: jest.fn(),
      switchWorkspace: jest.fn(),
    }),
  );
  await fireEvent.press(screen.getByRole('button', { name: 'Receive one Example' }));

  expect(record).toHaveBeenCalledTimes(1);
  expect(record).toHaveBeenCalledWith(
    '30000000-0000-4000-8000-000000000001',
    1,
    expect.stringMatching(/^[0-9a-f-]{36}$/i),
  );
});

it('shows a local catalog list without exposing write controls', async () => {
  const { stock } = workspaceFixture();
  const state = {
    page: 0,
    hasMore: false,
    items: [
      { itemId: '30000000-0000-4000-8000-000000000001', name: 'Example', onHand: 2, pending: 1, discrepancy: false },
    ],
    pending: 1,
    quarantined: 0,
    readOnly: false,
    status: 'offline',
  };
  stock.snapshot = () => state;
  const pagingSnapshot = { items: state.items, hasMore: false, error: null };
  stock.observeCatalog = () => ({
    getSnapshot: () => pagingSnapshot,
    subscribe: () => () => {},
    loadMore: jest.fn(),
    retry: jest.fn(),
  });
  const screen = await render(
    createElement(StockScreen, {
      stock,
      review: jest.fn(),
      sync: jest.fn(),
      leave: jest.fn(),
      switchWorkspace: jest.fn(),
    }),
  );
  await fireEvent.press(screen.getByRole('button', { name: 'Read-only catalog' }));

  expect(screen.getByText('Example · 2 on hand')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Receive one Example' })).toBeNull();
});

it('loads the next local item when the catalog reaches the scroll boundary', async () => {
  const { stock } = workspaceFixture();
  const row = { itemId: 'first', name: 'First', onHand: 1, pending: 0, discrepancy: false };
  let page = { items: [row], hasMore: true, error: null };
  let changed = () => {};
  stock.observeCatalog = () => ({
    getSnapshot: () => page,
    subscribe: (listener) => {
      changed = listener;
      return () => {
        changed = () => {};
      };
    },
    loadMore: () => {
      page = { ...page, hasMore: false, items: [row, { ...row, itemId: 'last', name: 'Last' }] };
      changed();
    },
    retry: jest.fn(),
  });
  const screen = await render(
    createElement(StockScreen, {
      stock,
      review: jest.fn(),
      sync: jest.fn(),
      leave: jest.fn(),
      switchWorkspace: jest.fn(),
    }),
  );
  await fireEvent.press(screen.getByRole('button', { name: 'Read-only catalog' }));
  expect(screen.queryByText('Last · 1 on hand')).toBeNull();
  await fireEvent(screen.getByTestId('catalog-list'), 'endReached');
  expect(screen.getByText('Last · 1 on hand')).toBeTruthy();
});

it('projects local read failures into the list footer and retries', async () => {
  const { stock } = workspaceFixture();
  let page: WindowedListSnapshot<never> = { items: [], hasMore: false, error: null };
  let notify = () => {};
  const retry = jest.fn();
  stock.observeCatalog = () => ({
    getSnapshot: () => page,
    subscribe: (listener) => {
      notify = listener;
      return () => {
        notify = () => {};
      };
    },
    loadMore: jest.fn(),
    retry,
  });
  const screen = await render(
    createElement(StockScreen, {
      stock,
      review: jest.fn(),
      sync: jest.fn(),
      leave: jest.fn(),
      switchWorkspace: jest.fn(),
    }),
  );
  page = { ...page, error: { kind: 'storage', retryable: true, message: 'Storage busy.' } };
  await act(async () => {
    await Promise.resolve();
    notify();
  });
  expect(screen.getByRole('alert')).toHaveTextContent('Storage busy.');
  await fireEvent.press(screen.getByRole('button', { name: 'Retry loading items' }));
  expect(retry).toHaveBeenCalledTimes(1);
});
