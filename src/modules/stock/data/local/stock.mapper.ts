import type { StockAdjustment } from '../../domain/StockAdjustment';
import { z } from 'zod';
export const adjustmentSchema = z.object({
  operationId: z.guid(),
  tenantId: z.guid(),
  actorId: z.guid(),
  itemId: z.guid(),
  delta: z
    .number()
    .int()
    .min(-1000000)
    .max(1000000)
    .refine((n) => n !== 0),
  recordedAt: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
});
export function readAdjustment(payload: string): StockAdjustment {
  return adjustmentSchema.parse(JSON.parse(payload));
}
