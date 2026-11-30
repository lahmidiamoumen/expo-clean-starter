import { createElement } from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { StockScreen } from '../../src/modules/stock/ui';
import { StockCatalogList } from '../../src/modules/stock/presentation/StockCatalogList';
import { workspaceFixture } from '../support/workspace';
import { stockFixture, tenantId } from '../support/stock';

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
  const page = {
    items,
    hasMoreLocal: false,
    source: { status: 'idle' as const },
    mediator: { status: 'complete' as const },
  };
  stock.observeCatalog = () => ({
    getSnapshot: () => page,
    subscribe: () => () => {},
    loadMore: () => {},
    retry: () => {},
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
  expect(screen.getByRole('button', { name: 'Receive one Item 0' })).toBeTruthy();
  expect(screen.getAllByRole('button', { name: /^Receive one Item / }).length).toBeLessThan(50);
});

it('loads the next local window on scroll and ignores end-reached after exhaustion', async () => {
  const fixture = stockFixture();
  try {
    const insert = fixture.native.prepare('INSERT INTO stock_items VALUES (?, ?, ?, 1)');
    for (let index = 1; index <= 50; index += 1) {
      insert.run(tenantId, 'page-' + String(index), 'Page ' + String(index).padStart(3, '0'));
    }
    const pageSource = fixture.repository.observeCatalog('', { pageSize: 50 });
    jest.spyOn(fixture.repository, 'observeCatalog').mockReturnValue(pageSource);
    const screen = await render(createElement(StockCatalogList, { stock: fixture.repository, back: jest.fn() }));
    expect(pageSource.getSnapshot().items).toHaveLength(50);

    const rows = jest.spyOn(fixture.store, 'rows');
    await fireEvent(screen.getByTestId('catalog-list'), 'endReached');

    expect(pageSource.getSnapshot().items).toHaveLength(51);
    expect(pageSource.getSnapshot().items.some((item) => item.name === 'Page 050')).toBe(true);
    expect(rows).toHaveBeenCalledTimes(1);

    await fireEvent(screen.getByTestId('catalog-list'), 'endReached');
    expect(rows).toHaveBeenCalledTimes(1);
  } finally {
    fixture.close();
  }
});
