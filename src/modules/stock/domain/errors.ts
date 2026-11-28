export type StockError = 'invalid-adjustment' | 'unknown-item' | 'read-only' | 'storage-unavailable';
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
