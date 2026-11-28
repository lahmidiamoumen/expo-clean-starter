import { z } from 'zod';
import { adjustmentSchema } from '../local/stock.mapper';
const seq = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const serverTime = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const movementSchema = adjustmentSchema.extend({ seq });
export const movementReceiptSchema = movementSchema.extend({ serverTime });
const catalog = z.object({ itemId: z.guid(), name: z.string().min(1), active: z.boolean() });
const knownChangeSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('catalog'), seq, item: catalog }),
  z.object({ kind: z.literal('movement'), seq, movement: movementSchema }),
  z.object({ kind: z.literal('resolution'), seq, operationId: z.guid(), outcome: z.enum(['approved', 'rejected']) }),
]);
// Unknown kinds advance the cursor; malformed versions of known kinds still fail validation.
const changeSchema = z.union([
  knownChangeSchema,
  z
    .object({ kind: z.string().refine((kind) => !['catalog', 'movement', 'resolution'].includes(kind)), seq })
    .transform((change) => ({ kind: 'unknown' as const, seq: change.seq })),
]);
export const pageSchema = z.object({ changes: z.array(changeSchema).max(200), cursor: seq, serverTime }).check(
  z.superRefine((page, context) => {
    for (let i = 0; i < page.changes.length; i++) {
      const current = page.changes[i],
        previous = page.changes[i - 1];
      if (current?.kind === 'movement' && current.seq !== current.movement.seq)
        context.addIssue({ code: 'custom', message: 'Movement sequence mismatch.' });
      if (current && (current.seq > page.cursor || (previous && previous.seq >= current.seq))) {
        context.addIssue({ code: 'custom', message: 'Invalid change ordering.' });
      }
    }
  }),
);
const snapshotSchema = z.object({
  cursor: seq,
  items: z.array(catalog),
  serverTime,
  balances: z.array(
    z.object({
      itemId: z.guid(),
      quantity: z.number().int().min(-Number.MAX_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER),
    }),
  ),
});
export const snapshotPageSchema = snapshotSchema
  .extend({ items: z.array(catalog).max(200), nextItemId: z.guid().nullable() })
  .check(
    z.superRefine((page, context) => {
      if (page.nextItemId !== null && page.nextItemId !== page.items.at(-1)?.itemId) {
        context.addIssue({ code: 'custom', message: 'Invalid snapshot continuation.' });
      }
      if (
        page.balances.length !== page.items.length ||
        page.balances.some((b, i) => b.itemId !== page.items[i]?.itemId)
      ) {
        context.addIssue({ code: 'custom', message: 'Invalid snapshot balances.' });
      }
    }),
  );
export const evidenceReceiptSchema = z.object({ evidenceId: z.guid(), serverTime });
export const evidenceSchema = adjustmentSchema.extend({
  evidenceId: z.guid(),
  itemName: z.string().nullable().optional(),
  reason: z.enum(['revoked', 'id-reused', 'invalid-operation']),
  submittedAt: z.string().min(1),
  outcome: z.enum(['approved', 'rejected']).nullable(),
  reviewerId: z.guid().nullable(),
  decidedAt: z.string().nullable(),
});
export const evidencePageSchema = z.object({
  evidence: z.array(evidenceSchema).max(200),
  nextEvidenceId: z.guid().nullable(),
  serverTime,
});
export const evidenceDecisionSchema = z.object({
  evidenceId: z.guid(),
  outcome: z.enum(['approved', 'rejected']),
  serverTime,
});
export const operationStatesSchema = z.object({
  operations: z
    .array(
      z
        .object({
          operationId: z.guid(),
          state: z.enum(['confirmed', 'rejected', 'quarantined']),
          operation: adjustmentSchema.nullish().transform((operation) => operation ?? undefined),
        })
        .refine(
          (row) => row.state === 'quarantined' || row.operation !== undefined,
          'Resolved operations need their canonical payload.',
        ),
    )
    .max(200),
});
