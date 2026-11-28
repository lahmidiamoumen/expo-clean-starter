import { sqliteTable, text, integer, primaryKey } from 'drizzle-orm/sqlite-core';
export const stockMovements = sqliteTable('stock_movements', {
  tenantId: text('tenant_id').notNull(),
  operationId: text('operation_id').notNull(),
  actorId: text('actor_id').notNull(),
  itemId: text('item_id').notNull(),
  delta: integer('delta').notNull(),
  recordedAt: integer('recorded_at').notNull(),
  serverSeq: integer('server_seq'),
  state: text('state', { enum: ['pending', 'confirmed', 'quarantined', 'rejected'] }).notNull(),
}, table => [primaryKey({ columns: [table.tenantId, table.operationId] })]);
