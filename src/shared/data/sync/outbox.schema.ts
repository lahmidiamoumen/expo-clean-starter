import { sqliteTable, text, integer, primaryKey, index } from 'drizzle-orm/sqlite-core';
// Re-exported here because this file is the existing local system-schema entry point.
export { remoteKeys } from '../paging/remote/remoteKeys.schema';
export const outbox = sqliteTable(
  'outbox',
  {
    tenantId: text('tenant_id').notNull(),
    operationId: text('operation_id').notNull(),
    actorId: text('actor_id').notNull(),
    payload: text('payload').notNull(),
    state: text('state', { enum: ['pending', 'quarantined'] }).notNull(),
    reason: text('reason'),
    evidenceId: text('evidence_id'),
    evidenceAttempts: integer('evidence_attempts').notNull().default(0),
    evidenceRetryAt: integer('evidence_retry_at').notNull().default(0),
    kind: text('kind').notNull(),
    sequence: integer('sequence').notNull().default(0),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.operationId] }),
    index('outbox_drain').on(t.tenantId, t.kind, t.state, t.sequence),
  ],
);
export const syncMetadata = sqliteTable(
  'sync_metadata',
  {
    tenantId: text('tenant_id').notNull(),
    featureId: text('feature_id').notNull(),
    cursor: integer('cursor').notNull().default(0),
    verifiedAt: integer('verified_at').notNull(),
    status: text('status').notNull().default('offline'),
    blocked: integer('blocked', { mode: 'boolean' }).notNull().default(false),
    lastSeenAt: integer('last_seen_at').notNull().default(0),
    clockBlocked: integer('clock_blocked', { mode: 'boolean' }).notNull().default(false),
    enqueueSequence: integer('enqueue_sequence').notNull().default(0),
    revokedAt: integer('revoked_at'),
    evidenceExpiresAt: integer('evidence_expires_at'),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.featureId] })],
);
