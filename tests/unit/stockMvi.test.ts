import { createElement } from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { StockScreen } from '../../src/modules/stock/ui';
import { workspaceFixture } from '../support/workspace';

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
