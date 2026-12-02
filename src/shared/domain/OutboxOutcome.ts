export type OutboxUploadOutcome<Receipt> =
  | { readonly type: 'accepted'; readonly receipt: Receipt }
  | { readonly type: 'retryable_failure'; readonly code: string; readonly reason: string }
  | { readonly type: 'durably_rejected'; readonly code: string; readonly reason: string }
  | { readonly type: 'access_denied'; readonly code: string; readonly reason: string };
