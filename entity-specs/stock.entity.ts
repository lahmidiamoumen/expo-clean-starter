import { defineEntity } from '../tooling/entity';
export default [
  defineEntity({
    name: 'StockAdjustment', module: 'stock', table: 'stock_movements', exportName: 'stockMovements',
    behavior: 'append-only', idField: 'operationId',
    fields: { itemId: { type: 'uuid' }, delta: { type: 'integer' }, recordedAt: { type: 'integer' } },
  }),
  defineEntity({
    name: 'CatalogItem', module: 'stock', table: 'stock_items', exportName: 'stockItems',
    behavior: 'server-owned', idField: 'itemId',
    fields: { itemId: { type: 'uuid' }, name: { type: 'string' }, active: { type: 'boolean' } },
  }),
];
