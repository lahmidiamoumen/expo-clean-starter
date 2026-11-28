import { sqliteTable, text, integer, primaryKey } from 'drizzle-orm/sqlite-core';
export const stockItems = sqliteTable('stock_items', {
  tenantId: text('tenant_id').notNull(),
  itemId: text('item_id').notNull(),
  name: text('name').notNull(),
  active: integer('active', { mode: 'boolean' }).notNull(),
}, table => [primaryKey({ columns: [table.tenantId, table.itemId] })]);
