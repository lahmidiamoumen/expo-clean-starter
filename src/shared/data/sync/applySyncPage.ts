import { and, eq } from 'drizzle-orm';
import type { LocalDatabase } from '../database/types';
import { syncMetadata } from './outbox.schema';

type Transaction = Parameters<Parameters<LocalDatabase['transaction']>[0]>[0];

export function applySyncPage({
  db,
  tenantId,
  featureId,
  cursor,
  apply,
}: {
  db: LocalDatabase;
  tenantId: string;
  featureId: string;
  cursor: number;
  apply: (transaction: Transaction) => void;
}) {
  db.transaction((transaction) => {
    apply(transaction);
    transaction
      .update(syncMetadata)
      .set({ cursor })
      .where(and(eq(syncMetadata.tenantId, tenantId), eq(syncMetadata.featureId, featureId)))
      .run();
  });
}
