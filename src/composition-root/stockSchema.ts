import { stockBalances } from '../modules/stock/data/local/stock.schema';
import { entitySchema } from './entitySchema.generated';
import * as sync from '../shared/data/sync/outbox.schema';
export const stockSchema = { ...entitySchema, stockBalances, ...sync };
