import { sqliteTable, text, integer, primaryKey } from 'drizzle-orm/sqlite-core';
export { stockItems } from './CatalogItem.schema.generated';
export { stockMovements } from './StockAdjustment.schema.generated';
export const stockBalances = sqliteTable(
  'stock_balances',
  {
    tenantId: text('tenant_id').notNull(),
    itemId: text('item_id').notNull(),
    confirmed: integer('confirmed').notNull().default(0),
    pending: integer('pending').notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.tenantId, table.itemId] })],
);
