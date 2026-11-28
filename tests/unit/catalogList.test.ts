import { createElement } from 'react';
import { render } from '@testing-library/react-native';
import { StockScreen } from '../../src/modules/stock/ui';
import { workspaceFixture } from '../support/workspace';

it('opens a full 200-item page without mounting all of its controls', async () => {
  const { stock } = workspaceFixture();
  const items = Array.from({ length: 200 }, (_, index) => ({
    itemId: String(index),
    name: 'Item ' + String(index),
    onHand: 1,
    pending: 0,
    discrepancy: false,
  }));
  const state = { ...stock.snapshot(), items };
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
  expect(screen.getByRole('button', { name: 'Receive one Item 0' })).toBeTruthy();
  expect(screen.getAllByRole('button', { name: /^Receive one Item / }).length).toBeLessThan(50);
});
