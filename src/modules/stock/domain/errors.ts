export type StockError =
  | 'invalid-adjustment'
  | 'id-reused'
  | 'unknown-item'
  | 'read-only'
  | 'storage-unavailable'
  | 'operation-not-found'
  | 'evidence-pending'
  | 'evidence-protected';
export type SyncError =
  | 'unavailable'
  | 'session-expired'
  | 'revoked'
  | 'id-reused'
  | 'invalid-response'
  | 'invalid-operation'
  | 'cursor-expired'
  | 'integrity-error'
  | 'access-denied';
