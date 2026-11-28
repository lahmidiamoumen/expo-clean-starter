import type { Result } from '../../../../shared/domain/Result';
import type { StockAdjustment } from '../../domain/StockAdjustment';
import type { SyncError } from '../../domain/errors';
import type { CatalogItem } from '../../domain/CatalogItem.generated';
export type CatalogEntry = Omit<CatalogItem, 'tenantId'>;
export interface MovementEntry extends StockAdjustment {
  seq: number;
}
export type StockChange =
  | { kind: 'catalog'; seq: number; item: CatalogEntry }
  | { kind: 'movement'; seq: number; movement: MovementEntry }
  | { kind: 'resolution'; seq: number; operationId: string; outcome: 'approved' | 'rejected' }
  | { kind: 'unknown'; seq: number };
export interface StockPage {
  changes: StockChange[];
  cursor: number;
  serverTime: number;
}
export interface StockSnapshot {
  cursor: number;
  items: CatalogEntry[];
  balances: { itemId: string; quantity: number }[];
  serverTime: number;
  operations?: { operationId: string; state: 'confirmed' | 'rejected' | 'quarantined'; operation?: StockAdjustment }[];
}
export type EvidenceReason = 'revoked' | 'id-reused' | 'invalid-operation';
export interface EvidenceReceipt {
  evidenceId: string;
  serverTime: number;
}
export interface RemoteStockSource {
  canWrite?(): Promise<Result<boolean, SyncError>>;
  push(operation: StockAdjustment): Promise<Result<MovementEntry & { serverTime: number }, SyncError>>;
  submitEvidence(operation: StockAdjustment, reason: EvidenceReason): Promise<Result<EvidenceReceipt, SyncError>>;
  pull(cursor: number): Promise<Result<StockPage, SyncError>>;
  snapshot(operationIds?: readonly string[], shouldStop?: () => boolean): Promise<Result<StockSnapshot, SyncError>>;
}
