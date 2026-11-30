import { and, eq } from 'drizzle-orm';
import type { LocalDatabase } from '../../../../shared/data/database/types';
import { stockItems, stockBalances } from './stock.schema';
export function catalogWithBalances(db: LocalDatabase) {
  return db
    .select({
      itemId: stockItems.itemId,
      name: stockItems.name,
      active: stockItems.active,
      confirmed: stockBalances.confirmed,
      pending: stockBalances.pending,
    })
    .from(stockItems)
    .leftJoin(
      stockBalances,
      and(eq(stockItems.tenantId, stockBalances.tenantId), eq(stockItems.itemId, stockBalances.itemId)),
    );
}
